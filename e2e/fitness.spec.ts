import { DateTime } from "luxon";
import { expect, test } from "./coverage";

const timezoneId = "Europe/Paris";
test.use({ viewport: { width: 390, height: 844 }, timezoneId });

test("explore a training week on mobile and open its workouts", async ({ page }) => {
  const today = DateTime.now().setZone(timezoneId);
  const monday = today.startOf("week");
  const weeks = Array.from({ length: 4 }, (_, i) => monday.minus({ weeks: 3 - i }).toISODate());
  const scores = Array.from({ length: 35 }, (_, i) => ({
    date: today.minus({ days: 34 - i }).toISODate(),
    overall: 20 + i,
    running: 10 + i,
    cycling: 10,
    swimming: 0,
  }));
  const weekly = weeks.map((week_start, i) => ({ week_start, time: i + 1, distance: (i + 1) * 10 }));
  const weekly_tss = weeks.map((week_start, i) => ({ week_start, total_tss: 100 + i * 10 }));
  const weekly_zones = weeks.map((week_start) => ({
    week_start,
    heart_rate_zones: [{ zone_index: 1, max_value: 130, total_time: 1800, running_time: 1200, cycling_time: 600 }],
    pace_zones: [],
    power_zones: [],
  }));
  await page.route("**/fitness/scores/?week_zone=Europe%2FParis", (route) =>
    route.fulfill({ json: { scores, weekly_running: weekly, weekly_cycling: [], weekly_swimming: [], weekly_tss } }),
  );
  await page.route("**/fitness/zones/?week_zone=Europe%2FParis", (route) => route.fulfill({ json: { weekly_zones } }));
  await page.route("**/fitness/ftp/", (route) => route.fulfill({ json: { ftp: [] } }));
  await page.goto("/fitness");
  await page.getByRole("button", { name: "30 days" }).click();
  await page.getByRole("button", { name: /Running.*Peak/ }).click();
  await expect(page.getByRole("img", { name: "Running daily fitness scores" })).toBeVisible();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Reset zoom" }).click();
  await page.getByRole("button", { name: "Distance", exact: true }).click();
  await page.getByRole("img", { name: "Weekly distance by sport" }).click({ position: { x: 80, y: 100 } });
  await expect(page.getByRole("button", { name: "Previous week" })).toBeDisabled();
  await expect(page.getByText("100 TSS")).toBeVisible();
  await page.getByLabel("Zone metric").click();
  await page.getByRole("option", { name: "Running heart rate" }).click();
  await expect(page.getByText(/Week of .*20 min/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Next week" }).click();
  await page.reload();
  await expect(page.getByText("110 TSS")).toBeVisible();
  await page.route("**/activities/?*", (route) =>
    route.fulfill({ json: { activities: [], pagination: { page: 1, total: 0, per_page: 25 } } }),
  );
  await page.getByRole("link", { name: /View workouts/ }).click();
  const sunday = monday.minus({ weeks: 2 }).plus({ days: 6 }).toISODate();
  await expect(page).toHaveURL(`/activities?view=list&from=${weeks[1]}&to=${sunday}`);
});
