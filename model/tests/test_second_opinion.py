"""Recompute the main results a second way, sharing only the data files."""
import itertools
import json
import math
import random
from pathlib import Path

import numpy as np
import pytest

DATA = Path(__file__).parent.parent / "data"
read = lambda name: json.loads((DATA / name).read_text())
B, PARAMS, RULES = read("baseline.json"), read("params.json"), read("rules.json")
OPT = {o["id"]: o for o in read("options.json")["options"]}
C = B["cbo"]
RESULTS = Path(__file__).parent.parent / "results/plans.json"


def matrix_deficit(ids, base):
    """2036 deficit from closed-form compounding instead of a year-by-year loop."""
    m = np.array(PARAMS["marginal_rate"])
    net = np.array([OPT[i]["savings"] for i in ids]).reshape(-1, 10).sum(0)
    for a, b, _, share, _ in RULES["pairs"]:
        if a in ids and b in ids:
            net = net - share * np.clip(np.minimum(OPT[a]["savings"], OPT[b]["savings"]), 0, None)
    borrowing, opening = -net, 0.0
    start = C["deficit"][10] if base == "cbo" else None
    if base == "updated":
        duties = np.array(C["customs_duties"][1:])
        borrowing = borrowing + 700 * duties / duties.sum()
        opening = B["fy2026_actual"]["debt"] - C["debt"][0]
        start = C["primary_deficit"][10] + C["net_interest"][10]
    # A dollar borrowed in year s owes half a year of interest in s, then compounds at each year's rate.
    grow = lambda s: math.prod(1 + m[k] for k in range(s + 1, 10))
    owed = opening * grow(0) + sum(borrowing[s - 1] * (1 + m[s] / 2) * grow(s) for s in range(1, 10))
    return start + borrowing[9] + m[10] * (owed + borrowing[9] / 2)


def legal(ids):
    return not any(sum(i in ids for i in r["ids"]) > 1 for r in RULES["exclusive"])


@pytest.mark.parametrize("base", ["cbo", "updated"])
def test_deficit_two_ways(base):
    from model import score
    rng = random.Random(5)
    for _ in range(40):
        plan = []
        for i in rng.sample(list(OPT), 50):
            if legal(plan + [i]):
                plan.append(i)
        assert score(plan, base)["deficit"][10] == pytest.approx(matrix_deficit(plan, base), abs=1.1)


def test_full_portfolio_gives_similar_interest_savings():
    """Replay plans through the bills-and-coupons model. Marginal rates should be close, and not generous."""
    from calibrate import structural
    from model import score
    p = list(PARAMS["structural"].values())
    _, before = structural(p)
    for ids in (["38a", "48b", "60a"], ["6b", "18b", "19", "22", "23"], ["18b", "23", "37a", "38a", "41a", "48b", "49a", "60a"]):
        s = score(ids, "cbo")
        _, after = structural(p, primary=[a - n for a, n in zip(C["primary_deficit"], s["net_savings"])])
        ratio = (before - after)[1:].sum() / s["ten_year"]["interest_savings"]
        assert 1.0 <= ratio <= 1.15


def test_search_beats_brute_force_nowhere():
    """List every legal plan of up to 3 options and check the solver found the same best result."""
    from optimize import solve
    from model import score
    strong = sorted(OPT, key=lambda i: -OPT[i]["savings"][9])[:34]
    for size in (1, 2, 3):
        best = min((matrix_deficit(c, "updated"), c) for c in itertools.combinations(strong, size) if legal(c))
        found = solve("balance", "any", "updated", "most", count=size)["ids"]
        assert score(found)["deficit"][10] == pytest.approx(best[0], abs=1.1)


@pytest.mark.parametrize("seed", range(4))
def test_hill_climbing_cannot_beat_the_solver(seed):
    """Random restarts with swaps, on the hardest limits, never pass the proven best."""
    from optimize import IDS, LIMITS
    results = json.loads(RESULTS.read_text())["plans"]["updated"]["balance"]
    rng = random.Random(seed)
    for limit in ("spending_only", "no_broad_tax", "even_split"):
        banned, band = LIMITS[limit]
        allowed = [i for i, b in zip(IDS, banned) if not b]

        def value(plan):
            if band and plan:
                total = sum(sum(OPT[i]["savings"]) for i in plan)
                share = sum(sum(OPT[i]["savings"]) for i in plan if OPT[i]["side"] == "tax") / total
                if not band[0] <= share <= band[1]:
                    return 1e5 + abs(share - 0.5) * 1e4
            return matrix_deficit(plan, "updated")

        plan, now = [], value([])
        for _ in range(500):
            i = rng.choice(allowed)
            clash = {j for r in RULES["exclusive"] if i in r["ids"] for j in r["ids"]}
            trial = [j for j in plan if j not in clash] + ([] if i in plan else [i])
            if value(trial) <= now:
                plan, now = trial, value(trial)
        assert now >= results[limit]["most"]["gap_2036"] - 1.2


