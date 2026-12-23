"""The scoring model: central case only, plain loops, no libraries. SPEC.md describes every step.

Years are positions in a list: 0 = fiscal 2026 ... 10 = fiscal 2036.
Money is billions of nominal dollars. Savings are positive when they shrink the deficit.
"""
import json
from pathlib import Path

HERE = Path(__file__).parent


def load(name):
    return json.loads((HERE / "data" / name).read_text())


BASE = load("baseline.json")
PARAMS = load("params.json")
OPTIONS = {o["id"]: o for o in load("options.json")["options"]}
RULES = load("rules.json")
PAIRS = RULES["pairs"]
YEARS = BASE["years"]
BASELINES = ["cbo", "updated", "updated_high_rates"]
CASES = {"low": 2, "central": 3, "high": 4}  # column in PAIRS
TARGETS = {
    "balance": "Total deficit of zero or less in 2036",
    "primary_balance": "Primary deficit (before interest) of zero or less in 2036",
    "stable_debt": "Debt as a share of GDP in 2036 no higher than at the end of 2026",
    "deficit_3pct": "Total deficit of 3% of GDP or less in 2036",
}


def extra_debt_path(primary_change, start_extra, rate):
    """Follow a change in borrowing through time.

    Interest each year = rate x (extra debt at the start of the year + half of this year's change).
    Returns (yearly interest change, yearly extra debt).
    """
    extra, interest, debts = start_extra, [0.0], [start_extra]
    for t in range(1, 11):
        cost = rate[t] * (extra + primary_change[t] / 2)
        extra = extra + primary_change[t] + cost
        interest.append(cost)
        debts.append(extra)
    return interest, debts


def baseline(name="updated"):
    """Return deficits, interest, debt, GDP and the rate paid on new borrowing for a baseline."""
    c = BASE["cbo"]
    gdp = [float(x) for x in c["gdp"]]
    primary = [float(x) for x in c["primary_deficit"]]
    interest = [float(x) for x in c["net_interest"]]
    debt = [float(x) for x in c["debt"]]
    rate = list(PARAMS["marginal_rate"])
    if name != "cbo":
        duties = c["customs_duties"]
        total = sum(duties[1:])
        added = [0.0] + [BASE["tariff_change"]["primary_10yr"] * d / total for d in duties[1:]]
        actual = BASE["fy2026_actual"]
        if name == "updated_high_rates":
            stress = PARAMS["higher_rates"]
            start = debt[:]
            new_rate = [r + s for r, s in zip(rate, stress["new_debt"])]
            direct = [0.0] + [stress["existing_debt"][t] * (start[t - 1] + start[t]) / 2 for t in range(1, 11)]
            rate = new_rate
        else:
            direct = [0.0] * 11
        change = [a + d for a, d in zip(added, direct)]
        more_interest, more_debt = extra_debt_path(change, actual["debt"] - debt[0], rate)
        primary = [p + a for p, a in zip(primary, added)]
        interest = [i + d + m for i, d, m in zip(interest, direct, more_interest)]
        debt = [d + m for d, m in zip(debt, more_debt)]
        interest[0] = float(actual["net_interest"])
        primary[0] = float(actual["deficit"] - actual["net_interest"])
    deficit = [p + i for p, i in zip(primary, interest)]
    return {"name": name, "gdp": gdp, "primary": primary, "interest": interest, "deficit": deficit, "debt": debt, "rate": rate}


def savings(ids, case="central"):
    """Yearly gross savings, overlap loss and net savings. Position 0 (2026) is always zero."""
    chosen = set(ids)
    gross = [0.0] + [sum(OPTIONS[i]["savings"][t] for i in ids) for t in range(10)]
    lost = [0.0] * 11
    column = CASES[case]
    for pair in PAIRS:
        if pair[0] in chosen and pair[1] in chosen:
            a, b = OPTIONS[pair[0]]["savings"], OPTIONS[pair[1]]["savings"]
            for t in range(10):
                lost[t + 1] += pair[column] * max(0.0, min(a[t], b[t]))
    return gross, lost, [g - l for g, l in zip(gross, lost)]


def violations(ids):
    chosen, out = set(ids), []
    for i in sorted(chosen - set(OPTIONS)):
        out.append(f"Unknown id: {i}")
    if len(chosen) != len(ids):
        out.append("The same id is listed more than once.")
    for rule in RULES["exclusive"]:
        both = [i for i in rule["ids"] if i in chosen]
        if len(both) > 1:
            out.append(f"Cannot combine {' and '.join(both)}: {rule['reason']}")
    return out


def score(ids, base="updated", case="central"):
    """Score a plan. Raises ValueError if it breaks a rule; use violations() to list them."""
    problems = violations(ids)
    if problems:
        raise ValueError("; ".join(problems))
    b = baseline(base)
    gross, lost, net = savings(ids, case)
    interest_change, debt_change = extra_debt_path([-n for n in net], 0.0, b["rate"])
    interest = [i + c for i, c in zip(b["interest"], interest_change)]
    primary = [p - n for p, n in zip(b["primary"], net)]
    deficit = [p + i for p, i in zip(primary, interest)]
    debt = [d + c for d, c in zip(b["debt"], debt_change)]
    tax = sum(sum(OPTIONS[i]["savings"]) for i in ids if OPTIONS[i]["side"] == "tax")
    total = sum(gross)
    result = {
        "ids": list(ids), "baseline": base, "overlap_case": case, "years": YEARS,
        "gross_savings": gross, "overlap_loss": lost, "net_savings": net,
        "interest_savings": [-c for c in interest_change],
        "primary_deficit": primary, "interest": interest, "deficit": deficit, "debt": debt,
        "deficit_pct_gdp": [100 * d / g for d, g in zip(deficit, b["gdp"])],
        "debt_pct_gdp": [100 * d / g for d, g in zip(debt, b["gdp"])],
        "ten_year": {
            "gross_savings": total, "overlap_loss": sum(lost), "net_savings": sum(net),
            "interest_savings": -sum(interest_change), "total_deficit_reduction": sum(net) - sum(interest_change),
        },
        "tax_share": tax / total if total else None,
    }
    result["targets"] = targets(result, b)
    return result


