"""Fit the interest model to CBO, then check it on CBO figures it was not fitted to.

Writes data/params.json. Structure (all of it our simplification of Treasury's portfolio):

  bills      a fixed share of the debt, repriced to the 3-month rate right away
  coupons    a pool with one average rate. Each year a share matures and is refinanced,
             and new borrowing is added, both at a blend of the 3-month and 10-year rates
"""
import json
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

HERE = Path(__file__).parent
B = json.loads((HERE / "data/baseline.json").read_text())
C, CHECK = B["cbo"], B["checks"]
N = 11
FITTED = ["bill_share", "turnover", "ten_year_weight", "opening_coupon_rate"]


def structural(p, d_short=None, d_long=None, primary=None, start_debt=None):
    """Simulate debt and interest from primary deficits and market rates. Returns (debt, interest)."""
    bill_share, turnover, weight, coupon = p
    d_short = np.zeros(N) if d_short is None else np.asarray(d_short, float)
    d_long = np.zeros(N) if d_long is None else np.asarray(d_long, float)
    primary = np.asarray(C["primary_deficit"] if primary is None else primary, float)
    other = np.asarray(C["other_financing"], float)
    short = np.asarray(C["three_month_bill_pct"]) / 100 + d_short
    long = np.asarray(C["ten_year_note_pct"]) / 100 + d_long
    debt = B["debt_2025"] if start_debt is None else start_debt
    debts, interests = [], []
    for t in range(N):
        new_rate = weight * long[t] + (1 - weight) * short[t]
        # Interest depends on the average debt in the year, which depends on interest: solve the linear equation.
        pool = (1 - bill_share) * debt
        kept = pool * (1 - turnover / 2)
        rate_pool = (kept * coupon + pool * turnover / 2 * new_rate) / pool
        rate = bill_share * short[t] + (1 - bill_share) * rate_pool
        rate_new = bill_share * short[t] + (1 - bill_share) * new_rate
        added = primary[t] + other[t]
        interest = (rate * debt + rate_new * added / 2) / (1 - rate_new / 2)
        end = debt + added + interest
        end_pool = (1 - bill_share) * end
        coupon = (pool * (1 - turnover) * coupon + (end_pool - pool * (1 - turnover)) * new_rate) / end_pool
        debt = end
        debts.append(debt)
        interests.append(interest)
    return np.array(debts), np.array(interests)


def fit():
    target = np.array(C["net_interest"], float)
    s150 = CHECK["rate_scenarios"]["plus_150bp"]
    shock = np.array(s150["on_baseline_debt"]) + np.array(s150["debt_service"])
    first = shock_timing()

    def error(p):
        _, base = structural(p)
        _, up = structural(p, first * 0.015, first * 0.015)
        return np.concatenate([(base - target) / target, 0.5 * (up - base - shock) / shock[-1]])

    return least_squares(error, [0.22, 0.2, 0.6, 0.032], bounds=([0.1, 0.05, 0.0, 0.02], [0.4, 0.6, 1.0, 0.045])).x


def shock_timing():
    """CBO's scenarios begin part-way through fiscal 2026, so year one gets a partial shock."""
    return np.array([0.6] + [1.0] * 10)


def debt_service(primary_change, marginal):
    """Extra interest from a change in primary deficits: last year's extra debt plus half of this year's."""
    extra, out = 0.0, []
    for change, m in zip(primary_change, marginal):
        interest = m * (extra + change / 2)
        extra += change + interest
        out.append(interest)
    return np.array(out)


def fit_marginal():
    """One smooth marginal rate path (start + slope), fitted to the frozen-funding example only."""
    example = CHECK["debt_service_examples"]["frozen_funding"]

    def path(q):
        return q[0] + q[1] * np.arange(N) / (N - 1)

    result = least_squares(lambda q: debt_service(example["primary"], path(q)) - example["interest"], [0.035, 0.0])
    return path(result.x)


