"""Monte Carlo: how often does a plan meet each target once the future is uncertain?

What varies, and where each size comes from:
  interest rates   lasting shift, sd 0.8 points. CBO's 5-year 10-year-note forecasts: RMSE 1.2, average error 0.9 (pub. 61334)
  growth           lasting shift in real growth, sd 0.49 points a year. CBO: 5% chance above 2.6% vs 1.8% central (pub. 62184)
                   Budget effect per 0.1 point from CBO's rules of thumb (pub. 62257), including its interest-rate response
  other deficits   correlated yearly shocks sized so primary deficit errors match CBO's record: sd 2.2% of GDP in
                   year 6 and 2.6% in year 11 (computed from pub. 60664 data), 1.5% in the budget year
  cost estimates   common error of 7% for all taxes and 3% for all spending (CBO's average absolute errors for total
                   revenues, 5.7%, and outlays, 2.5%, turned into sds); plus 20% for each option separately (our assumption)
  overlaps         triangular between the low, central and high cases (our assumption)

Shocks are centred on the baseline: CBO says its projections aim for the middle of likely outcomes.
Not included: new laws, recessions beyond the above, or Congress undoing a plan.
"""
import numpy as np

from model import BASE, CASES, OPTIONS, PAIRS, PARAMS, TARGETS, baseline, score

DRAWS, SEED = 40000, 20261223
RATE_SD, GROWTH_SD = 0.8, 0.49
OTHER_SD, OTHER_MEMORY = 1.45, 0.78
TAX_SD, SPENDING_SD, OPTION_SD = 0.07, 0.03, 0.20


def draw_world(draws=DRAWS, seed=SEED, base="updated"):
    """Everything that does not depend on the plan. Reuse it so plans face the same futures."""
    rng = np.random.default_rng(seed)
    b = baseline(base)
    thumb = BASE["checks"]["rules_of_thumb"]["productivity_minus_0.1pp"]
    rate = rng.normal(0, RATE_SD / 100, draws)
    growth = rng.normal(0, GROWTH_SD, draws)
    noise = rng.normal(0, OTHER_SD / 100, (draws, 10))
    other = np.zeros((draws, 10))
    level = np.zeros(draws)
    for t in range(10):
        level = OTHER_MEMORY * level + noise[:, t]
        other[:, t] = level
    years = np.arange(1, 11)
    gdp = np.array(b["gdp"][1:]) * (1 + growth[:, None] / 100) ** years
    # Rules of thumb are for growth 0.1 point lower, so flip the sign for growth above baseline.
    weaker = np.array(thumb["mandatory"][1:]) - np.array(thumb["revenue"][1:])
    primary = other * gdp - growth[:, None] / 0.1 * weaker
    debt = np.array(b["debt"])
    average = (debt[:-1] + debt[1:]) / 2
    direct = -np.array(thumb["lower_rates"][1:]) / average  # average-rate change per 0.1 point of growth
    existing = rate[:, None] * np.array(PARAMS["rate_passthrough"][1:]) + growth[:, None] / 0.1 * direct
    return {"base": base, "b": b, "rate": rate, "gdp": gdp, "primary": primary, "existing": existing,
            "option": rng.normal(0, 1, (draws, len(OPTIONS))), "common": rng.normal(0, 1, (draws, 2)),
            "overlap": rng.triangular(-1, 0, 1, draws), "draws": draws}


