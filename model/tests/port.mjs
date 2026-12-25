// The central-case scorer in plain JavaScript, following SPEC.md. It shares only the data files with model.py.
// It must match golden.json, which shows the model can be moved to the browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const base = read("../data/baseline.json");
const params = read("../data/params.json");
const rules = read("../data/rules.json");
const options = new Map(read("../data/options.json").options.map((o) => [o.id, o]));
const golden = read("./golden.json");

function debtEffect(borrowing, opening, rate) {
  const interest = [0];
  const debt = [opening];
  for (let t = 1; t <= 10; t++) {
    interest[t] = rate[t] * (debt[t - 1] + 0.5 * borrowing[t]);
    debt[t] = debt[t - 1] + borrowing[t] + interest[t];
  }
  return { interest, debt };
}

function makeBaseline(name) {
  const c = base.cbo;
  const rate = [...params.marginal_rate];
  if (name === "cbo") {
    return { gdp: c.gdp, rate, debt: c.debt, deficit: c.primary_deficit.map((p, t) => p + c.net_interest[t]), primary: c.primary_deficit };
  }
  const stressed = name === "updated_high_rates";
  const duties = c.customs_duties.slice(1).reduce((a, b) => a + b, 0);
  const tariff = c.customs_duties.map((d, t) => (t ? (base.tariff_change.primary_10yr * d) / duties : 0));
  const direct = c.debt.map((d, t) => (stressed && t ? (params.higher_rates.existing_debt[t] * (d + c.debt[t - 1])) / 2 : 0));
  if (stressed) params.higher_rates.new_debt.forEach((x, t) => (rate[t] += x));
  const now = base.fy2026_actual;
  const e = debtEffect(tariff.map((x, t) => x + direct[t]), now.debt - c.debt[0], rate);
  const primary = c.primary_deficit.map((p, t) => (t ? p + tariff[t] : now.deficit - now.net_interest));
  const interest = c.net_interest.map((i, t) => (t ? i + direct[t] + e.interest[t] : now.net_interest));
  return { gdp: c.gdp, rate, primary, deficit: primary.map((p, t) => p + interest[t]), debt: c.debt.map((d, t) => d + e.debt[t]) };
}

function countViolations(ids) {
  const set = new Set(ids);
  let n = [...set].filter((i) => !options.has(i)).length + (set.size < ids.length ? 1 : 0);
  for (const r of rules.exclusive) if (r.ids.filter((i) => set.has(i)).length > 1) n++;
  return n;
}

function scorePlan(ids, baselineName, overlap) {
  const b = makeBaseline(baselineName);
  const gross = Array(11).fill(0);
  const loss = Array(11).fill(0);
  for (const id of ids) options.get(id).savings.forEach((v, t) => (gross[t + 1] += v));
  for (const [x, y, low, central, high] of rules.pairs) {
    if (!ids.includes(x) || !ids.includes(y)) continue;
    const share = { low, central, high }[overlap];
    for (let t = 0; t < 10; t++) loss[t + 1] += share * Math.max(0, Math.min(options.get(x).savings[t], options.get(y).savings[t]));
  }
  const net = gross.map((g, t) => g - loss[t]);
  const e = debtEffect(net.map((n) => -n), 0, b.rate);
  const deficit = b.deficit.map((d, t) => d - net[t] + e.interest[t]);
  const debt = b.debt.map((d, t) => d + e.debt[t]);
  const sum = (list) => list.reduce((a, v) => a + v, 0);
  const tax = sum(ids.filter((i) => options.get(i).side === "tax").map((i) => sum(options.get(i).savings)));
  return {
    gross_savings: gross, overlap_loss: loss, net_savings: net, interest_savings: e.interest.map((i) => -i), deficit, debt,
    debt_pct_gdp: debt.map((d, t) => (100 * d) / b.gdp[t]),
    tax_share: ids.length ? tax / sum(gross) : null,
    targets_met: {
      balance: deficit[10] <= 0, primary_balance: b.primary[10] - net[10] <= 0,
      stable_debt: debt[10] <= (b.debt[0] / b.gdp[0]) * b.gdp[10], deficit_3pct: deficit[10] <= 0.03 * b.gdp[10],
    },
  };
}

for (const c of golden.valid) {
  test(`golden: ${c.name}`, () => {
    assert.equal(countViolations(c.ids), 0);
    const got = scorePlan(c.ids, c.baseline, c.overlap_case);
    for (const [key, want] of Object.entries(c.expect)) {
      if (Array.isArray(want)) want.forEach((v, t) => assert.ok(Math.abs(got[key][t] - v) < golden.tolerance, `${key}[${t}]: ${got[key][t]} vs ${v}`));
      else if (typeof want === "number") assert.ok(Math.abs(got[key] - want) < golden.tolerance);
      else assert.deepEqual(got[key], want);
    }
  });
}
for (const c of golden.invalid) test(`rule broken: ${c.name}`, () => assert.equal(countViolations(c.ids), c.violations));
