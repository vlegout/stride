import { expect, test } from "./coverage";

test.use({ viewport: { width: 390, height: 844 }, timezoneId: "Europe/Paris" });

const first = {
  activity_id: "first",
  segment: 0,
  start_time: Date.parse("2024-03-30T23:15:00Z") / 1000,
  sport: "running",
  total_distance: 12500,
  country: "France",
  coordinates: [
    [47.2, -1.55],
    [47.21, -1.56],
  ],
};
const polylines = [
  first,
  {
    ...first,
    segment: 1,
    coordinates: [
      [47.22, -1.57],
      [47.23, -1.55],
    ],
  },
  { ...first, activity_id: "second", start_time: first.start_time - 86400, total_distance: 7500 },
  {
    ...first,
    activity_id: "third",
    sport: "cycling",
    country: "Italy",
    start_time: Date.parse("2023-08-10T12:00Z") / 1000,
    total_distance: 30000,
    coordinates: [
      [45.4, 11.8],
      [45.5, 11.9],
    ],
  },
];
const data = { polylines, activity_count: 3, point_count: 8, updated_at: "2026-01-01" };

test("filter mapped workouts by sport, local date and year, and explore fullscreen", async ({ page }) => {
  await page.route("https://tile.openstreetmap.org/**", (r) => r.abort());
  await page.route("**/heatmap/", (r) => r.fulfill({ json: data }));
  await page.goto("/heatmap");
  const totals = page.locator("dl dd");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const range = page.getByLabel("Date range");
  await expect(totals.nth(0)).toHaveText("3");
  await expect(totals.nth(1)).toHaveText("50km");
  await expect(totals.nth(2)).toHaveText("2");
  await expect(page.locator(".leaflet-overlay-pane canvas")).toBeVisible();
  const slider = page.getByRole("slider", { name: "Route opacity" });
  await slider.press("ArrowLeft");
  await expect(slider).toHaveValue("70");
  await button("Fit all routes").click();
  await button("Recenter on training area").click();
  await button("Fullscreen").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(slider).toHaveValue("70");
  await page.keyboard.press("Escape");
  await button("Cycling").click();
  await expect(totals.nth(1)).toHaveText("30km");
  await range.selectOption("2024");
  await expect(page.getByText("No routes match these filters.")).toBeVisible();
  await button("Clear filters").click();
  await range.selectOption("2023");
  await expect(totals.nth(0)).toHaveText("1");
  await range.selectOption("custom");
  await page.getByLabel("From", { exact: true }).fill("2024-03-31");
  await page.getByLabel("Through", { exact: true }).fill("2024-03-30");
  await expect(page.getByRole("alert")).toContainText("end date");
  await page.getByLabel("Through", { exact: true }).fill("2024-03-31");
  await expect(totals.nth(1)).toHaveText("12.5km");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
});

test("show upload guidance for an empty heatmap", async ({ page }) => {
  await page.route("**/heatmap/", (r) =>
    r.fulfill({ json: { ...data, polylines: [], activity_count: 0, point_count: 0 } }),
  );
  await page.goto("/heatmap");
  await expect(page.getByRole("heading", { name: "No routes yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Upload activity" })).toHaveAttribute("href", "/upload");
});
