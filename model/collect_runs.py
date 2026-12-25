"""Check every model's runs, count their votes and work out what all the models agree on.

  python collect_runs.py FOLDER     read FOLDER/<model>-<n>/plan.json, check each plan, write results/models/<model>.json
  python collect_runs.py            only recount, from the files already in results/models

The rule was fixed before the runs were read. A model backs a change when more than half of its runs
picked it. The shared plan holds the changes every model backs. When all of them back an option but not
one version of it, the version with the highest average share of votes is used.
"""
import json
import sys
from collections import Counter
from pathlib import Path

from build_options import compact
from model import HERE, OPTIONS, score, violations

MODELS = {
    "opus": {"name": "Claude Opus 5.6", "short": "Claude", "maker": "Anthropic", "id": "claude-opus-5-6"},
    "astra": {"name": "GPT-6.3 Astra", "short": "GPT", "maker": "OpenAI", "id": "gpt-6.3-astra"},
    "grok": {"name": "Grok 4.7", "short": "Grok", "maker": "xAI", "id": "grok-4.7"},
    "neon": {"name": "Gemini 4 Neon", "short": "Gemini", "maker": "Google", "id": "gemini-4-neon"},
}
KINDS = ("balanced", "free_choice")
KEEP = ("goal", "values", "reasons", "left_out", "who_pays", "objection_left", "objection_right")
FOLDER = HERE / "results/models"


def read_run(path, n):
    """One run's two plans, or the reason it can't be counted."""
    try:
        plan = json.loads(path.read_text())
        out = {"run": n}
        for kind in KINDS:
            ids = plan[kind]["ids"]
            broken = violations(ids)
            if broken:
                return None, f"{kind} breaks a rule: {broken[0]}"
            out[kind] = {"ids": [i for i in OPTIONS if i in set(ids)], **{k: plan[kind].get(k) for k in KEEP}}
        if score(out["balanced"]["ids"])["deficit"][10] > 0:
            return None, "the balanced plan misses zero"
        return out, None
    except (OSError, ValueError, KeyError, TypeError) as error:
        return None, f"no readable plan ({type(error).__name__})"


def shares(runs, kind):
    votes = Counter(i for r in runs for i in r[kind]["ids"])
    return {i: votes[i] / len(runs) for i in OPTIONS}


def majority(runs, kind):
    """The options, then versions, that more than half of one model's runs picked."""
    return agreed({"one": runs}, kind)


def agreed(by_model, kind):
    tables = [shares(runs, kind) for runs in by_model.values()]
    families = {}
    for i, o in OPTIONS.items():
        # The four parts of Option 7 are separate changes that can be combined.
        families.setdefault(i if o["option"] == 7 else o["option"], []).append(i)
    picked = []
    for ids in families.values():
        if all(sum(t[i] for i in ids) > 0.5 for t in tables):
            picked.append(max(ids, key=lambda i: sum(t[i] for t in tables)))
    assert not violations(picked), violations(picked)
    return picked


def load():
    return {m: json.loads((FOLDER / f"{m}.json").read_text())["runs"] for m in MODELS if (FOLDER / f"{m}.json").exists()}


def main():
    if len(sys.argv) > 1:
        FOLDER.mkdir(parents=True, exist_ok=True)
        for m, about in MODELS.items():
            runs, dropped = [], []
            for path in sorted(Path(sys.argv[1]).glob(f"{m}-*"), key=lambda p: int(p.name.split("-")[1])):
                n = int(path.name.split("-")[1])
                run, problem = read_run(path / "plan.json", n)
                if run:
                    runs.append(run)
                else:
                    dropped.append({"run": n, "problem": problem})
            if runs:
                (FOLDER / f"{m}.json").write_text(compact({**about, "runs": runs, "dropped": dropped}) + "\n")
            print(m, len(runs), "counted", dropped)
    by_model = load()
    for kind in KINDS:
        plans = {"ALL": agreed(by_model, kind), **{m: majority(r, kind) for m, r in by_model.items()}}
        for name, ids in plans.items():
            s = score(ids)
            print(f"{kind:12}{name:7}{len(ids):3} changes  2036 {s['deficit'][10]:8.0f}  debt {s['debt_pct_gdp'][10]:6.1f}%  tax {s['tax_share'] or 0:.0%}  {' '.join(ids)}")


if __name__ == "__main__":
    main()