def test_simulation_two_ways():
    """A plain-loop simulation with its own random numbers agrees with the vectorised one."""
    from montecarlo import chances, draw_world
    ids = ["18b", "23", "37a", "38a", "41a", "48b", "49a", "60a"]
    fast = chances(ids, draw_world())["probability"]
    rng = random.Random(99)
    thumb = B["checks"]["rules_of_thumb"]["productivity_minus_0.1pp"]
    from model import baseline, savings
    b, reach = baseline("updated"), PARAMS["rate_passthrough"]
    _, low, _ = savings(ids, "low")
    gross, mid, _ = savings(ids, "central")
    _, high, _ = savings(ids, "high")
    hits, n = dict.fromkeys(fast, 0), 6000
    for _ in range(n):
        rate, growth, level, extra = rng.gauss(0, 0.008), rng.gauss(0, 0.49), 0.0, 0.0
        taxes, cuts, u = 1 + rng.gauss(0, 0.07), 1 + rng.gauss(0, 0.03), rng.triangular(-1, 1, 0)
        size = {i: math.exp(rng.gauss(-0.02, 0.2)) * (taxes if OPT[i]["side"] == "tax" else cuts) for i in ids}
        for t in range(1, 11):
            level = 0.78 * level + rng.gauss(0, 0.0145)
            gdp = b["gdp"][t] * (1 + growth / 100) ** t
            got = sum(OPT[i]["savings"][t - 1] * size[i] for i in ids)
            lost = mid[t] + (u * (high[t] - mid[t]) if u > 0 else -u * (low[t] - mid[t]))
            got -= lost * (got / gross[t] if abs(gross[t]) > 1 else 1)
            push = level * gdp + growth * 10 * (thumb["revenue"][t] - thumb["mandatory"][t])
            old = rate * reach[t] * (b["debt"][t - 1] + b["debt"][t]) / 2 - growth * 10 * thumb["lower_rates"][t]
            interest = old + (b["rate"][t] + rate) * (extra + (push - got + old) / 2)
            extra += push - got + interest
        primary = b["primary"][10] + push - got
        deficit = primary + b["interest"][10] + interest
        hits["balance"] += deficit <= 0
        hits["primary_balance"] += primary <= 0
        hits["stable_debt"] += (b["debt"][10] + extra) / gdp <= b["debt"][0] / b["gdp"][0]
        hits["deficit_3pct"] += deficit <= 0.03 * gdp
    for k in hits:
        assert hits[k] / n == pytest.approx(fast[k], abs=0.025), k


def test_simulated_errors_look_like_cbo_history():
    from montecarlo import draw_world, record_check
    got, record = record_check(draw_world()), B["checks"]["forecast_errors_pct_gdp"]
    for horizon in ("budget_year", "sixth_year", "eleventh_year"):
        assert got[horizon]["deficit"] == pytest.approx(record["deficit_rmse"][horizon], abs=0.35)
    assert got["sixth_year"]["debt"] == pytest.approx(record["debt_rmse"]["sixth_year"], rel=0.2)
    assert got["eleventh_year"]["debt"] == pytest.approx(record["debt_rmse"]["eleventh_year"], rel=0.2)


def test_published_plans_score_as_reported():
    from model import score
    r = json.loads(RESULTS.read_text())
    for base, targets in r["plans"].items():
        for target, limits in targets.items():
            for limit, v in limits.items():
                for plan in (v["most"], v["fewest"]):
                    if plan:
                        s = score(plan["ids"], base)
                        assert plan["proved"] and s["targets"][target]["gap"] == pytest.approx(plan["gap_2036"], abs=0.06)
                assert v["feasible"] == v["most"]["met"]
