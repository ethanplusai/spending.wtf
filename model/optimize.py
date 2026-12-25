"""Exact optimisation: which sets of CBO options can reach each target?

Every target is a linear function of yearly savings, and each overlap loss is a fixed amount once
both options are chosen, so the search is a mixed-integer linear program. HiGHS proves the answers.

  python optimize.py            solves everything in parallel and writes results/plans.json
"""
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import coo_matrix

from model import CASES, OPTIONS, PAIRS, RULES, TARGETS, baseline, extra_debt_path, score

HERE = Path(__file__).parent
IDS = list(OPTIONS)
POS = {i: k for k, i in enumerate(IDS)}
N, P = len(IDS), len(PAIRS)
S = np.array([OPTIONS[i]["savings"] for i in IDS])
TAX = np.array([OPTIONS[i]["side"] == "tax" for i in IDS])
TAGS = [OPTIONS[i]["tags"] for i in IDS]
MEASURED_ON_PLAN = np.array([t["measured_against"] != "baseline" for t in TAGS])
BENEFIT_CUT = np.array([t["ss_medicare"] == "cut" for t in TAGS])
ANY_MEDICARE = np.array([t["ss_medicare"] != "none" for t in TAGS])
UNDER100 = np.array([t["under_100k_tax"] == "yes" for t in TAGS])
UNDER100_ANY = np.array([t["under_100k_tax"] != "no" for t in TAGS])
SMALLER = np.array([[max(0.0, min(S[POS[p[0]], t], S[POS[p[1]], t])) for t in range(10)] for p in PAIRS])
LOSS = {case: SMALLER * np.array([p[column] for p in PAIRS])[:, None] for case, column in CASES.items()}

# name -> (options ruled out, allowed range for the tax share of gross 10-year savings)
NONE = np.zeros(N, bool)
LIMITS = {
    "any": (NONE, None),
    "spending_only": (TAX, None),
    "taxes_only": (~TAX, None),
    "even_split": (NONE, (0.45, 0.55)),
    "no_benefit_cuts": (BENEFIT_CUT, None),
    "no_broad_tax": (UNDER100, None),
    "no_benefit_cuts_no_broad_tax": (BENEFIT_CUT | UNDER100, None),
    "strict_protection": (ANY_MEDICARE | UNDER100_ANY, None),
    "no_dod_plan_savings": (MEASURED_ON_PLAN, None),
}
LIMIT_NOTES = {
    "any": "All 103 alternatives allowed",
    "spending_only": "Only CBO's mandatory and discretionary options (1-36)",
    "taxes_only": "Only CBO's revenue options (37-64)",
    "even_split": "Taxes supply 45% to 55% of 10-year savings before overlaps",
    "no_benefit_cuts": "Nothing tagged as a Social Security or Medicare benefit cut",
    "no_broad_tax": "Nothing tagged as a broad tax increase on people under about $100,000",
    "no_benefit_cuts_no_broad_tax": "Both of the two limits above",
    "strict_protection": "Both limits, and also nothing that lowers Medicare provider payments or may partly reach people under about $100,000",
    "no_dod_plan_savings": "Leaves out DoD options that CBO measures against DoD's plan rather than its baseline (23, 26-30)",
}


def weights(target, base):
    """Return (w, need): the plan meets the target when sum over years of w x net savings >= need."""
    b = baseline(base)
    empty = score([], base)
    need = empty["targets"][target]["gap"]
    w = []
    for t in range(1, 11):
        change = [0.0] * 11
        change[t] = -1.0
        interest, debt = extra_debt_path(change, 0.0, b["rate"])
        w.append({"primary_balance": 1.0 if t == 10 else 0.0, "stable_debt": -debt[10]}.get(target, -interest[10] + (1.0 if t == 10 else 0.0)))
    return np.array(w), need


