import { createMockProfile } from "../tests/mocks/apiMocks";
import { expect, test } from "./coverage";

test.use({ viewport: { width: 390, height: 844 }, timezoneId: "Europe/Paris" });

test("open Profile on mobile and explore one year of cycling", async ({ page }) => {
  const data = createMockProfile();
  data.years = Array.from({ length: 7 }, (_, i) => ({ ...data.years[0], year: 2018 + i }));
  await page.route("**/profile/?timezone=Europe%2FParis", (route) => route.fulfill({ json: data }));
  await page.route("**/activities/?*", (route) =>
    route.fulfill({ json: { activities: [], pagination: { page: 1, total: 0, per_page: 25 } } }),
  );
  await page.goto("/activities");
  await page.getByRole("button", { name: "menu", exact: true }).click();
  await page.getByRole("link", { name: "Profile" }).click();
  await expect(page.getByRole("heading", { name: "Profile", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cycling", exact: true }).click();
  await page.getByRole("button", { name: "Activities", exact: true }).click();
  await page.getByRole("button", { name: "Show all 7 years" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Cycling", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Activities", exact: true })).toHaveAttribute("aria-pressed", "true");
  const year = page.getByRole("link", { name: /2018/ });
  await expect(year).toContainText("25 activities");
  await expect(year).toContainText("500.00 km");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
  const request = page.waitForRequest((r) => r.url().includes("/activities/?summary=true"));
  await year.click();
  const filters = new URL((await request).url()).searchParams;
  expect(filters.get("sport")).toBe("cycling");
  expect(Number(filters.get("start"))).toBe(Date.parse("2018-01-01T00:00:00+01:00") / 1000);
  expect(Number(filters.get("end"))).toBe(Date.parse("2019-01-01T00:00:00+01:00") / 1000);
  await page.goBack();
  await expect(year).toBeVisible();
});
