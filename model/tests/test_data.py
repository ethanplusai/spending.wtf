"""The data matches what CBO printed."""
import itertools

import pytest

from build_options import CBO_RANGES
from model import BASE, OPTIONS, PAIRS, RULES, load

TABLES = load("cbo_option_tables.json")["options"]
C = BASE["cbo"]


def test_every_option_is_here():
    assert [t["option"] for t in TABLES] == list(range(1, 65))
    assert len(OPTIONS) == 103


@pytest.mark.parametrize("table", TABLES, ids=lambda t: f"option{t['option']}")
def test_every_printed_row_adds_up(table):
    """Each of CBO's rows sums to its own 5- and 10-year totals within rounding."""
    for row in table["rows"]:
        # CBO rounds some options to whole billions; the workbook still shows them as "4.0".
        decimals = any(v != int(v) for v in row["values"])
        step = 0.1 if decimals else 10 if table["option"] == 60 else 1
        stars = row["printed"].count("*") * (0.5 if table["option"] == 17 else 0.05)
        for years, total in ((5, row["total_2027_2031"]), (10, row["total_2027_2036"])):
            assert abs(sum(row["values"][:years]) - total) <= (years + 1) * step / 2 + stars + 1e-6, row["label"]


@pytest.mark.parametrize("option", range(1, 65))
def test_range_matches_cbo_summary_table(option):
    totals = [o["cbo_headline_10yr"] for o in OPTIONS.values() if o["option"] == option]
    assert (int(min(totals) + 0.5), int(max(totals) + 0.5)) == CBO_RANGES[option]


@pytest.mark.parametrize("o", OPTIONS.values(), ids=lambda o: o["id"])
def test_each_alternative(o):
    parts = o["parts"]
    for t in range(10):
        total = parts["mandatory_outlays"][t] + parts["discretionary_outlays"][t] + parts["revenue"][t]
        assert total == pytest.approx(o["savings"][t], abs=0.051)
    whole = all(v == int(v) for v in o["savings"])
    assert sum(o["savings"]) == pytest.approx(o["savings_10yr"], abs=55 if o["option"] == 60 else 5.5 if whole else 1.1)
    assert o["affected"] and o["url"].endswith(str(62947 + o["option"]))
    assert o["side"] == ("tax" if o["option"] >= 37 else "spending")


def test_baseline_identities():
    """Revenue, outlays, interest, financing and debt fit together to within CBO's rounding."""
    for t in range(11):
        assert C["outlays"][t] - C["revenues"][t] == pytest.approx(C["deficit"][t], abs=1.5)
        assert C["primary_deficit"][t] + C["net_interest"][t] == pytest.approx(C["deficit"][t], abs=1.5)
        before = C["debt"][t - 1] if t else BASE["debt_2025"]
        assert before + C["deficit"][t] + C["other_financing"][t] == pytest.approx(C["debt"][t], abs=1.5)


def test_rules_are_consistent():
    banned = {frozenset(p) for r in RULES["exclusive"] for p in itertools.combinations(r["ids"], 2)}
    pairs = [frozenset(p[:2]) for p in PAIRS]
    assert len(pairs) == len(set(pairs)) and not banned & set(pairs)
    for a, b, low, central, high in PAIRS:
        assert a in OPTIONS and b in OPTIONS and 0 <= low <= central <= high <= 1
    assert all(r["reason"] for r in RULES["exclusive"] + RULES["overlaps"])
