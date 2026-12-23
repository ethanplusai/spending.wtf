import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  describeMatch,
  incomeTax,
  lifetimeTax,
  parseSalary,
  parseYears,
  payrollTax,
  rankContracts,
} from "../shared/lifetime-tax.mjs";
import { cardKey } from "../shared/lifetime-card.mjs";
const read = (path) =>
  JSON.parse(fs.readFileSync(new URL("../" + path, import.meta.url), "utf8"));
const rules = read("shared/federal-tax-2026.json");
const { data: contracts } = read("public/data/lifetime-contracts.json");

test("income tax matches the IRS 2026 brackets, worked by hand at each edge", () => {
  // Wages are the standard deduction ($16,100 single, $32,200 joint) plus taxable income.
  const single = [
    [0, 0],
    [16100, 0],
    [16101, 0.1],
    [28500, 1240], // 12,400 at 10%
    [28600, 1252], // + 100 at 12%
    [66500, 5800], // 1,240 + 38,000 at 12%
    [66600, 5822], // + 100 at 22%
    [75000, 7670], // 5,800 + 8,500 at 22%
    [121800, 17966], // 5,800 + 55,300 at 22%
    [217875, 41024], // 17,966 + 96,075 at 24%
    [272325, 58448], // 41,024 + 54,450 at 32%
    [656700, 192979.25], // 58,448 + 384,375 at 35%
    [2000000, 690000.25], // 192,979.25 + 1,343,300 at 37%
  ];
  for (const [wages, tax] of single)
    assert.equal(incomeTax(rules, "single", wages), tax, `single ${wages}`);
  const married = [
    [30000, 0],
    [32200, 0],
    [57000, 2480], // 24,800 at 10%
    [133000, 11600], // 2,480 + 76,000 at 12%
    [243600, 35932], // 11,600 + 110,600 at 22%
    [435750, 82048], // 35,932 + 192,150 at 24%
    [544650, 116896], // 82,048 + 108,900 at 32%
    [800900, 206583.5], // 116,896 + 256,250 at 35%
    [801000, 206620.5], // + 100 at 37%
  ];
  for (const [wages, tax] of married)
    assert.equal(incomeTax(rules, "married", wages), tax, `married ${wages}`);
});

test("payroll tax applies the Social Security cap and the extra Medicare tax", () => {
  assert.equal(payrollTax(rules, "single", 75000), 5737.5);
  assert.equal(payrollTax(rules, "single", 184500), 14114.25);
  assert.equal(payrollTax(rules, "single", 184600), 14115.7);
  assert.equal(payrollTax(rules, "single", 200000), 14339);
  assert.equal(payrollTax(rules, "single", 201000), 14362.5);
  assert.equal(payrollTax(rules, "married", 250000), 15064);
  assert.equal(payrollTax(rules, "married", 251000), 15087.5);
});

test("a lifetime is the yearly tax times the years, with payroll tax kept apart", () => {
  assert.deepEqual(
    lifetimeTax(rules, { salary: 75000, status: "single", years: 40 }),
    {
      yearly: 7670,
      total: 306800,
      yearlyPayroll: 5737.5,
      totalPayroll: 229500,
    },
  );
});

test("salary and years accept what people type and reject the rest", () => {
  for (const [text, value] of [
    ["75000", 75000],
    ["$75,000", 75000],
    [" 75k ", 75000],
    ["1.2M", 1200000],
    ["0", 0],
    ["1000000000", 1e9],
  ])
    assert.deepEqual(parseSalary(text), { value, problem: null }, text);
  for (const [text, problem] of [
    ["", "empty"],
    ["   ", "empty"],
    ["lots", "unreadable"],
    ["1e9", "unreadable"],
    ["7.5.0", "unreadable"],
    ["-5", "negative"],
    ["1000000001", "too-large"],
    ["9".repeat(400), "too-large"],
  ])
    assert.deepEqual(parseSalary(text), { value: null, problem }, text);
  assert.equal(parseYears("40"), 40);
  for (const text of ["", "0", "61", "4.5", "-1", "forty"])
    assert.equal(parseYears(text), null, text);
});

test("the best match is close and at or under the total, wherever the list allows", () => {
  assert.deepEqual(rankContracts(contracts, 0), []);
  for (let total = 15000; total <= 50000000; total *= 1.03) {
    const [best, ...rest] = rankContracts(contracts, total);
    const share = best.amount / total;
    assert.ok(share <= 1.34 && share >= 0.6, `${total}: ${best.slug} ${share}`);
    if (total >= 50000 && total <= 2000000)
      assert.ok(share <= 1 && share >= 0.85, `${total}: ${best.slug} ${share}`);
    assert.equal(rest.length, 11);
    assert.ok(!rest.includes(best));
  }
  assert.equal(
    rankContracts(contracts, 306800)[0].slug,
    "national-christmas-tree-lighting",
  );
});

test("the sentence stays true below, near and far above a contract", () => {
  const c = { headline: "One order of lobster tails", amount: 1000 };
  const say = (total, years = 40) => {
    const m = describeMatch(c, total, years);
    return `${m.lead} ${m.item}`;
  };
  assert.equal(say(1000), "40 years of work. One order of lobster tails.");
  assert.equal(say(1999, 1), "1 year of work. One order of lobster tails.");
  assert.equal(
    say(999.99),
    "40 years of work. 99% of one order of lobster tails.",
  );
  assert.equal(
    say(500),
    "40 years of work. 50% of one order of lobster tails.",
  );
  assert.equal(
    say(77),
    "You and 12 coworkers. 40 years of work. One order of lobster tails.",
  );
  assert.equal(
    say(2000),
    "40 years of work. One order of lobster tails, twice over.",
  );
  assert.equal(
    say(7900),
    "40 years of work. One order of lobster tails, 7 times over.",
  );
  for (const total of [0.01, 3, 77, 499]) {
    const { count } = describeMatch(c, total, 40);
    assert.ok(count * total >= c.amount && (count - 1) * total < c.amount);
  }
});

test("every contract is complete, distinct, sorted and linked to its own record", () => {
  assert.ok(contracts.length >= 100);
  for (const key of ["slug", "headline", "generatedId"])
    assert.equal(
      new Set(contracts.map((c) => c[key])).size,
      contracts.length,
      key,
    );
  contracts.forEach((c, i) => {
    for (const [key, value] of Object.entries(c))
      assert.ok(value, `${c.slug} ${key}`);
    assert.match(c.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.match(c.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(c.url, "https://www.usaspending.gov/award/" + c.generatedId);
    assert.ok(c.amount >= 10000 && c.amount <= 51000000, c.slug);
    if (i) assert.ok(c.amount >= contracts[i - 1].amount, c.slug);
    assert.doesNotMatch(c.headline + c.plain, /waste|fraud|silly|ridiculous/i);
    assert.doesNotMatch(c.recipient, /MISCELLANEOUS FOREIGN|REDACTED/);
  });
});

test("every contract has a current 1200x630 share image", () => {
  const manifest = read("public/share/lifetime/manifest.json");
  const expected = Object.fromEntries(
    [null, ...contracts].map((c) => [c?.slug ?? "default", cardKey(c)]),
  );
  assert.deepEqual(manifest, expected, "Run npm run lifetime:images");
  for (const name of Object.keys(expected)) {
    const png = fs.readFileSync(
      new URL(`../public/share/lifetime/${name}.png`, import.meta.url),
    );
    assert.equal(png.toString("latin1", 1, 4), "PNG");
    assert.equal(png.readUInt32BE(16), 1200, name);
    assert.equal(png.readUInt32BE(20), 630, name);
  }
});
