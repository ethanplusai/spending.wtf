# Balance-the-budget model

Combines CBO's published options for reducing the deficit and tests whether they reach four targets in 2036.

    ./run_all.sh                                  # rebuild everything, run every test
    python cli.py '["37b", "19"]' --text          # score one plan
    python cli.py plan.json                       # the same, as JSON

`run_all.sh` makes a Python environment outside the repo. Set `MODEL_VENV` to choose where. Seeds are fixed, so results repeat.

| Path | What it is |
|---|---|
| `build_options.py` | Names, tags, exclusive sets and overlap sizes, written by hand. Writes `data/options.json` and `data/rules.json` |
| `extract_tables.py` | Reads the text of CBO's options workbook. Needed only when CBO revises it |
| `calibrate.py` | Fits the interest model and reports its error against CBO |
| `model.py`, `SPEC.md` | The central case, and how to port it |
| `montecarlo.py` | 40,000 simulated futures |
| `optimize.py` | Exact search. Writes `results/plans.json` |
| `make_briefing.py` | Writes `briefing.md`, a summary for someone choosing a plan |
| `collect_runs.py` | Checks the plans the AI models handed in, saves them in `results/models/`, and works out what they agree on |
| `make_page.py`, `page_text.json` | Builds the data file for spending.wtf/balance, with its wording |
| `tests/` | Checks against CBO, and a second calculation of the main results |

## The models' tries

`results/models/` holds 25 tries each by four models, and `prompt.txt`, the instructions they all got. Each try started in a new folder with only the briefing, the data files and the scoring tool. Web search, saved memory and personal instructions were off. Reasoning effort was set to high.

Claude Opus 5.6 ran in Claude Code, GPT-6.3 Astra in Codex, and Grok 4.7 and Gemini 4 Neon in Grok Build.

A model backs a change when it picks it in more than half of its tries. The shared plan holds the changes all four back. When they back different versions of one option, the version with the most votes wins. We set this rule before looking at the results.

`results/runs/` holds an earlier test: five tries by Claude alone.

## Sources

Every number from CBO or Treasury sits in `data/` with a link: `sources` in `baseline.json` and `url` on each option. The options come from CBO's *Options for Reducing the Deficit: 2027 to 2036*, publication [62259](https://www.cbo.gov/publication/62259).

## Baselines

- `cbo`: February 2026, as printed.
- `updated`, the default: Treasury's fiscal 2026 result, plus the tariff changes CBO counted through July 31, 2026. CBO gave a 10-year total ($0.7 trillion before interest), so the yearly split is ours. It leaves out other laws passed since February, and higher interest rates.
- `updated_high_rates`: a stress case using CBO's December 2026 interest rates. It counts the cost of higher rates but not the extra revenue that faster nominal growth could bring, so it leans pessimistic.

## Our assumptions, not CBO's

1. **Overlaps.** CBO says its options cannot simply be added, but gives few sizes. Each overlapping pair loses a share of the smaller option's savings. Low, central and high shares are 10%, 30% and 55% for direct overlaps, 0%, 5% and 15% for light ones, and 0%, 1.5% and 3% where two taxes only share a base. Four kinds of pair have their own sizes. Every pair has a written reason in `rules.json`.
2. **Exclusive sets across options.** Alternatives within one option cannot be combined, except the four in Option 7, which change different rates. We also bar: 1 with 2, 6 with 7, 17 with 18, 18 with 49b, and 23 with 24 to 31.
3. **Interest on savings.** The rate on avoided debt is fitted to one CBO example and checked on others. Replaying large plans through the fuller debt model gives about 10% more interest savings, so the main figures are slightly cautious.
4. **No wider economic effects.** Main results leave out any slowdown from tax increases or spending cuts, and any gain from lower debt. `rate_feedback()` shows a separate case where less debt lowers interest rates.
5. **Simulation sizes** not taken from CBO: the 20% error on each option, the overlap range, and how long budget surprises last.
6. **After 2036.** See SPEC.md.

## Judgement calls in the tags

- **Broad tax on people under about $100,000** means the design has no threshold protecting them and it falls directly on a broad group of households or on consumer prices. The 2-point surtax that starts at $100,000 (38b) and the top-four-brackets increase (37b, from $105,700 of taxable income for single filers in 2026, [IRS](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf)) are therefore not tagged.
- **Partial** covers taxes that may reach some of them indirectly, such as corporate taxes and capital gains. These pass the main limit and fail the strict one.
- **Social Security or Medicare benefit cut** includes higher Part B premiums, Medicare Advantage cuts, disability insurance rules and slower cost-of-living increases. Lower payments to hospitals and doctors are tagged `provider`, not `cut`. TRICARE for Life fees (5) are not tagged.

## The Pentagon problem

CBO measures options 26 to 30 against DoD's own plan, and describes Option 23 the same way. DoD's plan costs about $3.1 trillion more over 10 years than the defense spending in CBO's baseline. If Congress would not have funded that plan, these cuts save less than shown, possibly nothing. Main results use CBO's printed figures. `no_dod_plan_savings` leaves these options out.
