import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import {
  LAST,
  addOption,
  countProblems,
  createModel,
  inOrder,
  makeBaseline,
  readPlan,
  samePlan,
  scorePlan,
  writePlan,
} from "../shared/balance-model.mjs";
import {
  TRIES,
  balanceCards,
  cardKey,
  presetDescription,
  presetTitle,
} from "../shared/balance-words.mjs";

const read = (path) =>
  fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");
const json = (path) => JSON.parse(read(path));
const data = json("public/data/balance.json");
const presets = json("shared/balance-presets.json");
const golden = json("model/tests/golden.json");
const model = createModel(data);
const preset = (slug) => presets.find((p) => p.slug === slug);
const agreed = preset("agreed");
const claude = preset("claude");
const five = [1, 2, 3, 4, 5].map((n) => preset("run-" + n));
const near = (actual, expected, tolerance, label) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: ${actual} is not ${expected}`,
  );
const nearAll = (actual, expected, tolerance, label) =>
  expected.forEach((v, t) => near(actual[t], v, tolerance, `${label} ${t}`));

test("The browser scorer matches every golden case, on every baseline and overlap", () => {
  const source = json("model/data/baseline.json");
  const params = json("model/data/params.json");
  for (const c of golden.valid) {
    const m = createModel({
      ...data,
      baseline: makeBaseline(source, params, c.baseline),
    });
    const s = scorePlan(m, c.ids, c.overlap_case);
    const e = c.expect;
    for (const [mine, theirs] of [
      ["gross", "gross_savings"],
      ["loss", "overlap_loss"],
      ["net", "net_savings"],
      ["interestSaved", "interest_savings"],
      ["deficit", "deficit"],
      ["debt", "debt"],
      ["debtPct", "debt_pct_gdp"],
    ])
      nearAll(s[mine], e[theirs], golden.tolerance, `${c.name}, ${theirs}`);
    if (e.tax_share === null) assert.equal(s.taxShare, null);
    else near(s.taxShare, e.tax_share, golden.tolerance, c.name);
    assert.deepEqual(s.targets, e.targets_met, c.name);
    assert.equal(countProblems(m, c.ids), 0, c.name);
  }
  assert.equal(golden.valid.length, 14);
  for (const c of golden.invalid)
    assert.equal(countProblems(model, c.ids), c.violations, c.name);
});

test("The browser scorer matches Python for every ready-made plan at every overlap", () => {
  const cases = json("model/tests/page_golden.json");
  assert.equal(cases.length, presets.length * 3);
  for (const c of cases) {
    const s = scorePlan(model, preset(c.slug).ids, c.overlap);
    const label = `${c.slug}, ${c.overlap}`;
    nearAll(s.deficit, c.deficit, 0.001, label);
    nearAll(s.debt, c.debt, 0.001, label);
    nearAll(s.debtPct, c.debt_pct_gdp, 0.001, label);
    nearAll(s.interestSaved, c.interest_savings, 0.001, label);
    nearAll(s.loss, c.overlap_loss, 0.001, label);
    if (c.tax_share !== null) near(s.taxShare, c.tax_share, 1e-6, label);
  }
});

test("Preset results shown in titles and images match the scorer", () => {
  for (const p of presets) {
    assert.equal(countProblems(model, p.ids), 0, p.slug);
    const s = scorePlan(model, p.ids);
    near(s.deficit[LAST], p.deficit, 0.06, p.slug);
    near(s.debtPct[LAST], p.debtPct, 0.06, p.slug);
    near(scorePlan(model, p.ids, "low").deficit[LAST], p.low, 0.06, p.slug);
    near(scorePlan(model, p.ids, "high").deficit[LAST], p.high, 0.06, p.slug);
    assert.ok(p.chance > 0 && p.chance < 1);
  }
});

test("The page's data was built from the model files in this commit", () => {
  for (const [name, hash] of Object.entries(data.inputs))
    assert.equal(
      createHash("sha256")
        .update(read("model/" + name))
        .digest("hex"),
      hash,
      `${name} changed. Run python make_page.py in model/`,
    );
});

test("The first test's plans are what its five runs chose", () => {
  const files = [1, 2, 3, 4, 5].map((n) =>
    json(`model/results/runs/run-${n}.json`),
  );
  five.forEach((p, i) =>
    assert.ok(samePlan(p.ids, inOrder(model, files[i].balanced.ids)), p.slug),
  );
  const between = (values, low, high) => {
    assert.equal(Math.min(...values), low);
    assert.equal(Math.max(...values), high);
  };
  assert.ok(five.every((p) => p.deficit <= 0));
  between(
    five.map((p) => p.ids.length),
    29,
    34,
  );
  between(
    five.map((p) => Math.round(p.taxShare * 100)),
    79,
    86,
  );
  const votes = (id) => five.filter((p) => p.ids.includes(id)).length;
  assert.equal(data.options.filter((o) => votes(o.id) === 5).length, 18);
  assert.equal(votes("60a"), 5);
  assert.equal(votes("61a"), 5);
  // The shared plan is every option at least three runs picked, and no run's own plan.
  assert.ok(
    samePlan(
      claude.ids,
      data.options.filter((o) => votes(o.id) >= 3).map((o) => o.id),
    ),
  );
  assert.equal(claude.ids.length, 32);
  assert.ok(five.every((p) => !samePlan(p.ids, claude.ids)));
  near(claude.deficit, -96, 1, "shared plan");
  near(claude.debtPct, 75.9, 0.05, "shared plan debt");
});

test("Every model had the same number of tries, and the page shows what they did", () => {
  const shown = json("public/data/balance-models.json").models;
  const keys = ["opus", "astra", "grok", "neon"];
  assert.deepEqual(
    shown.map((m) => m.key),
    keys,
  );
  assert.equal(TRIES.all, TRIES.each * keys.length);
  const files = keys.map((k) => json(`model/results/models/${k}.json`));
  // Option 7's four parts can be combined, so each counts as its own choice.
  const choice = (o) => (o.option === 7 ? o.id : String(o.option));
  const backed = files.map((file, at) => {
    assert.equal(file.runs.length, TRIES.each, file.name);
    assert.equal(data.story.models[at].runs, TRIES.each);
    file.runs.forEach((run, i) => {
      for (const [mine, theirs] of [
        ["balanced", "balanced"],
        ["free", "free_choice"],
      ]) {
        const { ids, deficit, tax } = shown[at].runs[i][mine];
        const label = `${file.name}, try ${run.run}, ${mine}`;
        assert.ok(samePlan(ids, inOrder(model, run[theirs].ids)), label);
        assert.equal(countProblems(model, ids), 0, label);
        const score = scorePlan(model, ids);
        near(score.deficit[LAST], deficit, 0.06, label);
        near(score.taxShare, tax, 0.0001, label);
        if (mine === "balanced") assert.ok(deficit <= 0, label);
      }
    });
    const votes = new Map();
    for (const o of data.options) {
      const count = file.runs.filter((r) => r.balanced.ids.includes(o.id));
      assert.equal(o.votes[at], count.length, `${file.name}, ${o.id}`);
      votes.set(choice(o), (votes.get(choice(o)) ?? 0) + count.length);
    }
    return new Set(
      [...votes].filter(([, n]) => n > TRIES.each / 2).map(([key]) => key),
    );
  });
  // The shared plan is exactly the choices every model backed.
  const inPlan = agreed.ids.map((id) => choice(model.byId.get(id)));
  const shared = [...backed[0]].filter((k) => backed.every((b) => b.has(k)));
  assert.deepEqual(inPlan.sort(), shared.sort());
});

test("The table of rules matches what the scorer says", () => {
  const rows = Object.fromEntries(
    data.story.feasibility.map((f) => [f.key, f]),
  );
  near(rows.spending_only.deficit, 1768, 1, "spending only");
  near(rows.no_broad_tax.deficit, 475, 1, "no broad tax");
  assert.ok(rows.no_benefit_cuts.reachesZero);
  for (const row of Object.values(rows)) {
    assert.equal(countProblems(model, row.ids), 0, row.key);
    const deficit = scorePlan(model, row.ids).deficit[LAST];
    near(deficit, row.deficit, 0.06, row.key);
    assert.equal(deficit <= 0, row.reachesZero, row.key);
    // "Each no holds even with the smallest overlaps we tested."
    if (!row.reachesZero) assert.ok(row.bestLowOverlap > 0, row.key);
  }
  // Plans near zero succeed in about half of the simulated futures.
  for (const p of [claude, ...five, preset("fewest")])
    assert.ok(p.chance > 0.5 && p.chance < 0.6, p.slug);
});

test("Who pays covers every choice in the shared plan, and both objections get equal space", () => {
  assert.ok(
    samePlan(
      inOrder(
        model,
        data.story.who.flatMap((w) => w.ids),
      ),
      agreed.ids,
    ),
  );
  const { left, right } = data.story.objections;
  const count = (s) => s.split(/\s+/).length;
  assert.ok(Math.abs(count(left) - count(right)) <= 5);
});

test("Turning an option on resolves clashes, and says why", () => {
  assert.deepEqual(addOption(model, ["37a"], "37b"), {
    ids: ["37b"],
    removed: [{ id: "37a", reason: null }],
  });
  const military = addOption(model, ["19", "23"], "30");
  assert.ok(samePlan(military.ids, ["19", "30"]));
  assert.equal(military.removed[0].id, "23");
  assert.match(military.removed[0].reason, /military cut/);
  // Option 7's four parts can be combined.
  assert.deepEqual(addOption(model, ["7a"], "7b").removed, []);
  // From any plan, adding any option always leaves a valid plan that contains it.
  for (const p of presets)
    for (const o of data.options) {
      const next = addOption(model, p.ids, o.id);
      assert.equal(countProblems(model, next.ids), 0, `${p.slug} + ${o.id}`);
      assert.ok(next.ids.includes(o.id));
    }
});

test("Plan links round-trip, and drop what doesn't belong", () => {
  for (const p of presets)
    assert.deepEqual(readPlan(model, writePlan(p.ids)), {
      ids: p.ids,
      dropped: 0,
    });
  const odd = readPlan(model, "19.99z.<script>.37a.37b.19");
  assert.equal(countProblems(model, odd.ids), 0);
  assert.ok(odd.ids.includes("19") && odd.dropped >= 3);
  assert.deepEqual(readPlan(model, "").ids, []);
  assert.deepEqual(readPlan(model, null).ids, []);
});

test("Share images exist at 1200 by 630 and show today's numbers", () => {
  const manifest = json("public/share/balance/manifest.json");
  const cards = balanceCards(presets);
  assert.deepEqual(Object.keys(manifest).sort(), Object.keys(cards).sort());
  for (const [name, words] of Object.entries(cards)) {
    assert.equal(
      manifest[name],
      cardKey(words),
      `${name} is stale. Run npm run balance:images`,
    );
    const png = fs.readFileSync(
      new URL(`../public/share/balance/${name}.png`, import.meta.url),
    );
    assert.equal(png.readUInt32BE(16), 1200, name);
    assert.equal(png.readUInt32BE(20), 630, name);
  }
});

test("Our wording stays even-handed", () => {
  const start = preset("no-changes").deficit;
  const words = [
    read("model/page_text.json"),
    read("src/pages/Balance.tsx"),
    read("src/components/balance/Story.tsx"),
    read("src/components/balance/Models.tsx"),
    read("shared/balance-words.mjs"),
    ...presets.flatMap((p) => [presetTitle(p), presetDescription(p, start)]),
  ].join("\n");
  for (const banned of [
    /\bimpossible\b/i,
    /\bDemocrat/i,
    /\bRepublican/i,
    /\bliberal/i,
    /\bconservative/i,
    /\bhandouts?\b/i,
    /\bloopholes?\b/i,
    /\bfair share\b/i,
    /\bwasteful\b/i,
    /\bslash/i,
  ])
    assert.doesNotMatch(words, banned);
});
