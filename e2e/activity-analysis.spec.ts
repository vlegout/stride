import { createMockActivity, createMockActivityZonesResponse } from "../tests/mocks/apiMocks";
import { expect, test } from "./coverage";

test("inspect activity charts, switch splits and follow a zone back to the route", async ({ page }) => {
  const tracepoints = Array.from({ length: 61 }, (_, i) => ({
    timestamp: new Date(i * 12000).toISOString(),
    distance: i * 40,
    lat: 47 + i * 0.0001,
    lon: -1 + i * 0.0002,
    heart_rate: i % 10 < 5 ? 130 : 155,
    speed: i === 0 ? 2 : 12,
    power: 200,
    altitude: i % 20,
    cadence: 85,
    temperature: null,
  }));
  const laps = [1000, 1000, 410].map((total_distance, index) => ({
    total_distance,
    index,
    start_time: index * 300,
    total_timer_time: total_distance * 0.3,
    total_elapsed_time: total_distance * 0.3,
    avg_heart_rate: 140,
    max_heart_rate: 155,
    max_speed: 14,
  }));
  const run = createMockActivity({
    tracepoints,
    laps,
    total_distance: 2410,
    total_elapsed_time: 723,
    total_timer_time: 723,
  });
  run.performances = [
    {
      distance: 1000,
      activity_id: run.id,
      time: "PT5M",
      effort: {
        start: 120,
        end: 420,
        start_distance: 400,
        end_distance: 1400,
        start_lat: null,
        start_lon: null,
        end_lat: null,
        end_lon: null,
        heart_rate: 139,
        ascent: 8,
      },
    },
  ];
  await page.route("https://*.tile.openstreetmap.org/**", (r) => r.abort());
  await page.route(`**/activities/${run.id}/`, (r) => r.fulfill({ json: run }));
  await page.route(`**/activities/${run.id}/zones/`, (r) => r.fulfill({ json: createMockActivityZonesResponse() }));
  await page.goto(`/activities/${run.id}?effort=1000`);
  const charts = page.getByRole("region", { name: "Activity analysis" });
  const button = (name: string) => charts.getByRole("button", { name, exact: true });
  await expect(button("Clear highlight")).toBeVisible();
  await button("Clear highlight").click();
  await expect(page).not.toHaveURL(/effort=/);
  const pace = charts.getByRole("img", { name: /Pace/ });
  await pace.hover();
  await page.keyboard.down("Shift");
  await page.mouse.wheel(0, -120);
  await page.keyboard.up("Shift");
  await button("Reset zoom").click();
  await button("Full scale").click();
  await button("Auto scale").click();
  for (const name of ["Time", "30s", "Elevation overlay", "Power"]) {
    await button(name).click();
    await expect(button(name)).toHaveAttribute("aria-pressed", "true");
  }
  await button("Fullscreen").click();
  await expect(page.getByRole("dialog").locator("canvas")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(button("Time")).toHaveAttribute("aria-pressed", "true");
  await page.setViewportSize({ width: 390, height: 844 });
  const splits = page.getByRole("region", { name: "Splits" });
  await splits.getByRole("button", { name: "1 km", exact: true }).click();
  await splits.getByRole("button", { name: /Partial/ }).click();
  await expect(charts.getByText("Kilometre 3")).toBeVisible();
  await button("Heart rate").click();
  await page.getByRole("region", { name: "Heart rate zones" }).getByRole("button", { name: /Z2/ }).click();
  await expect(charts.getByText(/Heart rate · Z2/)).toBeVisible();
  await expect(button("Heart rate")).toHaveAttribute("aria-pressed", "true");
  await expect(charts.locator("path[stroke='#f45715']")).toHaveCount(1);
  await button("Clear highlight").click();
  await expect(charts.locator("path[stroke='#f45715']")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("open a run without heart rate or altitude and still inspect pace and laps", async ({ page }) => {
  const run = createMockActivity({
    avg_heart_rate: 255,
    max_heart_rate: 255,
    laps: [0, 1].map((index) => ({
      index,
      start_time: index * 300,
      total_timer_time: 300,
      total_elapsed_time: 300,
      total_distance: 1000,
      avg_heart_rate: null,
      max_heart_rate: null,
      max_speed: 14,
    })),
    tracepoints: [null, 255, 0].map((heart_rate, i) => ({
      timestamp: new Date(i * 300000).toISOString(),
      distance: i * 1000,
      speed: 12,
      heart_rate,
      altitude: null,
      power: null,
      cadence: null,
      temperature: null,
    })),
    total_timer_time: 600,
    total_elapsed_time: 600,
    total_distance: 2000,
  });
  await page.route(`**/activities/${run.id}/`, (r) => r.fulfill({ json: run }));
  await page.route(`**/activities/${run.id}/zones/`, (r) => r.fulfill({ json: {} }));
  await page.goto(`/activities/${run.id}`);
  await expect(page.getByRole("heading", { name: run.title })).toBeVisible();
  await expect(page.getByText("Avg heart rate", { exact: true }).locator("..")).toContainText("—");
  const charts = page.getByRole("region", { name: "Activity analysis" });
  await expect(charts.getByRole("img", { name: /Pace/ })).toBeVisible();
  await expect(charts.getByRole("button", { name: /Heart rate|Altitude|Elevation overlay/ })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Splits" })).toBeVisible();
  await expect(page.getByText(/255 bpm/)).toHaveCount(0);
});
