/**
 * Draws the 1200x630 share image for every contract on /lifetime with the site's fonts.
 * Needs Playwright's Chromium. The images are checked in, so deploys don't need a browser.
 */
import fs from "node:fs";
import { chromium } from "@playwright/test";
import { cardKey, cardWords } from "../shared/lifetime-card.mjs";
const root = new URL("../", import.meta.url);
const out = new URL("public/share/lifetime/", root);
const { data } = JSON.parse(
  fs.readFileSync(new URL("public/data/lifetime-contracts.json", root), "utf8"),
);
const font = (n) =>
  `url(data:font/ttf;base64,${fs.readFileSync(new URL(`public/fonts/font-${n}.ttf`, root)).toString("base64")})`;
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:DM;font-weight:500;src:${font(1)}}
@font-face{font-family:DM;font-weight:600;src:${font(2)}}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#101014;color:#fff;font-family:DM;font-weight:500;padding:48px 60px 46px;display:flex;flex-direction:column}
#words{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;letter-spacing:-.055em;line-height:.98}
#lead{font-size:.62em}
#item{color:#ff4a62;margin-top:.1em;text-wrap:balance}
#foot{display:flex;justify-content:space-between;align-items:flex-end;gap:40px;border-top:2px solid #55555f;padding-top:26px}
#amount{font-size:58px;line-height:1;letter-spacing:-.045em;font-weight:600}
#detail{font-size:29px;line-height:1.2;letter-spacing:-.02em;color:#d4d4dc;margin-top:8px}
#site{font-size:36px;letter-spacing:-.03em;white-space:nowrap;font-weight:600}
#site b{color:#ff4a62;font-weight:600}
</style><div id="words"><div id="lead">A lifetime of taxes.</div><div id="item"></div></div>
<div id="foot"><div><div id="amount"></div><div id="detail"></div></div><div id="site">spending<b>.wtf</b>/lifetime</div></div>`;

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
const manifest = {};
for (const contract of [null, ...data]) {
  const name = contract?.slug ?? "default";
  await page.evaluate(async (words) => {
    await document.fonts.ready;
    const get = (id) => document.getElementById(id);
    get("item").textContent = words.item;
    get("amount").textContent = words.amount;
    get("amount").style.display = words.amount ? "" : "none";
    get("detail").textContent = words.detail;
    const box = get("words");
    let size = 168;
    do box.style.fontSize = --size + "px";
    while (
      size > 60 &&
      (get("lead").offsetHeight + get("item").offsetHeight >
        box.clientHeight - 44 ||
        get("item").scrollWidth > box.clientWidth)
    );
  }, cardWords(contract));
  await page.screenshot({ path: new URL(name + ".png", out).pathname });
  manifest[name] = cardKey(contract);
}
await browser.close();
fs.writeFileSync(
  new URL("manifest.json", out),
  JSON.stringify(manifest, null, 2) + "\n",
);
console.log(`Drew ${Object.keys(manifest).length} share images.`);
