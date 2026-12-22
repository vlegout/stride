import { createMockProfile } from "../tests/mocks/apiMocks";
import { expect, test } from "./coverage";

test.use({ viewport: { width: 390, height: 844 }, timezoneId: "Europe/Paris" });

test("open Profile on mobile and explore one year of cycling", async ({ page }) => {
  const data = createMockProfile();
  data.years = Array.from({ length: 7 }, (_, i) => ({ ...data.years[0], year: 2018 + i }));
  await page.route("**/profile/?timezone=Europe%2FParis", (route) => route.fulfill({ json: data }));
  await page.route("**/profile/consistency/?*", (route) => route.fulfill({ json: [] }));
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

test("inspect a training day in the mobile activity log across the daylight saving change", async ({ page }) => {
  const data = createMockProfile();
  data.years.push({ ...data.years[0], year: 2023 });
  await page.route("**/profile/?timezone=Europe%2FParis", (route) => route.fulfill({ json: data }));
  await page.route("**/profile/consistency/?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const match =
      params.get("year") === "2024" && params.get("sport") === "running" && params.get("timezone") === "Europe/Paris";
    return route.fulfill({
      json: match ? [{ date: "2024-03-31", count: 2, duration: 5400, distance: 15000, tss: 80, tss_count: 2 }] : [],
    });
  });
  await page.route("**/activities/?*", (route) =>
    route.fulfill({ json: { activities: [], pagination: { page: 1, total: 0, per_page: 25 } } }),
  );
  await page.goto("/profile?year=2023");
  const calendar = page.getByRole("region", { name: "Training consistency" });
  await expect(calendar.getByText("No activities in 2023.")).toBeVisible();
  await calendar.getByLabel("Training year").selectOption("2024");
  await calendar.getByLabel("Training sport").selectOption("running");
  await calendar.getByRole("button", { name: "Training load" }).click();
  const day = calendar.getByRole("link", { name: /2 activities.*80 TSS/ });
  await expect(day).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
  const request = page.waitForRequest((r) => r.url().includes("/activities/?summary=true"));
  await day.click();
  const filters = new URL((await request).url()).searchParams;
  expect(filters.get("sport")).toBe("running");
  expect(Number(filters.get("start"))).toBe(Date.parse("2024-03-31T00:00:00+01:00") / 1000);
  expect(Number(filters.get("end"))).toBe(Date.parse("2024-04-01T00:00:00+02:00") / 1000);
  await page.goBack();
  await expect(calendar.getByRole("button", { name: "Training load" })).toHaveAttribute("aria-pressed", "true");
  await expect(day).toBeVisible();
});
