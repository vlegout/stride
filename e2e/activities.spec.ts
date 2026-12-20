import { createMockActivity } from "../tests/mocks/apiMocks";
import { expect, test } from "./coverage";

const workouts = Array.from({ length: 25 }, (_, i) =>
  createMockActivity({
    id: `886313e1-3b8a-5372-9b90-${String(i).padStart(12, "0")}`,
    title: `Morning run #${i + 1}`,
    start_time: new Date(2024, 0, 29 - i, 10).getTime() / 1000,
  }),
);

test.describe("Activities Page", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/activities/?*", (route) =>
      route.fulfill({
        json: {
          activities: workouts,
          pagination: { page: 1, total: 25, per_page: 25 },
          totals: { count: 25, distance: 125000, duration: 45000, ascent: 2500, tss: 1625 },
        },
      }),
    );
    await page.goto("/activities");
    await expect(page.getByRole("heading", { name: "Activities", exact: true })).toBeVisible();
  });

  test("combines sport, type, distance and achievements and keeps them on reload", async ({ page }) => {
    await page.getByLabel("Sport").click();
    await page.getByRole("option", { name: "Running" }).click();
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    await page.getByLabel("Workout type").click();
    await page.getByRole("option", { name: "Race" }).click();
    await page.getByLabel("Min distance").fill("4.5");
    await page.getByLabel("With achievements").check();
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page).toHaveURL(/min_distance=4.5/);
    await page.reload();
    await expect(page.getByText("With achievements")).toBeVisible();
    await expect(page.getByText("Race", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Sport")).toHaveText("Running");
    await page.getByRole("button", { name: "Clear all" }).click();
    await expect(page).not.toHaveURL(/min_distance/);
  });

  test("keeps the legacy training log accessible and remembers the chosen view", async ({ page }) => {
    await page.goto("/weeks");
    await expect(page.getByRole("button", { name: "Weekly" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Calendar" }).click();
    await page.goto("/activities");
    await expect(page.getByRole("button", { name: "Calendar" })).toHaveAttribute("aria-pressed", "true");
    await page.getByLabel("Previous month").click();
    await expect(page).toHaveURL(/month=/);
  });

  test("searches on mobile and shows all three views without horizontal scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("searchbox").fill("Lyon & Paris");
    await expect(page).toHaveURL(/q=Lyon\+%26\+Paris/);
    await page.getByRole("button", { name: "Show all totals" }).click();
    await expect(page.getByText("Load (TSS)")).toBeVisible();
    for (const name of ["List", "Weekly", "Calendar"]) {
      await page.getByRole("button", { name, exact: true }).click();
      await expect(page.getByText("125.00 km").first()).toBeVisible();
      expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
    }
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    await expect(page.getByRole("button", { name: "Apply filters" })).toBeInViewport();
  });

  test("restores list position on return from a workout", async ({ page }) => {
    const activity = workouts[20];
    await page.route(`**/activities/${activity.id}/`, (r) => r.fulfill({ json: activity }));
    await page.route(`**/activities/${activity.id}/zones/`, (r) => r.fulfill({ json: {} }));
    const link = page.getByRole("link", { name: /Morning run #21/ });
    // Let Playwright scroll the row into view and wait for it to settle before measuring.
    await link.click({ trial: true });
    const position = await page.evaluate(() => scrollY);
    expect(position).toBeGreaterThan(500);
    await link.click();
    await expect(page.getByRole("heading", { name: activity.title })).toBeVisible();
    await page.goBack();
    await expect(link).toBeInViewport();
    await expect.poll(async () => Math.abs((await page.evaluate(() => scrollY)) - position)).toBeLessThan(30);
  });
});
