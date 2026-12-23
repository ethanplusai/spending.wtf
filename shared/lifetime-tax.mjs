/** Pure arithmetic for /lifetime. Runs in the browser, on the server and in tests. */
export const MAX_SALARY = 1_000_000_000;
export const MAX_YEARS = 60;
export const DEFAULTS = { salary: 75000, status: "single", years: 40 };

/** Below this share of a contract we count people instead of showing a percentage. */
const SHARE_FLOOR = 0.5;
/** A contract at or under the total wins if it uses at least this much of it. */
const GOOD_FIT = 0.75;

/** Reads "75000", "$75,000", "75k" or "1.2m". Never throws. */
export function parseSalary(text) {
  const clean = String(text ?? "")
    .replace(/[$,\s]/g, "")
    .toLowerCase();
  if (!clean) return { value: null, problem: "empty" };
  const match = /^(-?)(\d+(?:\.\d*)?|\.\d+)([km]?)$/.exec(clean);
  if (!match) return { value: null, problem: "unreadable" };
  if (match[1]) return { value: null, problem: "negative" };
  const value = Number(match[2]) * ({ k: 1000, m: 1_000_000 }[match[3]] ?? 1);
  if (!Number.isFinite(value) || value > MAX_SALARY)
    return { value: null, problem: "too-large" };
  return { value, problem: null };
}

export function parseYears(text) {
  const clean = String(text ?? "").trim();
  if (!/^\d{1,3}$/.test(clean)) return null;
  const years = Number(clean);
  return years >= 1 && years <= MAX_YEARS ? years : null;
}

const cents = (n) => Math.round(n * 100) / 100;

/** One year of federal income tax on wages, after the standard deduction. */
export function incomeTax(rules, status, wages) {
  const { standardDeduction, brackets } = rules.incomeTax[status];
  const taxable = Math.max(0, wages - standardDeduction);
  return cents(
    brackets.reduce((tax, { over, rate }, i) => {
      const top = brackets[i + 1]?.over ?? Infinity;
      return tax + Math.max(0, Math.min(taxable, top) - over) * rate;
    }, 0),
  );
}

/** The employee's share for one year, with all wages earned by one worker. */
export function payrollTax(rules, status, wages) {
  const p = rules.payrollTax;
  return cents(
    Math.min(wages, p.socialSecurityWageBase) * p.socialSecurityRate +
      wages * p.medicareRate +
      Math.max(0, wages - p.additionalMedicareOver[status]) *
        p.additionalMedicareRate,
  );
}

export function lifetimeTax(rules, { salary, status, years }) {
  const yearly = incomeTax(rules, status, salary);
  const yearlyPayroll = payrollTax(rules, status, salary);
  return {
    yearly,
    total: cents(yearly * years),
    yearlyPayroll,
    totalPayroll: cents(yearlyPayroll * years),
  };
}

const distance = (contract, total) =>
  Math.abs(Math.log(contract.amount / total));

/** Best match first, then its neighbours by closeness. Empty when no tax is due. */
export function rankContracts(contracts, total, limit = 12) {
  if (!(total > 0) || !contracts.length) return [];
  const sorted = [...contracts].sort(
    (a, b) => distance(a, total) - distance(b, total),
  );
  const under = sorted.find(
    (c) => c.amount <= total && c.amount >= total * GOOD_FIT,
  );
  const best = under ?? sorted[0];
  return [best, ...sorted.filter((c) => c !== best)].slice(0, limit);
}

/**
 * How a total compares with a contract, in words that stay true:
 * covers it, covers it several times, covers part of it, or needs coworkers.
 */
export function describeMatch(contract, total, years) {
  const share = total / contract.amount;
  const work = `${years} ${years === 1 ? "year" : "years"} of work.`;
  if (share >= 2) {
    const times = Math.floor(share);
    return {
      kind: "times",
      count: times,
      share,
      lead: work,
      item: `${contract.headline}, ${times === 2 ? "twice" : times.toLocaleString("en-US") + " times"} over.`,
    };
  }
  if (share >= 1)
    return {
      kind: "covers",
      count: 1,
      share,
      lead: work,
      item: contract.headline + ".",
    };
  if (share >= SHARE_FLOOR) {
    const percent = Math.min(99, Math.floor(share * 100));
    return {
      kind: "part",
      count: 1,
      share,
      lead: work,
      item: `${percent}% of ${lowerFirst(contract.headline)}.`,
    };
  }
  const people = Math.ceil(contract.amount / total);
  return {
    kind: "people",
    count: people,
    share,
    lead: `You and ${(people - 1).toLocaleString("en-US")} coworkers. ${work}`,
    item: contract.headline + ".",
  };
}

const lowerFirst = (s) => s[0].toLowerCase() + s.slice(1);
