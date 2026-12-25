"""Write briefing.md: all that someone needs to choose a plan, in neutral words."""
from collections import defaultdict
from pathlib import Path

from model import BASE, OPTIONS, RULES, TARGETS, baseline, score

TAG = {"yes": "T", "partial": "t"}
BENEFIT = {"cut": "B", "provider": "b"}


def flags(o):
    t = o["tags"]
    out = TAG.get(t["under_100k_tax"], "") + BENEFIT.get(t["ss_medicare"], "")
    out += "D" if t["measured_against"] != "baseline" else ""
    return out + ("A" if t["needs_appropriations"] else "")


def main():
    b, start = baseline(), score([])
    lines = ["# Briefing: choose a plan for the US federal budget", "",
             "Choose any set of options from the list. The options and savings come from the Congressional Budget Office (CBO). The combining rules are ours. Options are in CBO's order, and the order carries no recommendation.", "",
             "## Where things stand", "",
             "Baseline: CBO's February 2026 projection, updated with Treasury's fiscal 2026 result and tariff changes through July 31, 2026. Billions of dollars.", "",
             "| Fiscal year | Deficit | Interest | Deficit before interest | Debt, % of GDP |", "|---|---|---|---|---|"]
    for t in (0, 1, 5, 10):
        lines.append(f"| {2026 + t} | {b['deficit'][t]:,.0f} | {b['interest'][t]:,.0f} | {b['primary'][t]:,.0f} | {start['debt_pct_gdp'][t]:.1f} |")
    lines += ["", f"GDP in 2036: {b['gdp'][10]:,.0f}. Deficits from 2027 to 2036 add up to {sum(b['deficit'][1:]):,.0f}.", "", "## Targets, judged in 2036", ""]
    for k, text in TARGETS.items():
        lines.append(f"- `{k}`: {text}. Missing without any policy: {start['targets'][k]['gap']:,.0f}{' of debt' if k == 'stable_debt' else ''}.")
    lines += ["", "Savings also cut interest. A plan does not have to meet every target. You may decide which matter, and what is fair.", "",
              "## Options", "",
              "Columns: id, what it does, 10-year savings, savings in 2036, flags. Savings are before interest. \"Affects\" follows CBO's descriptions.", "",
              "Flags: T = broad tax increase that reaches people under about $100,000. t = may reach some of them. B = cuts Social Security or Medicare benefits. b = cuts Medicare payments to providers. D = CBO describes the savings against the Defense Department's own plan, which costs more than CBO's baseline, so they may be overstated. A = needs yearly funding decisions by Congress.", ""]
    groups = defaultdict(list)
    for o in OPTIONS.values():
        groups[o["option"]].append(o)
    chapter = None
    for n, group in groups.items():
        side = "Spending options" if group[0]["side"] == "spending" else "Tax options"
        if side != chapter:
            lines += ([""] if chapter else []) + [f"### {side}", ""]
            chapter = side
        affected = dict.fromkeys(o["affected"] for o in group)
        for o in group:
            lines.append(f"- {o['id']}: {o['name']} | {o['savings_10yr']:,.0f} | {o['savings_2036']:,.0f} | {flags(o) or '-'}")
        lines.append(f"  - Affects: {' / '.join(affected)}")
    lines += ["", "## Combining options", "",
              "Never combine two versions of the same option (37a with 37b). Option 7 is the exception: 7a, 7b, 7c and 7d can go together. Also never combine:", ""]
    across = defaultdict(set)
    for r in RULES["exclusive"]:
        numbers = sorted({OPTIONS[i]["option"] for i in r["ids"]})
        if len(numbers) > 1:
            left, right = numbers
            across[(left, r["reason"])].add("49b" if right == 49 else str(right))
    for (left, reason), rights in across.items():
        lines.append(f"- {left} with {', '.join(sorted(rights, key=lambda x: int(x.rstrip('b'))))}. {reason}")
    lines += ["", "Some options overlap, so together they save less than their sum. The scorer removes a share of the smaller option's savings (central share shown; the scorer also gives a low and high case):", ""]
    pairs = defaultdict(list)
    for r in RULES["overlaps"]:
        pairs[(r["central"], r["reason"])].append(f"{r['a']}+{r['b']}")
    for (share, reason), found in sorted(pairs.items(), key=lambda x: -x[0][0]):
        shown = "most pairs of taxes on income, pay or profits" if len(found) > 20 else ", ".join(found)
        lines.append(f"- {100 * share:g}%: {shown}. {reason}")
    lines += ["", "## Score a plan", "",
              "From the `model` folder:", "", "    python cli.py '[\"id\", \"id\"]' --text", "",
              "Leave out `--text` for full JSON. It gives yearly deficits, interest, debt, overlap losses, the tax and spending split, the chance of meeting each target in 40,000 simulated futures, and any broken rule.", "",
              "## Limits to keep in mind", "",
              "- These are only the options CBO chose to price. Other policies exist.",
              "- Savings leave out effects on the wider economy, good or bad.",
              "- A plan that just meets a target in the central case meets it in about half of simulated futures.",
              f"- Source: {BASE['sources']['cbo_10yr'].split('/system')[0]}/publication/62259", ""]
    text = "\n".join(lines)
    (Path(__file__).parent / "briefing.md").write_text(text)
    print(f"briefing.md: {len(text):,} characters")


if __name__ == "__main__":
    main()
