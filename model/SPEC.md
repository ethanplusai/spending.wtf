# Scoring spec (central case)

Everything the browser needs. `model.py` is the reference, `tests/port.mjs` is a working JavaScript version, and `tests/golden.json` holds the answers a port must match to within $0.001 billion.

Lists have 11 places: `t = 0` is fiscal 2026 and `t = 10` is fiscal 2036. Money is billions of nominal dollars. An option's `savings` list has 10 places, 2027 to 2036, so `savings[t - 1]` belongs to year `t`. Positive savings shrink the deficit.

## Files

| File | Use |
|---|---|
| `data/baseline.json` | CBO's yearly budget, Treasury's fiscal 2026 result, the tariff change, the outlook to 2056 |
| `data/params.json` | `marginal_rate[t]`, the interest rate on added or avoided debt |
| `data/options.json` | 103 alternatives with `id`, `side`, `savings` and tags |
| `data/rules.json` | `exclusive` sets and `pairs`: `[a, b, low, central, high]` |

## 1. Check the plan

Refuse unknown ids, repeated ids, and any plan holding two or more ids from one `exclusive` set.

## 2. Follow borrowing through time

Used three times below. Given a yearly change in borrowing `x[t]`, opening debt `D[0]` and a rate `m[t]`:

    interest[t] = m[t] * (D[t-1] + x[t] / 2)
    D[t]        = D[t-1] + x[t] + interest[t]

## 3. Baseline

`cbo` is CBO's February 2026 baseline as printed, with `deficit = primary_deficit + net_interest`.

`updated` (the default) starts from it:

1. Year 0 is Treasury's actual deficit, net interest and debt.
2. `tariff[t] = 700 * customs_duties[t] / sum(customs_duties[1..10])` is added to the primary deficit.
3. Run step 2 with `x = tariff`, `D[0] = actual debt - CBO's 2026 debt` and `m = marginal_rate`. Add the interest and debt to CBO's.

`updated_high_rates` also adds `direct[t] = existing_debt[t] * (debt[t-1] + debt[t]) / 2` (rates from `params.higher_rates`, debt from CBO) to interest and to `x`, and uses `m[t] = marginal_rate[t] + new_debt[t]`.

GDP is CBO's February path in all three.

## 4. Score

    gross[t] = sum of the chosen options' savings
    loss[t]  = sum over chosen pairs of central * max(0, min(savings_a, savings_b))
    net[t]   = gross[t] - loss[t]

Run step 2 with `x = -net`, `D[0] = 0` and the baseline's `m`. Then:

    primary = baseline primary - net
    interest = baseline interest + interest change
    deficit = primary + interest
    debt    = baseline debt + debt change

`tax_share` is the 10-year gross savings of options with `side = "tax"`, divided by all gross savings.

## 5. Targets, all judged in 2036

| Key | Met when |
|---|---|
| `balance` | deficit <= 0 |
| `primary_balance` | primary <= 0 |
| `stable_debt` | debt / GDP <= the baseline's 2026 debt / GDP |
| `deficit_3pct` | deficit <= 3% of GDP |

`gap` is the 2036 dollars still missing. A negative gap is room to spare. For `stable_debt` it is debt dollars, for the rest it is deficit dollars.

## 6. After 2036 (simpler, and ours)

CBO's options stop in 2036. `long_term()` extends CBO's own 2056 outlook with these rules:

- Savings stay the same share of GDP as in 2036. Exceptions: alcohol and tobacco taxes not indexed to inflation (57a, 58a) stay flat in dollars. Bringing new state and local workers into Social Security (50) fades to zero, because CBO says later benefits offset it. Social Security options with a CBO figure for 2056 move in a straight line to that figure.
- The overlap loss keeps its 2036 proportion.
- The tariff loss keeps its 2036 share of GDP.
- The rate on added or avoided debt climbs from 3.82% to 4.2%.

Treat these years as a direction, not a forecast.
