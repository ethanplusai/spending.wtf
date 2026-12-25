"""Build everything spending.wtf/balance shows from the model's data and results.

  python make_page.py

Writes four files, which are checked in so the site builds without Python:
  public/data/balance.json      the options, the rules and the models' reasons, loaded only on the page
  public/data/balance-models.json   every run by every model, for the comparison at /balance/models
  shared/balance-presets.json   the ready-made plans and their results, also used for titles and share images
  model/tests/page_golden.json  this scorer's full answers, which the JavaScript scorer must match
"""
import hashlib
import json
from collections import Counter

from build_options import compact
from collect_runs import KINDS, MODELS, agreed, load, majority
from model import BASE, HERE, OPTIONS, RULES, YEARS, baseline, score, violations
from montecarlo import DRAWS, chances, draw_world

ROOT = HERE.parent
INPUTS = ["data/baseline.json", "data/options.json", "data/params.json", "data/rules.json", "results/plans.json",
          *[f"results/runs/run-{n}.json" for n in range(1, 6)], *[f"results/models/{m}.json" for m in MODELS], "collect_runs.py",
          "page_text.json", "model.py", "montecarlo.py", "make_page.py"]
DOD_PLAN = {i for i, o in OPTIONS.items() if o["tags"]["measured_against"] != "baseline"}
MAJORITY = 3


def read(name):
    return json.loads((HERE / name).read_text())


def spread(plans):
    """The lowest and highest values across a set of plans."""
    scores = [score(ids) for ids in plans]
    ends = lambda values, places: [round(min(values), places), round(max(values), places)]
    return {"changes": ends([len(ids) for ids in plans], 0), "deficit": ends([s["deficit"][10] for s in scores], 1),
            "tax": ends([s["tax_share"] for s in scores], 4)}


def in_order(ids):
    return [i for i in OPTIONS if i in set(ids)]


def picked_by_most(runs, kind):
    votes = Counter(i for r in runs for i in r[kind]["ids"])
    return [i for i in OPTIONS if votes[i] >= MAJORITY]


def results(ids, world=None):
    s = score(ids)
    low, high = (score(ids, case=c)["deficit"][10] for c in ("low", "high"))
    out = {"ids": in_order(ids), "deficit": round(s["deficit"][10], 1), "deficitPct": round(s["deficit_pct_gdp"][10], 2),
           "debtPct": round(s["debt_pct_gdp"][10], 1), "low": round(low, 1), "high": round(high, 1),
           "taxShare": None if s["tax_share"] is None else round(s["tax_share"], 4)}
    if DOD_PLAN & set(ids):
        kept = score([i for i in ids if i not in DOD_PLAN])
        out["withoutDod"] = {"deficit": round(kept["deficit"][10], 1), "debtPct": round(kept["debt_pct_gdp"][10], 1)}
    if world:
        odds = chances(in_order(ids), world)["probability"]
        out["chance"] = odds["balance"]
        out["chanceStable"] = odds["stable_debt"]
    return out


def left_out(rows):
    """The runs wrote this list as a dictionary or as rows, with different names for the reason."""
    if isinstance(rows, dict):
        return [(k, v) for k, v in rows.items() if isinstance(v, str)]
    out = []
    for row in rows or []:
        if isinstance(row, dict):
            texts = [v for k, v in row.items() if k not in ("id", "option", "name", "title", "label") and isinstance(v, str)]
            if texts:
                out.append((str(row.get("id", row.get("option"))), texts[0]))
    return out


def conflict_reason(a, b, text):
    pair = sorted({OPTIONS[a]["option"], OPTIONS[b]["option"]})
    key = "23-military" if pair[0] == 23 else "-".join(map(str, pair))
    return text["conflicts"][key]


