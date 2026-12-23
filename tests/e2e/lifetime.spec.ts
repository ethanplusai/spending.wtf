import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
const { data: contracts } = JSON.parse(
  fs.readFileSync("public/data/lifetime-contracts.json", "utf8"),
);
const result = (page: Page) => page.getByRole("heading", { level: 1 });
const salary = (page: Page) => page.getByLabel("I make");

test("A salary turns into a contract as it is typed", async ({ page }) => {
  await page.goto("/lifetime");
  await expect(result(page)).toHaveText(
    "40 years of work. One National Christmas Tree Lighting setup.",
  );
  await expect(page.locator(".life-amounts")).toContainText("$306,800");
  await salary(page).fill("30k");
  await expect(page.locator(".life-amounts")).toContainText("$56,800");
  await page.getByLabel("filing").selectOption("married");
  await expect(result(page)).toContainText("No federal income tax.");
  await salary(page).fill("$150,000");
  await expect(result(page)).toHaveText("40 years of work. 50 hospital beds.");
  await page.getByLabel("Years worked").fill("1");
  await expect(page.locator(".life-amounts")).toContainText("$15,340");
  await expect(result(page)).toContainText("1 year of work.");
  await expect(
    page.getByRole("link", { name: "See the official record" }),
  ).toHaveAttribute(
    "href",
    /^https:\/\/www\.usaspending\.gov\/award\/CONT_AWD_/,
  );
});

test("Empty, zero, tiny, huge and nonsense salaries all get an honest answer", async ({
  page,
}) => {
  await page.goto("/lifetime");
  for (const [text, message] of [
    ["", "Enter a yearly salary"],
    ["banana", "doesn’t look like a salary"],
    ["-5", "$0 or more"],
    ["99999999999", "$1 billion or less"],
  ]) {
    await salary(page).fill(text);
    await expect(page.getByText(message)).toBeVisible();
    await expect(salary(page)).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator(".life-receipt")).toHaveCount(0);
  }
  await salary(page).fill("0");
  await expect(result(page)).toContainText("No federal income tax.");
  await salary(page).fill("16500");
  await expect(result(page)).toContainText("You and 7 coworkers.");
  await salary(page).fill("1000000000");
  await expect(result(page)).toContainText("times over.");
  await page.getByLabel("Years worked").fill("0");
  await expect(
    page.getByText("Enter whole years, from 1 to 60."),
  ).toBeVisible();
});

test("Show me another walks through nearby contracts and comes back around", async ({
  page,
}) => {
  await page.goto("/lifetime");
  const button = page.getByRole("button", { name: "Show me another" });
  // The contract list loads after the page does, so wait for the first match.
  await expect(result(page)).toHaveText(
    "40 years of work. One National Christmas Tree Lighting setup.",
  );
  const first = await result(page).innerText();
  const seen = new Set([first]);
  let last = first;
  for (let i = 0; i < 11; i++) {
    await button.click();
    await expect(result(page)).not.toHaveText(last);
    last = await result(page).innerText();
    seen.add(last);
  }
  expect(seen.size).toBe(12);
  await button.click();
  await expect(result(page)).toHaveText(first);
  await page
    .getByRole("button", { name: /One order of lobster tails/ })
    .click();
  await expect(result(page)).toContainText(
    "94% of one order of lobster tails.",
  );
});

test("The salary never reaches a URL, a request or browser storage", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const requests: string[] = [];
  page.on("request", (r) =>
    requests.push(r.url() + " " + (r.postData() ?? "")),
  );
  await page.goto("/lifetime");
  await salary(page).fill("87,654");
  await salary(page).press("Enter");
  await page.getByLabel("Years worked").fill("37");
  await page.getByRole("button", { name: "Show me another" }).click();
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.locator(".toast")).toHaveText("Link copied.");
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const slug = new URL(link).pathname.replace("/lifetime/", "");
  expect(contracts.map((c: { slug: string }) => c.slug)).toContain(slug);
  expect(new URL(link).search).toBe("");
  const post = await page
    .getByRole("link", { name: "Post on X" })
    .getAttribute("href");
  expect(new URL(post!).searchParams.get("url")).toBe(
    "https://spending.wtf/lifetime/" + slug,
  );
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(
    "/lifetime",
  );
  const stored = await page.evaluate(() =>
    JSON.stringify([
      { ...localStorage },
      { ...sessionStorage },
      document.cookie,
    ]),
  );
  for (const text of [...requests, link, post!, stored])
    expect(text).not.toMatch(/87,?654|87%2C654/);
});

test("Native sharing sends the contract and nothing about the visitor", async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.share = async (data) => {
      (window as unknown as { sent: unknown }).sent = data;
    };
  });
  await page.goto("/lifetime");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const sent = await page.evaluate(
    () => (window as unknown as { sent: { text: string; url: string } }).sent,
  );
  expect(sent.text).toBe(
    "A lifetime of taxes. One National Christmas Tree Lighting setup. What could yours pay for?",
  );
  expect(new URL(sent.url).pathname).toBe(
    "/lifetime/national-christmas-tree-lighting",
  );
});

test("A shared link opens on its contract, then takes the visitor’s own salary", async ({
  page,
}) => {
  await page.goto("/lifetime/lobster-tails");
  await expect(page).toHaveTitle(
    "A lifetime of taxes. One order of lobster tails. | spending.wtf",
  );
  await expect(result(page)).toHaveText(
    "A lifetime of taxes. One order of lobster tails.",
  );
  await expect(page.locator(".life-receipt")).toContainText("$325,554");
  await expect(salary(page)).toHaveValue("");
  await salary(page).fill("75000");
  await expect(result(page)).toContainText("Christmas Tree Lighting");
  await page.goto("/lifetime/lobster-tails");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Your lifetime" })
    .click();
  await expect(page).toHaveURL(/\/lifetime$/);
  await expect(salary(page)).toHaveValue("75,000");
  await expect(page).toHaveTitle(/What could your lifetime of taxes pay for\?/);
  await page.goBack();
  await expect(result(page)).toContainText("lobster tails");
});

test("The home page leads here without a full page load", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Your whole life’s taxes/ }).click();
  await expect(page).toHaveURL(/\/lifetime$/);
  await expect(result(page)).toContainText("Christmas Tree Lighting");
});

test("Everything works from the keyboard, in reading order", async ({
  page,
}) => {
  await page.goto("/lifetime");
  await salary(page).focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("400000");
  await expect(result(page)).toContainText("One wildfire camp caterer.");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("filing")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Years worked")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Show me another" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(result(page)).not.toContainText("caterer");
});

for (const width of [390, 1280])
  test(`No accessibility violations or sideways scrolling at ${width}px`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 844 });
    for (const path of ["/lifetime", "/lifetime/lobster-tails"]) {
      await page.goto(path);
      const { violations } = await new AxeBuilder({ page })
        .include(".life-page")
        .analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
    }
    await salary(page).fill("banana");
    const { violations } = await new AxeBuilder({ page })
      .include(".life-page")
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await page.goto("/lifetime");
    await expect(result(page)).toContainText("40 years of work.");
    const tooWide = await page.evaluate(
      (headlines) => {
        const words = document.querySelector(".life-result em")!;
        return headlines.filter((headline) => {
          words.textContent = headline;
          return document.documentElement.scrollWidth > innerWidth;
        });
      },
      contracts.map((c: { headline: string }) => c.headline + "."),
    );
    expect(tooWide).toEqual([]);
  });