def targets(result, b):
    """For each target: met or not, and the gap in 2036 (positive = short of the target)."""
    gdp = b["gdp"][10]
    gaps = {
        "balance": result["deficit"][10],
        "primary_balance": result["primary_deficit"][10],
        "stable_debt": result["debt"][10] - b["debt"][0] / b["gdp"][0] * gdp,
        "deficit_3pct": result["deficit"][10] - 0.03 * gdp,
    }
    return {k: {"met": g <= 0, "gap": g} for k, g in gaps.items()}


# ---- After 2036: simple, clearly labelled assumptions (see SPEC.md) ----

FLAT_DOLLARS = {"57a", "58a"}  # per-unit excise taxes that are not indexed
FADES_TO_ZERO = {"50"}  # CBO says later benefit costs eventually exceed this option's revenue


def long_term(ids, base="updated"):
    """Extend a plan to 2056. Returns years, deficits and debt as a share of GDP."""
    plan, b, lt = score(ids, base), baseline(base), BASE["long_term"]
    gdp = [g * 1000 for g in lt["gdp_trillions"]]
    gdp[0] = b["gdp"][10]
    keep = plan["net_savings"][10] / plan["gross_savings"][10] if plan["gross_savings"][10] else 1.0
    tariff = (b["primary"][10] - BASE["cbo"]["primary_deficit"][10]) / gdp[0]
    base_extra = b["debt"][10] - BASE["cbo"]["debt"][10]
    plan_extra = plan["debt"][10] - BASE["cbo"]["debt"][10]
    stress = b["rate"][10] - PARAMS["marginal_rate"][10]
    years, deficit, debt, base_debt = [2036], [plan["deficit_pct_gdp"][10]], [plan["debt_pct_gdp"][10]], [100 * b["debt"][10] / gdp[0]]
    for k in range(1, 21):
        rate = PARAMS["marginal_rate"][10] + (0.042 - PARAMS["marginal_rate"][10]) * k / 20
        saved = 0.0
        for i in ids:
            o = OPTIONS[i]
            start = o["savings"][9] / gdp[0]
            if i in FLAT_DOLLARS:
                saved += o["savings"][9]
            elif i in FADES_TO_ZERO:
                saved += start * (1 - k / 20) * gdp[k]
            elif o["share_of_gdp_2056"] is not None:
                saved += (start + (o["share_of_gdp_2056"] / 100 - start) * k / 20) * gdp[k]
            else:
                saved += start * gdp[k]
        direct = stress * lt["debt_pct"][k - 1] / 100 * gdp[k - 1]
        # Extra debt relative to CBO's long-term outlook, with and without the plan.
        add_base = tariff * gdp[k] + direct
        base_cost = (rate + stress) * (base_extra + add_base / 2)
        base_extra += add_base + base_cost
        add = add_base - saved * keep
        cost = (rate + stress) * (plan_extra + add / 2)
        plan_extra += add + cost
        years.append(2036 + k)
        deficit.append(lt["primary_deficit_pct"][k] + lt["net_interest_pct"][k] + 100 * (add + cost) / gdp[k])
        debt.append(lt["debt_pct"][k] + 100 * plan_extra / gdp[k])
        base_debt.append(lt["debt_pct"][k] + 100 * base_extra / gdp[k])
    return {"years": years, "deficit_pct_gdp": deficit, "debt_pct_gdp": debt, "baseline_debt_pct_gdp": base_debt}


def rate_feedback(ids, base="updated", basis_points=2.0):
    """Separate case: lower debt pulls interest rates down (CBO: 2 basis points per point of debt/GDP).

    Market rates respond in the year debt changes; the average rate on existing debt catches up
    with the fitted pass-through. No effect on growth is included.
    """
    plan, b = score(ids, base), baseline(base)
    reach = PARAMS["rate_passthrough"]
    interest, extra = list(plan["interest"]), 0.0
    drops, last = [0.0], 0.0
    for t in range(1, 11):
        gap = 100 * (b["debt"][t - 1] - plan["debt"][t - 1] - extra) / b["gdp"][t - 1]
        drops.append(basis_points / 10000 * (gap - last))
        last = gap
        lower = sum(drops[j] * reach[t - j + 1] for j in range(1, t + 1) if t - j + 1 <= 10)
        change = -lower * (plan["debt"][t - 1] + plan["debt"][t]) / 2 + b["rate"][t] * extra
        interest[t] += change
        extra += change
    return {"interest_2036": interest[10], "deficit_2036": plan["primary_deficit"][10] + interest[10],
            "deficit_pct_gdp_2036": 100 * (plan["primary_deficit"][10] + interest[10]) / b["gdp"][10],
            "debt_pct_gdp_2036": 100 * (plan["debt"][10] + extra) / b["gdp"][10]}