def constraints(banned, band, w, case):
    """Shared rows. Variables: x (choose option), z (both options of an overlapping pair chosen)."""
    rows, cols, vals, low, high = [], [], [], [], []
    r = 0

    def row(entries, lo, hi):
        nonlocal r
        for c, v in entries:
            rows.append(r), cols.append(c), vals.append(v)
        low.append(lo), high.append(hi)
        r += 1

    for rule in RULES["exclusive"]:
        row([(POS[i], 1) for i in rule["ids"]], 0, 1)
    for k, p in enumerate(PAIRS):
        a, b = POS[p[0]], POS[p[1]]
        if not (banned[a] or banned[b]):
            row([(a, 1), (b, 1), (N + k, -1)], -np.inf, 1)
    ten = S.sum(1)
    if band:
        row([(i, ten[i] * (TAX[i] - band[0])) for i in range(N)], 0, np.inf)
        row([(i, ten[i] * (band[1] - TAX[i])) for i in range(N)], 0, np.inf)
    reach = np.concatenate([S @ w, -(LOSS[case] @ w)])
    return rows, cols, vals, low, high, r, reach


def solve(target, limit, base, goal, count=None, floor=None, limit_seconds=50, case="central", drop_dod=False, band=None):
    """goal 'most' = get as far as possible; goal 'fewest' = fewest options that meet the target."""
    banned, own_band = LIMITS[limit]
    band = band or own_band
    banned = banned | MEASURED_ON_PLAN if drop_dod else banned
    w, need = weights(target, base)
    rows, cols, vals, low, high, r, reach = constraints(banned, band, w, case)
    picks = np.concatenate([np.ones(N), np.zeros(P)])

    def add(coef, lo, hi):
        nonlocal r
        for c in np.nonzero(coef)[0]:
            rows.append(r), cols.append(c), vals.append(coef[c])
        low.append(lo), high.append(hi)
        r += 1

    if count is not None:
        add(picks, 0, count)
    if goal == "fewest" or floor is not None:
        add(reach, need if floor is None else floor, np.inf)
    objective = picks if goal == "fewest" else -reach / 1000
    out = milp(
        objective,
        constraints=LinearConstraint(coo_matrix((vals, (rows, cols)), shape=(r, N + P)).tocsr(), low, high),
        integrality=np.concatenate([np.ones(N), np.zeros(P)]),
        bounds=Bounds(np.zeros(N + P), np.concatenate([(~banned).astype(float), np.ones(P)])),
        options={"time_limit": limit_seconds, "mip_rel_gap": 1e-4 if goal == "most" else 0.0},
    )
    if out.x is None:
        return {"ids": None, "status": out.message}
    ids = [IDS[i] for i in range(N) if out.x[i] > 0.5]
    return {"ids": ids, "proved": out.status == 0, "gap": out.mip_gap}


def describe(ids, base, target, case="central"):
    s = score(ids, base, case)
    return {
        "ids": ids, "count": len(ids), "gap_2036": round(s["targets"][target]["gap"], 1), "met": s["targets"][target]["met"],
        "deficit_2036": round(s["deficit"][10], 1), "deficit_pct_gdp_2036": round(s["deficit_pct_gdp"][10], 2),
        "primary_deficit_2036": round(s["primary_deficit"][10], 1), "debt_pct_gdp_2036": round(s["debt_pct_gdp"][10], 1),
        "net_savings_10yr": round(s["ten_year"]["net_savings"], 1), "interest_savings_10yr": round(s["ten_year"]["interest_savings"], 1),
        "overlap_loss_10yr": round(s["ten_year"]["overlap_loss"], 1), "tax_share": None if s["tax_share"] is None else round(s["tax_share"], 3),
    }


def task(job):
    kind, base, target, limit, value = job
    if kind == "stress":
        r = solve(target, limit, base, "most", **value)
        d = describe(r["ids"], base, target, value.get("case", "central"))
        return job, {"proved": r["proved"], "met": d["met"], "gap_2036": d["gap_2036"], "deficit_pct_gdp_2036": d["deficit_pct_gdp_2036"]}
    if kind == "tax_share":
        r = solve(target, limit, base, "most", band=(0, value))
        return job, {"proved": r["proved"], **describe(r["ids"], base, target)}
    if kind == "count":
        r = solve(target, limit, base, "most", count=value)
        return job, {"proved": r["proved"], **describe(r["ids"], base, target)}
    most = solve(target, limit, base, "most")
    best = describe(most["ids"], base, target)
    out = {"feasible": best["met"], "most": {"proved": most["proved"], **best}, "fewest": None}
    if best["met"]:
        few = solve(target, limit, base, "fewest")
        k = len(few["ids"])
        # Among plans that small, take the one with the most room to spare.
        better = solve(target, limit, base, "most", count=k)
        chosen = better["ids"] if better["ids"] and score(better["ids"], base)["targets"][target]["met"] else few["ids"]
        out["fewest"] = {"proved": few["proved"], **describe(chosen, base, target)}
    return job, out


