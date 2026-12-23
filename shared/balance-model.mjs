/**
 * The budget scorer behind /balance. It follows model/SPEC.md and runs in the browser, on the
 * server and in tests. Year 0 is fiscal 2026 and year 10 is fiscal 2036. Money is in billions.
 */
export const LAST = 10;
const zeros = () => Array(LAST + 1).fill(0);
const sum = (list) => list.reduce((a, b) => a + b, 0);

/** SPEC step 2: what a change in yearly borrowing does to interest and debt. */
function follow(borrowing, opening, rate) {
  const interest = [0];
  const debt = [opening];
  for (let t = 1; t <= LAST; t++) {
    interest[t] = rate[t] * (debt[t - 1] + borrowing[t] / 2);
    debt[t] = debt[t - 1] + borrowing[t] + interest[t];
  }
  return { interest, debt };
}

/** SPEC step 3. The page ships the finished "updated" baseline, so only tests need this. */
export function makeBaseline(source, params, name = "updated") {
  const { cbo, fy2026_actual: actual, tariff_change: tariffs } = source;
  const rate = [...params.marginal_rate];
  if (name === "cbo")
    return {
      gdp: cbo.gdp,
      primary: cbo.primary_deficit,
      interest: cbo.net_interest,
      debt: cbo.debt,
      rate,
    };
  const duties = sum(cbo.customs_duties.slice(1));
  const direct = zeros();
  if (name === "updated_high_rates")
    for (let t = 0; t <= LAST; t++) {
      const stress = params.higher_rates;
      if (t)
        direct[t] =
          (stress.existing_debt[t] * (cbo.debt[t - 1] + cbo.debt[t])) / 2;
      rate[t] += stress.new_debt[t];
    }
  const tariff = cbo.customs_duties.map((d, t) =>
    t ? (tariffs.primary_10yr * d) / duties : 0,
  );
  const effect = follow(
    tariff.map((x, t) => x + direct[t]),
    actual.debt - cbo.debt[0],
    rate,
  );
  return {
    gdp: cbo.gdp,
    primary: cbo.primary_deficit.map((p, t) =>
      t ? p + tariff[t] : actual.deficit - actual.net_interest,
    ),
    interest: cbo.net_interest.map((i, t) =>
      t ? i + direct[t] + effect.interest[t] : actual.net_interest,
    ),
    debt: cbo.debt.map((d, t) => d + effect.debt[t]),
    rate,
  };
}

/** Adds lookups to the page's data file. */
export function createModel({ baseline, options, exclusive, pairs }) {
  return {
    baseline,
    options,
    exclusive,
    pairs,
    byId: new Map(options.map((o) => [o.id, o])),
  };
}

const OVERLAP = { low: 2, central: 3, high: 4 };

/** SPEC steps 4 and 5. The caller must pass a plan that breaks no rule. */
export function scorePlan(model, ids, overlap = "central") {
  const { baseline: b, byId, pairs } = model;
  const chosen = new Set(ids);
  const gross = zeros();
  const loss = zeros();
  let tax = 0;
  for (const id of chosen) {
    const { savings, side } = byId.get(id);
    savings.forEach((v, t) => (gross[t + 1] += v));
    if (side === "tax") tax += sum(savings);
  }
  for (const pair of pairs) {
    if (!chosen.has(pair[0]) || !chosen.has(pair[1])) continue;
    const first = byId.get(pair[0]).savings;
    const second = byId.get(pair[1]).savings;
    for (let t = 0; t < LAST; t++)
      loss[t + 1] +=
        pair[OVERLAP[overlap]] * Math.max(0, Math.min(first[t], second[t]));
  }
  const net = gross.map((g, t) => g - loss[t]);
  const change = follow(
    net.map((n) => -n),
    0,
    b.rate,
  );
  const primary = b.primary.map((p, t) => p - net[t]);
  const deficit = primary.map((p, t) => p + b.interest[t] + change.interest[t]);
  const debt = b.debt.map((d, t) => d + change.debt[t]);
  const debtPct = debt.map((d, t) => (100 * d) / b.gdp[t]);
  const total = sum(gross);
  return {
    gross,
    loss,
    net,
    interestSaved: change.interest.map((i) => -i),
    primary,
    deficit,
    debt,
    debtPct,
    taxShare: total ? tax / total : null,
    targets: {
      balance: deficit[LAST] <= 0,
      primary_balance: primary[LAST] <= 0,
      stable_debt: debt[LAST] <= (b.debt[0] / b.gdp[0]) * b.gdp[LAST],
      deficit_3pct: deficit[LAST] <= 0.03 * b.gdp[LAST],
    },
  };
}

/** SPEC step 1: how many rules a list of ids breaks. */
export function countProblems(model, ids) {
  const set = new Set(ids);
  return (
    [...set].filter((id) => !model.byId.has(id)).length +
    (set.size < ids.length ? 1 : 0) +
    model.exclusive.filter((r) => r.ids.filter((i) => set.has(i)).length > 1)
      .length
  );
}

/** Puts ids in CBO's order, the only order the page ever uses. */
export const inOrder = (model, ids) => {
  const set = new Set(ids);
  return model.options.filter((o) => set.has(o.id)).map((o) => o.id);
};

/**
 * Turns one option on. Anything that can't go with it is turned off and reported.
 * Swapping between versions of one option is not a conflict, so its reason is null.
 */
export function addOption(model, ids, id) {
  const removed = [];
  for (const rule of model.exclusive) {
    if (!rule.ids.includes(id)) continue;
    for (const other of rule.ids)
      if (
        other !== id &&
        ids.includes(other) &&
        !removed.some((r) => r.id === other)
      )
        removed.push({ id: other, reason: rule.reason });
  }
  const gone = new Set(removed.map((r) => r.id));
  return {
    ids: inOrder(model, [...ids.filter((i) => !gone.has(i)), id]),
    removed,
  };
}

/** A plan in a link is its option ids joined with dots, such as 1.7a.60b. */
export const writePlan = (ids) => ids.join(".");

/** Reads a plan from a link. Bad ids are dropped, and the first of two clashing ids wins. */
export function readPlan(model, text) {
  const asked = [...new Set(String(text ?? "").split("."))].filter(Boolean);
  let ids = [];
  let dropped = 0;
  for (const id of asked) {
    if (!model.byId.has(id) || addOption(model, ids, id).removed.length)
      dropped++;
    else ids = addOption(model, ids, id).ids;
  }
  return { ids, dropped };
}

export const samePlan = (a, b) =>
  a.length === b.length && a.every((id, i) => id === b[i]);
