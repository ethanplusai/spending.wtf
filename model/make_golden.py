"""Write tests/golden.json: plans and the exact central-case answers any port must reproduce."""
import json
from pathlib import Path

from build_options import compact
from model import score, violations

CASES = [
    ("No policy, updated baseline", [], "updated"),
    ("No policy, CBO baseline", [], "cbo"),
    ("One option", ["37b"], "updated"),
    ("One option with an early cost", ["62"], "updated"),
    ("Two taxes on the same income", ["37a", "38a"], "updated"),
    ("Value-added tax with other consumption taxes", ["60a", "59b", "61a", "63"], "cbo"),
    ("Spending only", ["6b", "10", "15a", "18b", "19", "22", "23", "36"], "updated"),
    ("Medicaid matching rates combined", ["7a", "7b", "7c", "7d"], "updated"),
    ("Same hospitals and drugs", ["8c", "9b", "11", "12a", "13b", "14"], "cbo"),
    ("Discretionary options with side effects", ["4b", "24", "25", "31", "34", "35b"], "updated"),
    ("Mixed plan", ["3c", "17a", "20", "32", "38b", "40c", "45", "47b", "49b", "51"], "updated"),
    ("Mixed plan, higher rates", ["3c", "17a", "20", "32", "38b", "40c", "45", "47b", "49b", "51"], "updated_high_rates"),
    ("Low overlap case", ["37a", "38a", "48b", "60a"], "updated", "low"),
    ("High overlap case", ["37a", "38a", "48b", "60a"], "updated", "high"),
]
INVALID = [
    ("Two versions of one option", ["37a", "37b"]),
    ("Specific DoD saving inside the DoD-wide cut", ["23", "30"]),
    ("Flat benefit and a new benefit formula", ["17b", "18a"]),
    ("Flat benefit and extra benefits for high earners", ["18a", "49b"]),
    ("Medicaid caps and matching rates", ["6a", "7b"]),
    ("Unknown id", ["99z"]),
    ("Repeated id", ["19", "19"]),
]


def main():
    valid = []
    for name, ids, base, *case in CASES:
        s = score(ids, base, *(case or ["central"]))
        keep = ("gross_savings", "overlap_loss", "net_savings", "interest_savings", "deficit", "debt", "debt_pct_gdp")
        valid.append({"name": name, "ids": ids, "baseline": base, "overlap_case": s["overlap_case"],
                      "expect": {**{k: [round(v, 6) + 0.0 for v in s[k]] for k in keep}, "tax_share": s["tax_share"],
                                 "targets_met": {k: v["met"] for k, v in s["targets"].items()}}})
    data = {"tolerance": 0.001, "valid": valid,
            "invalid": [{"name": n, "ids": ids, "violations": len(violations(ids))} for n, ids in INVALID]}
    (Path(__file__).parent / "tests/golden.json").write_text(compact(data) + "\n")
    print(len(valid), "valid and", len(INVALID), "invalid cases")


if __name__ == "__main__":
    main()
