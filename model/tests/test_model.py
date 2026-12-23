"""The model reproduces CBO and behaves sensibly."""
import json
import random
import subprocess
import sys
from pathlib import Path

import pytest

from model import BASE, BASELINES, CASES, OPTIONS, PARAMS, baseline, extra_debt_path, long_term, rate_feedback, savings, score, violations

HERE = Path(__file__).parent
C = BASE["cbo"]
GOLDEN = json.loads((HERE / "golden.json").read_text())


def random_plan(rng, size):
    ids, plan = list(OPTIONS), []
    rng.shuffle(ids)
    for i in ids:
        if len(plan) < size and not violations(plan + [i]):
            plan.append(i)
    return plan


def test_no_policy_is_cbo_baseline():
    s = score([], "cbo")
    assert s["debt"] == C["debt"]
    assert s["deficit"] == pytest.approx(C["deficit"], abs=1.5)


def test_structural_interest_error():
    r = PARAMS["report"]["structural_vs_cbo"]
    assert r["largest_interest_error_pct"] < 2 and abs(r["interest_10yr_error_pct"]) < 0.5 and abs(r["debt_2036_error_pct_gdp"]) < 0.25


@pytest.mark.parametrize("name", PARAMS["report"]["debt_service_examples"])
def test_debt_service_matches_cbo(name):
    r = PARAMS["report"]["debt_service_examples"][name]
    assert r["ours_2036"] == pytest.approx(r["cbo_2036"], abs=1) and r["ours_10yr"] == pytest.approx(r["cbo_10yr"], abs=4)


@pytest.mark.parametrize("name", PARAMS["report"]["rate_scenarios"])
def test_rate_scenarios_match_cbo(name):
    r = PARAMS["report"]["rate_scenarios"][name]
    assert r["ours_10yr"] == pytest.approx(r["cbo_10yr"], rel=0.03) and r["ours_2036"] == pytest.approx(r["cbo_2036"], rel=0.06)


def test_other_published_checks():
    rate = PARAMS["marginal_rate"]
    # CBO's options report: $50B less borrowing in 2027 saves about $20B of interest over 2028-2036.
    interest, _ = extra_debt_path([0, -50] + [0] * 9, 0, rate)
    assert -sum(interest[2:]) == pytest.approx(20, abs=1)
    # CBO's tariff update: $0.7T of lost revenue adds about $0.2T of interest, $0.9T in all.
    duties = C["customs_duties"]
    interest, _ = extra_debt_path([0] + [700 * d / sum(duties[1:]) for d in duties[1:]], 0, rate)
    assert round(sum(interest) / 1000, 1) == 0.2 and round((700 + sum(interest)) / 1000, 1) == 0.9


@pytest.mark.parametrize("base", BASELINES)
def test_accounting(base):
    rng = random.Random(7)
    for size in (1, 5, 15, 40):
        ids = random_plan(rng, size)
        s, b = score(ids, base), baseline(base)
        for t in range(1, 11):
            assert s["primary_deficit"][t] + s["interest"][t] == pytest.approx(s["deficit"][t])
            assert s["gross_savings"][t] - s["overlap_loss"][t] == pytest.approx(s["net_savings"][t])
            change = s["debt"][t] - s["debt"][t - 1] - s["deficit"][t]
            assert change == pytest.approx(b["debt"][t] - b["debt"][t - 1] - b["deficit"][t])
        saved = s["ten_year"]["total_deficit_reduction"]
        assert b["debt"][10] - s["debt"][10] == pytest.approx(saved)


def test_updated_baseline_debt_adds_up():
    b = baseline("updated")
    assert b["debt"][0] == pytest.approx(BASE["fy2026_actual"]["debt"]) and b["deficit"][0] == BASE["fy2026_actual"]["deficit"]
    for t in range(1, 11):
        assert b["debt"][t] - b["debt"][t - 1] - b["deficit"][t] == pytest.approx(C["other_financing"][t], abs=1.5)


@pytest.mark.parametrize("case", CASES)
def test_adding_an_option_never_hurts(case):
    """A saving never makes the deficit worse in a year when the option itself saves money."""
    rng = random.Random(11)
    for _ in range(600):
        plan = random_plan(rng, rng.choice([3, 10, 25, 60]))
        extra, rest = plan[-1], plan[:-1]
        before, after = savings(rest, case)[2], savings(plan, case)[2]
        for t in range(10):
            if OPTIONS[extra]["savings"][t] >= 0:
                assert after[t + 1] >= before[t + 1] - 1e-6, (extra, t)


def test_overlap_cases_are_ordered_and_order_does_not_matter():
    ids = random_plan(random.Random(3), 30)
    low, mid, high = (sum(savings(ids, c)[1]) for c in ("low", "central", "high"))
    assert low < mid < high < sum(savings(ids)[0]) * 0.25
    assert score(ids)["deficit"] == pytest.approx(score(ids[::-1])["deficit"])


@pytest.mark.parametrize("case", GOLDEN["invalid"], ids=lambda c: c["name"])
def test_broken_rules_are_refused(case):
    assert len(violations(case["ids"])) == case["violations"]
    with pytest.raises(ValueError):
        score(case["ids"])


@pytest.mark.parametrize("case", GOLDEN["valid"], ids=lambda c: c["name"])
def test_golden(case):
    s = score(case["ids"], case["baseline"], case["overlap_case"])
    for key, want in case["expect"].items():
        if key == "targets_met":
            assert {k: v["met"] for k, v in s["targets"].items()} == want
        else:
            assert s[key] == pytest.approx(want, abs=1e-4)


def test_long_term_matches_cbo_without_policy():
    path = long_term([], "cbo")
    assert path["debt_pct_gdp"] == pytest.approx(BASE["long_term"]["debt_pct"], abs=0.1)
    plan = long_term(["19", "38b", "49a"])
    assert all(a < b for a, b in zip(plan["debt_pct_gdp"], plan["baseline_debt_pct_gdp"]))


def test_rate_feedback_direction():
    ids = ["38b", "49a", "19"]
    results = [rate_feedback(ids, basis_points=bp)["deficit_2036"] for bp in (0, 1, 2, 3)]
    assert results[0] == pytest.approx(score(ids)["deficit"][10]) and results == sorted(results, reverse=True)


def test_command_line():
    run = lambda plan: subprocess.run([sys.executable, str(HERE.parent / "cli.py"), plan, "--no-odds"], capture_output=True, text=True)
    good, bad = run('["37b", "19"]'), run('["37a", "37b"]')
    assert good.returncode == 0 and json.loads(good.stdout)["valid"]
    assert bad.returncode == 2 and not json.loads(bad.stdout)["valid"]
