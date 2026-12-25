"""Score a plan from the command line.

  python cli.py '["37b", "60b", "19"]'
  python cli.py plan.json --baseline cbo --text
  echo '["37b"]' | python cli.py -

Prints JSON (or a short table with --text). Exit code 2 means the plan breaks a rule.
"""
import argparse
import json
import sys
from pathlib import Path

from model import BASELINES, OPTIONS, TARGETS, YEARS, baseline, long_term, rate_feedback, score, violations


def report(ids, base="updated", odds=True):
    problems = violations(ids)
    if problems:
        return {"ids": ids, "valid": False, "violations": problems}
    s, b = score(ids, base), baseline(base)
    r1 = lambda values: [round(v, 1) for v in values]
    cases = {c: score(ids, base, c) for c in ("low", "high")}
    options = [OPTIONS[i] for i in ids]
    tax = sum(sum(o["savings"]) for o in options if o["side"] == "tax")
    revenue = sum(o["parts"]["revenue"][9] for o in options)
    share = lambda test: [o["id"] for o in options if test(o)]
    out = {
        "ids": ids, "valid": True, "violations": [], "baseline": base,
        "years": YEARS, "deficit": r1(s["deficit"]), "deficit_pct_gdp": [round(v, 2) for v in s["deficit_pct_gdp"]],
        "primary_deficit": r1(s["primary_deficit"]), "interest": r1(s["interest"]),
        "debt": r1(s["debt"]), "debt_pct_gdp": r1(s["debt_pct_gdp"]),
        "no_policy": {"deficit_2036": round(b["deficit"][10], 1), "debt_pct_gdp_2036": round(100 * b["debt"][10] / b["gdp"][10], 1)},
        "ten_year": {k: round(v, 1) for k, v in s["ten_year"].items()},
        "ten_year_overlap_loss_range": [round(cases[c]["ten_year"]["overlap_loss"], 1) for c in ("low", "high")],
        "deficit_2036_overlap_range": [round(cases[c]["deficit"][10], 1) for c in ("low", "high")],
        "gross_split_10yr": {"taxes": round(tax, 1), "spending": round(s["ten_year"]["gross_savings"] - tax, 1), "tax_share": None if s["tax_share"] is None else round(s["tax_share"], 3)},
        "added_revenue_2036_pct_gdp": round(100 * revenue / b["gdp"][10], 2),
        "targets": {k: {"meaning": TARGETS[k], "met": v["met"], "short_by_2036": round(v["gap"], 1)} for k, v in s["targets"].items()},
        "flags": {
            "cuts_social_security_or_medicare_benefits": share(lambda o: o["tags"]["ss_medicare"] == "cut"),
            "cuts_medicare_provider_payments": share(lambda o: o["tags"]["ss_medicare"] == "provider"),
            "broad_tax_on_people_under_100k": share(lambda o: o["tags"]["under_100k_tax"] == "yes"),
            "may_partly_reach_people_under_100k": share(lambda o: o["tags"]["under_100k_tax"] == "partial"),
            "savings_measured_against_dod_plan": share(lambda o: o["tags"]["measured_against"] != "baseline"),
            "needs_yearly_appropriations": share(lambda o: o["tags"]["needs_appropriations"]),
        },
        "to_2056": {k: v if k == "years" else r1(v) for k, v in long_term(ids, base).items()},
        "separate_case_lower_rates_from_less_debt": {f"{bp}_basis_points": {k: round(v, 1) for k, v in rate_feedback(ids, base, bp).items()} for bp in (1, 2, 3)},
    }
    if odds:
        from montecarlo import chances, draw_world
        out["simulation"] = chances(ids, draw_world(base=base))
    return out


def text(r):
    if not r["valid"]:
        return "This plan breaks a rule:\n  " + "\n  ".join(r["violations"])
    lines = [f"{len(r['ids'])} options on the {r['baseline']} baseline: {' '.join(r['ids'])}", "", "year   deficit   % GDP   interest   debt % GDP"]
    lines += [f"{y}  {d:>8,.0f}   {p:>5.1f}   {i:>8,.0f}   {q:>10.1f}" for y, d, p, i, q in zip(r["years"], r["deficit"], r["deficit_pct_gdp"], r["interest"], r["debt_pct_gdp"])]
    t = r["ten_year"]
    lines += ["", f"10-year net savings ${t['net_savings']:,.0f}B after ${t['overlap_loss']:,.0f}B of overlap, plus ${t['interest_savings']:,.0f}B less interest",
              f"Tax share of gross savings: {r['gross_split_10yr']['tax_share']}", ""]
    for k, v in r["targets"].items():
        chance = r.get("simulation", {}).get("probability", {}).get(k)
        lines.append(f"{'MET ' if v['met'] else 'MISS'} {v['meaning']}: {'room of' if v['met'] else 'short by'} ${abs(v['short_by_2036']):,.0f}B" + (f"; met in {chance:.0%} of simulations" if chance is not None else ""))
    return "\n".join(lines)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("plan", help="JSON list of ids, a file holding one, or - for stdin")
    a.add_argument("--baseline", choices=BASELINES, default="updated")
    a.add_argument("--text", action="store_true")
    a.add_argument("--no-odds", action="store_true", help="skip the simulation")
    args = a.parse_args()
    raw = sys.stdin.read() if args.plan == "-" else args.plan if args.plan.lstrip().startswith("[") else Path(args.plan).read_text()
    ids = json.loads(raw)
    if not isinstance(ids, list) or not all(isinstance(i, str) for i in ids):
        a.error('the plan must be a JSON list of ids, such as ["37b", "19"]')
    r = report(ids, args.baseline, not args.no_odds)
    if args.text:
        print(text(r))
    else:
        from build_options import compact
        print(compact(r))
    sys.exit(0 if r["valid"] else 2)


if __name__ == "__main__":
    main()
