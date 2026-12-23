/**
 * Re-checks every contract on /lifetime against its live USAspending award record.
 *   node scripts/check-lifetime-contracts.mjs            fails on any mismatch
 *   node scripts/check-lifetime-contracts.mjs --refresh  rewrites the recorded facts
 * After a refresh, reread the wording and rerun `npm run lifetime:images`.
 */
import fs from "node:fs";
const file = new URL("../public/data/lifetime-contracts.json", import.meta.url);
const refresh = process.argv.includes("--refresh");
const snapshot = JSON.parse(fs.readFileSync(file, "utf8"));
const api = "https://api.usaspending.gov/api/v2/awards/";
const problems = [];
let passed = 0;

async function award(id) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(api + encodeURIComponent(id) + "/", {
        signal: AbortSignal.timeout(40000),
      });
      if (!r.ok) throw Error("HTTP " + r.status);
      return await r.json();
    } catch (e) {
      if (attempt === 4) throw e;
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
}

const queue = [...snapshot.data];
async function worker() {
  while (queue.length) {
    const entry = queue.shift();
    let live;
    try {
      live = await award(entry.generatedId);
    } catch (e) {
      problems.push(
        `${entry.slug}: could not read the live record (${e.message})`,
      );
      continue;
    }
    const facts = {
      amount: live.total_obligation,
      date: live.date_signed,
      awardId: live.piid,
      generatedId: live.generated_unique_award_id,
      recipient: live.recipient?.recipient_name,
      agency: live.awarding_agency?.subtier_agency?.name,
      department: live.awarding_agency?.toptier_agency?.name,
      description: live.description,
      url:
        "https://www.usaspending.gov/award/" + live.generated_unique_award_id,
    };
    const wrong = Object.keys(facts).filter((k) => facts[k] !== entry[k]);
    if (live.category !== "contract") wrong.push("category");
    for (const k of wrong)
      problems.push(
        `${entry.slug}: ${k} is ${JSON.stringify(entry[k])} here, ${JSON.stringify(facts[k] ?? live[k])} live`,
      );
    if (!wrong.length) passed++;
    if (refresh)
      Object.assign(entry, facts, { retrievedAt: new Date().toISOString() });
  }
}
await Promise.all([worker(), worker(), worker()]);

if (refresh) {
  snapshot.data.sort((a, b) => a.amount - b.amount);
  snapshot.retrievedAt = snapshot.data.map((c) => c.retrievedAt).sort()[0];
  fs.writeFileSync(file, JSON.stringify(snapshot, null, 2) + "\n");
}
for (const p of problems) console.error(p);
console.log(
  `${passed} of ${snapshot.data.length} contracts match their live USAspending records.`,
);
if (problems.length && !refresh) process.exitCode = 1;