def build():
    text, plans = read("page_text.json"), read("results/plans.json")
    runs = [read(f"results/runs/run-{n}.json") for n in range(1, 6)]
    by_model = load()
    assert set(by_model) == set(MODELS)
    zero = plans["plans"]["updated"]["balance"]
    world = draw_world()

    shared = agreed(by_model, "balanced")
    chosen = [("agreed", shared)] + [(m, majority(by_model[m], "balanced")) for m in MODELS]
    chosen += [("agreed-free", agreed(by_model, "free_choice")), ("no-changes", []), ("claude", picked_by_most(runs, "balanced"))]
    chosen += [(f"run-{n}", r["balanced"]["ids"]) for n, r in enumerate(runs, 1)]
    chosen += [("claude-free", picked_by_most(runs, "free_choice")), ("spending-only", zero["spending_only"]["most"]["ids"]),
               ("no-broad-tax", zero["no_broad_tax"]["most"]["ids"]), ("fewest", zero["any"]["fewest"]["ids"])]
    for slug, ids in chosen:
        assert not violations(ids), slug
    presets = [{"slug": slug, **results(ids, world)} for slug, ids in chosen]

    options = []
    for i, o in OPTIONS.items():
        # Take turns between the models and their runs, so the page doesn't quote only one.
        n = len(options)
        votes = {m: {k: sum(i in r[k]["ids"] for r in rs) for k in KINDS} for m, rs in by_model.items()}
        turn = list(MODELS)[n % 4:] + list(MODELS)[:n % 4]
        why = whynot = None
        for m in turn:
            whys = [{"model": m, "run": r["run"], "text": r["balanced"]["reasons"][i]} for r in by_model[m]
                    if i in r["balanced"]["ids"] and (r["balanced"]["reasons"] or {}).get(i)]
            skipped = [{"model": m, "run": r["run"], "text": text} for r in by_model[m] for k, text in left_out(r["balanced"]["left_out"]) if k == i]
            why = why or (whys[n % len(whys)] if whys else None)
            whynot = whynot or (skipped[n % len(skipped)] if skipped else None)
        options.append({"id": i, "option": o["option"], "side": o["side"], "name": text["names"][i], "affected": o["affected"],
                        "savings": o["savings"], "url": o["url"], "caveat": o["caveat"],
                        "broadTax": o["tags"]["under_100k_tax"] == "yes", "benefitCut": o["tags"]["ss_medicare"] == "cut", "dodPlan": i in DOD_PLAN,
                        "votes": [votes[m]["balanced"] for m in MODELS], "why": why, "whyNot": whynot})
    exclusive = []
    for rule in RULES["exclusive"]:
        same = len({OPTIONS[i]["option"] for i in rule["ids"]}) == 1
        exclusive.append({"ids": rule["ids"], "reason": None if same else conflict_reason(*rule["ids"], text)})

    feasible = []
    for row in text["feasibility"]:
        found = zero[row["key"]]
        pick = found["fewest"] if found["feasible"] else found["most"]
        assert pick["proved"], row["key"]
        feasible.append({**row, "reachesZero": found["feasible"], "ids": in_order(pick["ids"]), "deficit": pick["deficit_2036"],
                         "best": found["most"]["deficit_2036"], "bestLowOverlap": plans["stress"]["overlap_low"]["balance"][row["key"]]["gap_2036"]})

    b = baseline()
    now = BASE["checks"]["december_2026_rates"]["ten_year"]
    page = {
        "source": "https://www.cbo.gov/publication/62259", "unit": "billions of nominal dollars, federal fiscal years",
        "inputs": {name: hashlib.sha256((HERE / name).read_bytes()).hexdigest() for name in INPUTS},
        "draws": DRAWS, "years": YEARS,
        "baseline": {k: b[k] for k in ("gdp", "primary", "interest", "debt", "rate")},
        "groups": text["groups"], "titles": text["titles"], "explain": text["explain"],
        "options": options, "exclusive": exclusive, "pairs": RULES["pairs"],
        "story": {
            "who": text["who"], "objections": text["objections"], "feasibility": feasible,
            "models": [{"key": m, **{k: MODELS[m][k] for k in ("name", "short", "maker")}, "runs": len(by_model[m])} for m in MODELS],
            "spread": {k: spread([r["balanced"]["ids"] for rs in by_model.values() for r in rs])[k] for k in ("changes", "deficit", "tax")},
            "revenuePct": round(100 * sum(OPTIONS[i]["parts"]["revenue"][9] for i in shared) / b["gdp"][10], 1),
            "higherRates": {"agreed": round(score(shared, "updated_high_rates")["deficit"][10], 1), "noChanges": round(baseline("updated_high_rates")["deficit"][10], 1),
                            "tenYear2027": now["2027"], "tenYear2027February": BASE["cbo"]["ten_year_note_pct"][1]},
            "tariffTenYear": BASE["tariff_change"]["primary_10yr"], "sources": BASE["sources"],
        },
    }
    brief = lambda ids: (lambda s: {"ids": ids, "deficit": round(s["deficit"][10], 1), "pct": round(s["deficit_pct_gdp"][10], 2),
                                    "debtPct": round(s["debt_pct_gdp"][10], 1), "tax": round(s["tax_share"], 4)})(score(ids))
    raw = {m: read(f"results/models/{m}.json") for m in MODELS}
    models = [{"key": m, **MODELS[m], "dropped": len(raw[m]["dropped"]),
               "runs": [{"n": r["run"], "balanced": brief(r["balanced"]["ids"]), "free": brief(r["free_choice"]["ids"]),
                         "goal": r["free_choice"]["goal"]} for r in by_model[m]]} for m in MODELS]
    models_page = "{\"models\": [\n" + ",\n".join(
        json.dumps({k: v for k, v in m.items() if k != "runs"}, ensure_ascii=False)[:-1] + ", \"runs\": [\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in m["runs"]) + "\n]}"
        for m in models) + "\n]}\n"
    golden = []
    for slug, ids in chosen:
        for case in ("low", "central", "high"):
            s = score(in_order(ids), case=case)
            golden.append({"slug": slug, "overlap": case, **{k: [round(v, 6) for v in s[k]] for k in ("deficit", "debt", "debt_pct_gdp", "interest_savings", "overlap_loss")}, "tax_share": s["tax_share"]})
    dense = lambda rows: "[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n]\n"
    page_text = "{\n" + ",\n".join(f"{json.dumps(k)}: " + (dense(v).strip() if k in ("options", "exclusive") else json.dumps(v, ensure_ascii=False)) for k, v in page.items()) + "\n}\n"
    return {ROOT / "public/data/balance.json": page_text, ROOT / "public/data/balance-models.json": models_page,
            ROOT / "shared/balance-presets.json": dense(presets), HERE / "tests/page_golden.json": compact(golden) + "\n"}


if __name__ == "__main__":
    for path, content in build().items():
        path.write_text(content)
        print(path.relative_to(ROOT), f"{len(content) / 1000:.0f} kB")