def odds(results):
    """Monte Carlo chances for every plan found, on the same simulated futures."""
    from montecarlo import chances, draw_world
    out = {}
    for base in ("updated", "cbo"):
        world = draw_world(base=base)
        out[base] = {"no_policy": chances([], world)}
        for t, x in results["plans"][base].items():
            for l, v in x.items():
                for kind in ("fewest", "most"):
                    if v[kind]:
                        out[base].setdefault(t, {}).setdefault(l, {})[kind] = chances(v[kind]["ids"], world)
    return out


def confidence(job):
    """How many options before a plan meets its target in 50%, 75% or 90% of simulated futures?"""
    from montecarlo import chances, draw_world
    target, limit = job
    world, found, best = draw_world(), {}, 0.0
    for k in range(1, 41):
        ids = solve(target, limit, "updated", "most", count=k)["ids"]
        p = chances(ids, world)["probability"][target]
        best = max(best, p)
        for level in (0.5, 0.75, 0.9):
            if p >= level and str(level) not in found:
                found[str(level)] = {"count": k, "probability": p, "ids": ids}
        if p >= 0.9 or len(ids) < k:
            break
    return job, {**{str(level): found.get(str(level)) for level in (0.5, 0.75, 0.9)}, "best_seen": best}


def main():
    started = time.time()
    jobs = [("target", b, t, l, None) for b in ("updated", "cbo", "updated_high_rates") for t in TARGETS for l in LIMITS]
    jobs += [("count", "updated", "balance", l, k) for l in ("any", "no_broad_tax", "no_benefit_cuts", "spending_only") for k in (1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30)]
    stresses = {"overlap_low": {"case": "low"}, "overlap_high": {"case": "high"}, "without_dod_plan_savings": {"drop_dod": True}}
    jobs += [("stress", "updated", t, l, stresses[k]) for k in stresses for t in TARGETS for l in LIMITS]
    jobs += [("tax_share", "updated", "balance", "any", cap) for cap in (0, 0.2, 0.4, 0.5, 0.55, 0.6, 0.65, 0.7, 0.8, 1)]
    names = {json.dumps(v): k for k, v in stresses.items()}
    results = {"limits": LIMIT_NOTES, "targets": TARGETS, "plans": {}, "frontier": {}, "tax_share_frontier": {}, "stress": {}}
    with ProcessPoolExecutor(max_workers=max(2, (os.cpu_count() or 4) - 1)) as pool:
        for (kind, b, t, l, k), out in pool.map(task, jobs):
            if kind == "target":
                results["plans"].setdefault(b, {}).setdefault(t, {})[l] = out
            elif kind == "stress":
                results["stress"].setdefault(names[json.dumps(k)], {}).setdefault(t, {})[l] = out
            elif kind == "tax_share":
                results["tax_share_frontier"][k] = out
            else:
                results["frontier"].setdefault(l, {})[k] = out
        for (t, l), out in pool.map(confidence, [(t, l) for t in TARGETS for l in ("any", "no_broad_tax", "spending_only")]):
            results.setdefault("size_for_confidence", {}).setdefault(t, {})[l] = out
    results["odds"] = odds(results)
    (HERE / "results").mkdir(exist_ok=True)
    from build_options import compact
    (HERE / "results/plans.json").write_text(compact(results) + "\n")
    unproved = [(b, t, l) for b, x in results["plans"].items() for t, y in x.items() for l, v in y.items()
                if not v["most"]["proved"] or (v["fewest"] and not v["fewest"]["proved"])]
    print(f"{len(jobs)} problems in {time.time() - started:.0f}s; not proved optimal: {unproved or 'none'}", file=sys.stderr)
    for t in TARGETS:
        for l in LIMITS:
            v = results["plans"]["updated"][t][l]
            f = v["fewest"]
            print(f"{t:16}{l:30}{'YES' if v['feasible'] else 'no ':4} best gap {v['most']['gap_2036']:>9,.0f}  ({v['most']['deficit_pct_gdp_2036']:.1f}% def, {v['most']['debt_pct_gdp_2036']:.0f}% debt)" + (f"  fewest {f['count']}: {' '.join(f['ids'])}" if f else ""))


if __name__ == "__main__":
    main()