def simulate(ids, world, fixed=()):
    """Return deficits and debt (draws x 10 years). `fixed` switches off sources of uncertainty."""
    b, draws = world["b"], world["draws"]
    n = 0 * world["gdp"]
    if ids:
        order = {i: k for k, i in enumerate(OPTIONS)}
        raw = np.array([OPTIONS[i]["savings"] for i in ids])
        tax = np.array([OPTIONS[i]["side"] == "tax" for i in ids])
        own = world["option"][:, [order[i] for i in ids]]
        factor = np.exp(OPTION_SD * own - OPTION_SD**2 / 2)
        factor *= 1 + np.where(tax, TAX_SD * world["common"][:, :1], SPENDING_SD * world["common"][:, 1:])
        gross = (raw.sum(0) + 0 * n) if "costs" in fixed else factor @ raw
        chosen, loss = set(ids), {c: np.zeros(10) for c in CASES}
        for p in PAIRS:
            if p[0] in chosen and p[1] in chosen:
                small = np.maximum(0, np.minimum(OPTIONS[p[0]]["savings"], OPTIONS[p[1]]["savings"]))
                for c, column in CASES.items():
                    loss[c] += p[column] * small
        u = (0 * world["overlap"] if "overlaps" in fixed else world["overlap"])[:, None]
        lost = loss["central"] + np.where(u < 0, -u * (loss["low"] - loss["central"]), u * (loss["high"] - loss["central"]))
        total = raw.sum(0)
        n = gross - lost * np.divide(gross, total, out=np.ones_like(gross), where=np.abs(total) > 1)
    zero = 0 * world["gdp"]
    shock = zero if "rates" in fixed else world["existing"]
    new_rate = np.zeros(draws) if "rates" in fixed else world["rate"]
    push = zero if "economy" in fixed else world["primary"]
    gdp = np.broadcast_to(np.array(b["gdp"][1:]), zero.shape) if "economy" in fixed else world["gdp"]
    extra = np.zeros(draws)
    deficits, debts, primaries = [], [], []
    for t in range(10):
        change = push[:, t] - n[:, t]
        existing = shock[:, t] * (b["debt"][t] + b["debt"][t + 1]) / 2
        interest = existing + (b["rate"][t + 1] + new_rate) * (extra + (change + existing) / 2)
        extra = extra + change + interest
        primaries.append(b["primary"][t + 1] + change)
        deficits.append(primaries[-1] + b["interest"][t + 1] + interest)
        debts.append(b["debt"][t + 1] + extra)
    return {"deficit": np.array(deficits).T, "debt": np.array(debts).T, "primary": np.array(primaries).T, "gdp": gdp}


def chances(ids, world, fixed=()):
    """Probability of meeting each target in 2036, and the spread of outcomes."""
    r, b = simulate(ids, world, fixed), world["b"]
    gdp, deficit = r["gdp"][:, 9], r["deficit"][:, 9]
    ratio, share = r["debt"][:, 9] / gdp, deficit / gdp
    today = b["debt"][0] / b["gdp"][0]
    met = {"balance": deficit <= 0, "primary_balance": r["primary"][:, 9] <= 0, "stable_debt": ratio <= today, "deficit_3pct": share <= 0.03}
    spread = lambda x: [round(float(v), 1) for v in np.percentile(100 * x, [5, 25, 50, 75, 95])]
    return {"probability": {k: round(float(met[k].mean()), 3) for k in TARGETS},
            "deficit_pct_gdp_2036_p5_p25_p50_p75_p95": spread(share), "debt_pct_gdp_2036_p5_p25_p50_p75_p95": spread(ratio)}


def record_check(world):
    """Compare simulated no-policy errors with CBO's published record."""
    r, b = simulate([], world), world["b"]
    out = {}
    for name, t in (("budget_year", 0), ("sixth_year", 4), ("eleventh_year", 9)):
        gdp = np.array(b["gdp"][1:])[t]
        d = r["deficit"][:, t] / r["gdp"][:, t] - b["deficit"][t + 1] / gdp
        p = r["primary"][:, t] / r["gdp"][:, t] - b["primary"][t + 1] / gdp
        a = r["debt"][:, t] / r["gdp"][:, t] - b["debt"][t + 1] / gdp
        out[name] = {k: round(float(100 * v.std()), 1) for k, v in (("deficit", d), ("primary", p), ("debt", a))}
    return out


if __name__ == "__main__":
    import json
    import time
    start = time.time()
    world = draw_world()
    print("simulated error sizes", json.dumps(record_check(world)))
    print("CBO's record         ", json.dumps(BASE["checks"]["forecast_errors_pct_gdp"]))
    print("no policy", chances([], world), round(time.time() - start, 1), "s")
