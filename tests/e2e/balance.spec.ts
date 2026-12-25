import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
const presets: { slug: string; ids: string[] }[] = JSON.parse(
  fs.readFileSync("shared/balance-presets.json", "utf8"),
);
const result = (page: Page) => page.getByTestId("result").locator(".bal-sr");
const option = (page: Page, name: string) =>
  page.getByRole("switch", { name, exact: true });
/** Data is loaded and clicks work. Nothing is read or clicked before this. */
const ready = (page: Page) =>
  expect(page.locator(".bal-page[data-ready]")).toBeVisible({ timeout: 20000 });
async function open(page: Page, path = "/balance") {
  await page.goto(path);
  await ready(page);
}
const openGroup = (page: Page, name: RegExp) =>
  page.locator(".bal-group").getByRole("button", { name }).click();

test("The page opens on the problem and on Claude's plan", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "We asked Claude to balance the federal budget. Five times.",
  );
  await expect(page.locator(".bal-versus")).toContainText(
    "$3.2 trillion deficit",
  );
  await expect(page.locator(".bal-versus")).toContainText(
    "$96 billion surplus",
  );
  await expect(result(page)).toHaveText("$96 billion");
  await expect(page.getByTestId("debt")).toHaveText("75.9% of GDP");
  await expect(page.getByTestId("odds")).toContainText(
    "40,000 simulated futures",
  );
  await expect(page.getByTestId("top-five").getByRole("listitem")).toHaveCount(
    5,
  );
  await expect(page.getByTestId("all-five").getByRole("listitem")).toHaveCount(
    18,
  );
});

test("Switches change the result, the address and the spoken summary", async ({
  page,
}) => {
  await open(page, "/balance/no-changes");
  await expect(result(page)).toHaveText("$3,223 billion");
  await openGroup(page, /Farms and housing/);
  await option(page, "End the main farm subsidy programs").click();
  await expect(
    option(page, "End the main farm subsidy programs"),
  ).toBeChecked();
  await expect(result(page)).not.toHaveText("$3,223 billion");
  await expect(page).toHaveURL(/\/balance\?plan=1$/);
  await expect(page.getByTestId("odds")).not.toContainText(
    "chance of reaching",
  );
  await expect(page.getByTestId("spoken")).toContainText("1 change");
  await option(page, "End the main farm subsidy programs").press("Space");
  await expect(result(page)).toHaveText("$3,223 billion");
  await expect(page).toHaveURL(/\/balance\/no-changes$/);
});

