import { test, expect } from "@playwright/test";
test("a missing page can be audited past the Pentagon, then left and returned to", async ({
  page,
}) => {
  await page.goto("/where-did-the-money-go");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toContainText("We can’t find this page.");
  await expect(page).toHaveTitle("Page not found | spending.wtf");
  const again = page.getByRole("button", { name: "Audit this page again" });
  const finding = page.locator(".missing-again").getByRole("status");
  for (let i = 0; i < 8; i++) await again.click();
  await expect(finding).toContainText("You’ve tied the Pentagon.");
  await again.click();
  await expect(finding).toContainText("more audits than the Pentagon.");
  await again.click();
  await expect(page.locator(".missing-row").last()).toContainText("11 audits");
  await page.getByRole("link", { name: "Where the money goes" }).click();
  await expect(page).toHaveURL(/\/budget$/);
  await page.goBack();
  await expect(heading).toContainText("We can’t find this page.");
});