def main():
    p = fit()
    debt, interest = structural(p)
    marginal = fit_marginal()
    target = np.array(C["net_interest"], float)
    first = shock_timing()
    report = {
        "structural_vs_cbo": {
            "interest_error_by_year": [round(x, 1) for x in interest - target],
            "interest_10yr_error_pct": round(100 * (interest[1:].sum() / target[1:].sum() - 1), 2),
            "largest_interest_error_pct": round(100 * np.max(np.abs(interest / target - 1)), 2),
            "debt_2036_error": round(debt[-1] - C["debt"][-1], 1),
            "debt_2036_error_pct_gdp": round(100 * (debt[-1] - C["debt"][-1]) / C["gdp"][-1], 2),
        },
        "debt_service_examples": {},
        "rate_scenarios": {},
    }
    for name, ex in CHECK["debt_service_examples"].items():
        ours = debt_service(ex["primary"], marginal)
        report["debt_service_examples"][name] = {
            "used_to_fit": name == "frozen_funding",
            "ours_2036": round(ours[-1], 1), "cbo_2036": ex["interest"][-1],
            "ours_10yr": round(ours[1:].sum(), 1), "cbo_10yr": sum(ex["interest"][1:]),
        }
    # How much a 1-point rate rise, starting in fiscal 2027, lifts the average rate on existing debt.
    up_debt, up = structural(p, first * 0.015, first * 0.015)
    for name, size in (("plus_150bp", 0.015), ("plus_50bp", 0.005)):
        s = CHECK["rate_scenarios"][name]
        d2, i2 = structural(p, first * size, first * size)
        ours, cbo = i2 - interest, np.array(s["on_baseline_debt"]) + np.array(s["debt_service"])
        report["rate_scenarios"][name] = {
            "used_to_fit": name == "plus_150bp",
            "ours_2036": round(ours[-1], 1), "cbo_2036": round(cbo[-1], 1),
            "ours_10yr": round(ours[1:].sum(), 1), "cbo_10yr": round(cbo[1:].sum(), 1),
        }
    # Same shock, but starting October 2026: this is the pass-through used in the simulations.
    late = np.array([0.0] + [1.0] * 10)
    size = 0.001
    base_debt = np.array(C["debt"])
    primary_fixed = structural_on_fixed_debt(p, base_debt, late * size) - structural_on_fixed_debt(p, base_debt, late * 0)
    average = (np.concatenate([[B["debt_2025"]], base_debt[:-1]]) + base_debt) / 2
    pass_through = primary_fixed / average / size
    # The higher-rate stress: CBO's December 2026 rates minus its February rates, by fiscal year.
    # 2027 averages 2026Q4-2027Q3; 2028 and 2029 average neighbouring fourth quarters; the 2029 Q4 gap is then held (our assumption).
    d_long = np.array([0.0, 0.80, 0.55, 0.45] + [0.40] * 7) / 100
    d_short = np.array([0.0, 0.875, 0.90, 0.75] + [0.70] * 7) / 100
    lifted = structural_on_fixed_debt(p, base_debt, d_short, d_long) - structural_on_fixed_debt(p, base_debt, late * 0)
    stress = {"existing_debt": [round(float(x), 6) for x in lifted / average],
              "new_debt": [round(float(x), 6) for x in p[0] * d_short + (1 - p[0]) * d_long]}
    out = {
        "note": "Fitted by calibrate.py. passthrough = share of a lasting rate change (from October 2026) that has reached the average rate on existing debt.",
        "structural": dict(zip(FITTED, [round(float(x), 5) for x in p])),
        "marginal_rate": [round(float(x), 5) for x in marginal],
        "rate_passthrough": [round(float(x), 4) for x in pass_through],
        "higher_rates": stress,
        "report": report,
    }
    (HERE / "data/params.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


def structural_on_fixed_debt(p, debts, d_short, d_long=None):
    """Interest on a given debt path, so the rate effect is not mixed with extra borrowing."""
    bill_share, turnover, weight, coupon = p
    short = np.asarray(C["three_month_bill_pct"]) / 100 + d_short
    long = np.asarray(C["ten_year_note_pct"]) / 100 + (d_short if d_long is None else d_long)
    debt, out = B["debt_2025"], []
    for t in range(N):
        new_rate = weight * long[t] + (1 - weight) * short[t]
        pool, end = (1 - bill_share) * debt, debts[t]
        rate_pool = coupon * (1 - turnover / 2) + turnover / 2 * new_rate
        rate = bill_share * short[t] + (1 - bill_share) * rate_pool
        rate_new = bill_share * short[t] + (1 - bill_share) * new_rate
        out.append(rate * debt + rate_new * (end - debt) / 2)
        end_pool = (1 - bill_share) * end
        coupon = (pool * (1 - turnover) * coupon + (end_pool - pool * (1 - turnover)) * new_rate) / end_pool
        debt = end
    return np.array(out)


if __name__ == "__main__":
    main()
