/**
 * Draws the 1200x630 share image for every ready-made plan on /balance with the site's fonts.
 * Needs Playwright's Chromium. The images are checked in, so deploys don't need a browser.
 */
import fs from "node:fs";
import { chromium } from "@playwright/test";
import {
  balanceCards,
  balanceWord,
  cardKey,
  money,
} from "../shared/balance-words.mjs";
const root = new URL("../", import.meta.url);
const out = new URL("public/share/balance/", root);
const presets = JSON.parse(
  fs.readFileSync(new URL("shared/balance-presets.json", root), "utf8"),
);
const font = (n) =>
  `url(data:font/ttf;base64,${fs.readFileSync(new URL(`public/fonts/font-${n}.ttf`, root)).toString("base64")})`;
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:DM;font-weight:500;src:${font(1)}}
@font-face{font-family:DM;font-weight:600;src:${font(2)}}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#101014;color:#fff;font-family:DM;font-weight:500;padding:44px 60px 40px;display:flex;flex-direction:column}
#head{font-size:62px;line-height:1;letter-spacing:-.05em;text-wrap:balance}
#rows{flex:1;display:flex;flex-direction:column;justify-content:center;gap:26px}
.label{font-size:27px;letter-spacing:-.02em;color:#d4d4dc}
.amount{font-size:104px;line-height:.98;letter-spacing:-.06em}
#rows.one .amount{font-size:168px}
body.long #head{font-size:54px}body.long #rows{gap:14px}body.long .amount{font-size:90px}
.amount small{font-size:.42em;letter-spacing:-.04em}
.bar{height:12px;margin-top:10px;background:#fff}
.deficit .amount{color:#ff4a62}.deficit .bar{background:#ff4a62}
#foot{display:flex;justify-content:space-between;align-items:baseline;gap:40px;border-top:2px solid #55555f;padding-top:20px;font-size:29px;letter-spacing:-.02em;color:#d4d4dc}
#site{font-size:34px;letter-spacing:-.03em;white-space:nowrap;font-weight:600;color:#fff}#site b{color:#ff4a62;font-weight:600}
</style><div id="head"></div><div id="rows"></div>
<div id="foot"><div id="detail"></div><div id="site">spending<b>.wtf</b>/balance</div></div>`;

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
const manifest = {};
for (const [name, words] of Object.entries(balanceCards(presets))) {
  const row = (label, billions) => ({
    label,
    amount: money(billions),
    word: balanceWord(billions),
    width: Math.max(0.6, (100 * Math.abs(billions)) / words.start) + "%",
  });
  const rows = [row("2036, if nothing changes", words.start)];
  if (words.end !== null) rows.push(row(words.endLabel, words.end));
  await page.evaluate(
    async ({ words, rows }) => {
      await document.fonts.ready;
      document.getElementById("head").textContent = words.head;
      document.body.className =
        words.head.length > 45 && rows.length > 1 ? "long" : "";
      document.getElementById("detail").textContent = words.foot;
      const box = document.getElementById("rows");
      box.className = rows.length === 1 ? "one" : "";
      box.replaceChildren(
        ...rows.map((r) => {
          const el = document.createElement("div");
          el.className = r.word;
          el.innerHTML = `<div class="label"></div><div class="amount"><span></span> <small></small></div><div class="bar"></div>`;
          el.querySelector(".label").textContent = r.label;
          el.querySelector(".amount span").textContent = r.amount;
          el.querySelector("small").textContent = r.word;
          el.querySelector(".bar").style.width = r.width;
          return el;
        }),
      );
      if (document.documentElement.scrollHeight > 630)
        throw Error("Too much text for the image: " + words.head);
    },
    { words, rows },
  );
  await page.screenshot({ path: new URL(name + ".png", out).pathname });
  manifest[name] = cardKey(words);
}
await browser.close();
fs.writeFileSync(
  new URL("manifest.json", out),
  JSON.stringify(manifest, null, 2) + "\n",
);
console.log(`Drew ${Object.keys(manifest).length} share images.`);
