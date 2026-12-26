import fs from "node:fs";
import http from "node:http";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import presets from "../shared/balance-presets.json" with { type: "json" };
import app from "../server/app.mjs";
// Use node:http so the production Host header is actually sent (fetch manages Host).
async function fetch(url, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers: options.headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () =>
        resolve(
          new Response(Buffer.concat(chunks), {
            status: res.statusCode,
            headers: res.headers,
          }),
        ),
      );
    });
    req.on("error", reject);
  });
}
const { data: contracts } = JSON.parse(
  fs.readFileSync("public/data/lifetime-contracts.json", "utf8"),
);
let server, base;
before(async () => {
  server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  base = "http://127.0.0.1:" + server.address().port;
});
after(() => new Promise((resolve) => server.close(resolve)));
test("All canonical pages contain server HTML, unique metadata and parseable structured data", async () => {
  const routes = [
    "/",
    "/budget",
    "/awards",
    "/funding",
    "/debt",
    "/states",
    "/sources",
    "/nonprofits",
    "/taxes",
    "/taxes/income",
    "/taxes/geography",
    "/taxes/corporations",
    "/balance",
    "/balance/models",
    ...presets.map((p) => "/balance/" + p.slug),
    "/lifetime",
    ...contracts.map((c) => "/lifetime/" + c.slug),
  ];
  const titles = new Set();
  for (const path of routes) {
    const r = await fetch(base + path, { headers: { host: "spending.wtf" } });
    assert.equal(r.status, 200, path);
    const html = await r.text();
    const body = html.split('<script id="ledger-bootstrap"')[0];
    assert.match(body, /<h1/);
    assert.doesNotMatch(body, /Opening the public ledger/);
    assert.match(
      html,
      new RegExp('rel="canonical" href="https://spending.wtf' + path + '"'),
    );
    assert.match(html, /index,follow,max-image-preview:large/);
    const title = html.match(/<title>(.*?)<\/title>/)[1];
    assert.ok(!titles.has(title));
    titles.add(title);
    const graph = JSON.parse(
      html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1],
    );
    assert.ok(graph["@graph"].some((x) => x["@type"] === "WebPage"));
    assert.match(html, /property="og:image"/);
    if (path === "/taxes/income") {
      assert.match(body, /38\.4/);
      assert.match(body, /675,602/);
    }
    if (path.startsWith("/balance")) {
      if (path === "/balance/models") {
        for (const name of [/Claude Opus/, /GPT-/, /Grok/, /Gemini/])
          assert.match(body, name);
        // Every try links to its plan, once per kind of plan, in the list view.
        assert.equal((body.match(/, try <!-- -->\d+<\/a>/g) || []).length, 200);
      } else assert.match(body, /\$3\.2 trillion/);
      const image = html.match(/property="og:image" content="([^"]+)"/)[1];
      assert.match(image, /\/share\/balance\/[a-z0-9-]+\.png$/);
      const card = await fetch(base + new URL(image).pathname);
      assert.equal(card.headers.get("content-type"), "image/png");
      assert.match(html, /property="og:image:width" content="1200"/);
      const description = html.match(/name="description" content="([^"]+)"/)[1];
      assert.ok(!titles.has(description), path);
      titles.add(description);
    }
    if (path === "/lifetime") {
      assert.match(body, /40 years of work\./);
      assert.match(body, /\$306,800/);
      assert.match(body, /\/share\/lifetime\/default\.png/);
    }
    if (path === "/taxes/corporations") assert.match(body, /Microsoft/);
    if (path === "/awards") assert.match(body, /Starter selection/);
  }
});
test("Each shared contract renders its own words, record link and image", async () => {
  const attribute = (s) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("'", "&#39;")
      .replaceAll('"', "&quot;");
  for (const c of contracts) {
    const html = await (
      await fetch(base + "/lifetime/" + c.slug, {
        headers: { host: "spending.wtf" },
      })
    ).text();
    const body = html.split('<script id="ledger-bootstrap"')[0];
    const line = attribute(`A lifetime of taxes. ${c.headline}.`);
    assert.ok(html.includes(`<title>${line} | spending.wtf</title>`), c.slug);
    assert.ok(html.includes(`property="og:title" content="${line}"`), c.slug);
    const image = `/share/lifetime/${c.slug}.png`;
    for (const tag of ['property="og:image"', 'name="twitter:image"'])
      assert.ok(html.includes(`${tag} content="https://spending.wtf${image}"`));
    assert.ok(body.includes(`href="${c.url}"`), c.slug);
    assert.ok(
      body.includes("$" + Math.floor(c.amount).toLocaleString("en-US")),
    );
    const picture = await fetch(base + image);
    assert.equal(picture.status, 200, image);
    assert.equal(picture.headers.get("content-type"), "image/png");
  }
  assert.equal((await fetch(base + "/lifetime/not-a-contract")).status, 404);
});
test("Legacy redirects preserve filters; unknown pages and server bundle do not become soft 404s", async () => {
  const r = await fetch(base + "/?view=contracts&state=NY", {
    redirect: "manual",
  });
  assert.equal(r.status, 308);
  assert.equal(r.headers.get("location"), "/awards?state=NY");
  assert.equal((await fetch(base + "/invented-page")).status, 404);
  assert.equal((await fetch(base + "/server/entry-server.js")).status, 404);
});
test("Missing pages get the full 404 page, and file probes get a short reply", async () => {
  for (const p of ["/invented-page", "/lifetime/not-a-contract"]) {
    const r = await fetch(base + p, { headers: { host: "spending.wtf" } });
    const html = await r.text();
    assert.equal(r.status, 404);
    assert.match(r.headers.get("x-robots-tag"), /noindex/);
    assert.match(html, /<title>Page not found \| spending\.wtf<\/title>/);
    assert.match(html, /We can’t find this page\./);
    assert.ok(html.includes(p));
    assert.doesNotMatch(html, /rel="canonical"/);
  }
  const probe = await fetch(base + "/wp-login.php");
  assert.equal(probe.status, 404);
  assert.equal(await probe.text(), "Not found");
  const hostile = await fetch(base + "/%3Cscript%3Ealert(1)%3C/script%3E");
  assert.equal(hostile.status, 404);
  assert.doesNotMatch(await hostile.text(), /<script>alert/);
});
test("Private state, staging and filtered URLs are noindex; sitemap omits them", async () => {
  for (const p of ["/notebook", "/awards?state=NY"]) {
    const r = await fetch(base + p, { headers: { host: "spending.wtf" } });
    assert.match(r.headers.get("x-robots-tag"), /noindex/);
  }
  assert.match(
    (await fetch(base + "/taxes")).headers.get("x-robots-tag"),
    /noindex/,
  );
  const xml = await (await fetch(base + "/sitemap.xml")).text();
  assert.equal(
    (xml.match(/<loc>/g) || []).length,
    15 + presets.length + contracts.length,
  );
  assert.doesNotMatch(xml, /notebook|\?view/);
  assert.match(xml, /taxes\/corporations/);
  assert.match(
    await (await fetch(base + "/robots.txt")).text(),
    /Sitemap: https:\/\/spending.wtf\/sitemap.xml/,
  );
});
test("A visitor's own budget plan renders, shares its own link and stays out of search", async () => {
  const path = "/balance?plan=1.60b";
  const r = await fetch(base + path, { headers: { host: "spending.wtf" } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("x-robots-tag"), /noindex/);
  const html = await r.text();
  assert.match(html, /<h1[^>]*>Here’s a plan for the federal budget/);
  assert.match(html, /property="og:image" content="[^"]+balance\/custom\.png"/);
  assert.match(
    html,
    /property="og:url" content="https:\/\/spending\.wtf\/balance\?plan=1\.60b"/,
  );
  assert.match(html, /rel="canonical" href="https:\/\/spending\.wtf\/balance"/);
  assert.equal((await fetch(base + "/balance/run-9")).status, 404);
  const attack = await (
    await fetch(base + '/balance?plan="><script>alert(1)</script>')
  ).text();
  assert.ok(!attack.includes("<script>alert(1)"));
});
test("Bootstrap escapes query text rather than creating script elements", async () => {
  const attack = "</script><script>alert(1)</script>";
  const html = await (
    await fetch(base + "/awards?q=" + encodeURIComponent(attack))
  ).text();
  assert.ok(!html.includes(attack));

  const env = JSON.parse(
    html.match(
      /id="ledger-bootstrap" type="application\/json">(.*?)<\/script>/s,
    )[1],
  );
  assert.equal(
    new URL(env.url, "https://spending.wtf").searchParams.get("q"),
    attack,
  );
});
test("Replacement patterns in a link stay plain text", async () => {
  for (const path of ["/balance?plan=1.7a", "/debt?x=1"])
    for (const pattern of ["$`", "$&", "$$", "$'"]) {
      const response = await fetch(base + path + pattern + "END");
      const html = await response.text();
      const label = path + pattern;
      assert.equal(html.split("</head>").length, 2, label);
      assert.equal(html.match(/<!doctype/gi).length, 1, label);
      const sent = new URL(path + pattern + "END", "https://spending.wtf");
      const env = JSON.parse(
        html.match(
          /id="ledger-bootstrap" type="application\/json">(.*?)<\/script>/s,
        )[1],
      );
      assert.equal(env.url, sent.pathname + sent.search, label);
      if (sent.pathname === "/balance")
        assert.equal(
          html.match(/property="og:url" content="([^"]*)"/)[1],
          sent.href.replaceAll("&", "&amp;"),
          label,
        );
    }
});