test("Every ready-made plan loads, and Back returns to the last one", async ({
  page,
}) => {
  await open(page);
  const plans = page.getByRole("navigation", { name: "Ready-made plans" });
  await expect(plans.getByRole("link")).toHaveCount(presets.length);
  for (const [i, p] of presets.entries()) {
    await plans.getByRole("link").nth(i).click();
    await expect(page).toHaveURL(new RegExp(`/balance/${p.slug}$`));
    await expect(page.getByTestId("verdict")).toContainText(
      p.ids.length + " changes",
    );
  }
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/balance/${presets.at(-2)!.slug}$`));
  await expect(page.getByTestId("verdict")).toContainText(
    presets.at(-2)!.ids.length + " changes",
  );
});

test("A conflict turns off the other option, explains itself and can be undone", async ({
  page,
}) => {
  await open(page, "/balance?plan=23.60b");
  await openGroup(page, /Military/);
  const cut = option(page, "Cut military funding by $2 trillion over 10 years");
  await expect(cut).toBeChecked();
  const before = await result(page).textContent();
  await option(page, "Retire the F-22 fighter").click();
  await expect(cut).not.toBeChecked();
  const notice = page.locator(".bal-notice");
  await expect(notice).toContainText("can’t be combined");
  await expect(notice).toContainText("The $2 trillion cut doesn’t say");
  await expect(page.getByTestId("spoken")).toContainText("We turned off");
  await notice.getByRole("button", { name: "Undo" }).click();
  await expect(cut).toBeChecked();
  await expect(option(page, "Retire the F-22 fighter")).not.toBeChecked();
  await expect(result(page)).toHaveText(before!);
});

test("Versions of one option are a single choice", async ({ page }) => {
  await open(page, "/balance?plan=60b");
  const versions = page.getByRole("group", { name: "Pick one version" });
  await expect(versions).toHaveCount(1);
  const broad = versions.getByRole("radio", { name: /including food/ });
  await expect(broad).not.toBeChecked();
  await broad.check();
  await expect(page).toHaveURL(/plan=60a$/);
  await expect(versions.getByRole("radio", { checked: true })).toHaveCount(1);
  await expect(page.locator(".bal-notice")).toHaveCount(0);
});

test("Your own rules lock options and say what the menu allows", async ({
  page,
}) => {
  await open(page);
  await page.getByLabel("No tax increases").check();
  await expect(page.locator(".bal-notice")).toContainText("broke your rule");
  await expect(page.getByTestId("split")).toContainText("Taxes 0%");
  await expect(page.getByTestId("verdict")).toContainText(
    "no plan can, with the 64 options CBO priced. The closest leaves $1,768 billion.",
  );
  await expect(
    page.getByRole("switch", { disabled: true }).first(),
  ).toBeVisible();
  await page.getByLabel("No spending cuts").check();
  await expect(page.getByLabel("No tax increases")).not.toBeChecked();
  await page.locator(".bal-notice").getByRole("button").click();
  await expect(page.getByLabel("No tax increases")).toBeChecked();
});

test("Search and filters find options", async ({ page }) => {
  await open(page);
  await page.getByLabel("Search the options").fill("F-22");
  await expect(page.getByRole("switch")).toHaveCount(1);
  await page.getByLabel("Search the options").fill("zebra");
  await expect(page.getByText("No options match “zebra”.")).toBeVisible();
  await page.getByLabel("Search the options").fill("");
  await page.getByRole("button", { name: "Turned on (32)" }).click();
  await expect(page.getByRole("switch", { checked: true })).toHaveCount(32);
  await expect(page.getByRole("switch", { checked: false })).toHaveCount(0);
});

test("Shared links open the same plan, and bad parts are reported", async ({
  page,
}) => {
  await open(page, "/balance?plan=1.99z.37a.37b");
  await expect(page.locator(".bal-notice")).toContainText("2 choices");
  await expect(page.getByTestId("verdict")).toContainText("2 changes");
  await open(page, "/balance?plan=60b.1");
  await expect(page.getByTestId("verdict")).toContainText("2 changes");
  await expect(page.locator(".bal-notice")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Post on X" })).toHaveAttribute(
    "href",
    /url=https%3A%2F%2Fspending\.wtf%2Fbalance%3Fplan%3D1\.60b$/,
  );
});

test("Copy link copies the plan's own address", async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "/balance/run-3");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    new URL("/balance/run-3", baseURL).href,
  );
});

test("Tables load a plan, and the menu returns to the main page", async ({
  page,
}) => {
  await open(page);
  await page
    .getByTestId("feasibility")
    .getByRole("row", { name: /Use spending options only/ })
    .getByRole("link")
    .click();
  await expect(result(page)).toHaveText("$1,768 billion");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Balance it" })
    .click();
  await expect(page).toHaveURL(/\/balance$/);
  await expect(result(page)).toHaveText("$96 billion");
});

test("The home page leads here", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("link", { name: /We asked Claude to balance the budget/ })
    .click();
  await ready(page);
  await expect(page).toHaveURL(/\/balance$/);
});

test("Reduced motion skips the counting", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/balance/no-changes");
  await page.getByRole("link", { name: "Fewest changes to zero" }).click();
  await expect(result(page)).toHaveText("$145 billion");
  await expect(page.getByTestId("result").locator("[aria-hidden]")).toHaveText(
    "$145 billion",
    { timeout: 100 },
  );
});

for (const width of [1280, 390])
  test(`No accessibility problems or sideways scrolling at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, "/balance?plan=23.60b");
    await page.getByRole("button", { name: "Open all" }).click();
    await option(page, "Retire the F-22 fighter").click();
    await expect(page.locator(".bal-notice")).toBeVisible();
    await page
      .getByRole("button", { name: "Details: Retire the F-22 fighter" })
      .click();
    await page.getByText("Every year in numbers").click();
    await page.getByText("in some plans but not others").click();
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
    ).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    if (width === 390) {
      // The result stays in view while choosing.
      await option(page, "Retire the F-22 fighter").scrollIntoViewIfNeeded();
      await expect(page.locator(".bal-bar-top")).toBeInViewport();
    }
  });
