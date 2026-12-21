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

  test("shows a saved achievement alongside a previous-best comparison on mobile", async ({ page }) => {
    const run = workouts[0];
    const activity_id = run.id;
    const effort = { activity_id, distance: 5000, time: "PT20M" };
    const award = {
      id: "550e8400-e29b-41d4-a716-446655440000",
      activity_id,
      type: "best_effort_all_time",
      distance: effort.distance,
      duration: effort.time,
      power: null,
      achievement_year: null,
      rank: 1,
      message: "",
      created_at: "2024-01-29T10:00:00Z",
    };
    await page.route(`**/activities/${activity_id}/`, (r) =>
      r.fulfill({
        json: {
          ...run,
          performances: [effort],
          previous_bests: [{ target: 5000, value: 1230 }],
          notifications: [award],
        },
      }),
    );
    await page.route(`**/activities/${activity_id}/zones/`, (r) => r.fulfill({ json: {} }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("link", { name: /Morning run #1\b/ }).click();
    const achievements = page.getByRole("region", { name: "Achievements" });
    await expect(achievements.getByText("Personal Best 5km in 20min!")).toBeInViewport();
    await page.getByRole("button", { name: /0:30 faster/ }).click();
    await expect(page).toHaveURL(/effort=5000/);
    await expect(achievements.getByRole("listitem")).toHaveCount(1);
  });

  test("adds, expands and clears a long description on mobile", async ({ page }) => {
    const run = { ...workouts[0], description: null as string | null };
    await page.route(`**/activities/${run.id}/`, async (route) => {
      const request = route.request();
      if (request.method() === "PATCH") run.description = request.postDataJSON().description;
      await route.fulfill({ json: run });
    });
    await page.route(`**/activities/${run.id}/zones/`, (route) => route.fulfill({ json: {} }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("link", { name: /Morning run #1\b/ }).click();
    const add = page.getByRole("button", { name: "Add description" });
    const field = page.getByRole("textbox", { name: "Description" });
    const save = page.getByRole("button", { name: "Update Activity" });
    const description = `Échauffement 🏃\n\n${"Hill repeats. ".repeat(100)}Fast finish`;
    await add.click();
    await expect(field).toBeFocused();
    await field.fill(description);
    await save.click();
    const more = page.getByRole("button", { name: "Show more", exact: true });
    await expect(more).toBeVisible();
    await page.reload();
    await more.click();
    await expect(page.getByRole("button", { name: "Show less" })).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText(/Fast finish/)).toBeVisible();
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
    await page.getByRole("button", { name: "Show less" }).click();
    await page.getByRole("button", { name: "Edit activity" }).click();
    await expect(field).toHaveValue(description);
    await field.clear();
    await save.click();
    await expect(add).toBeVisible();
    await page.reload();
    await expect(add).toBeVisible();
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
