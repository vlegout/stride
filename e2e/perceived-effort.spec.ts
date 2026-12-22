import { createMockActivity } from "../tests/mocks/apiMocks";
import { expect, test } from "./coverage";

test("rate a workout, filter the log, then remove the rating", async ({ page }) => {
  const run = createMockActivity({ perceived_effort: null });
  const path = `/activities/${run.id}/`;
  const patches: unknown[] = [];
  await page.route(`**${path}zones/`, (route) => route.fulfill({ json: {} }));
  await page.route(`**${path}`, (route) => {
    if (route.request().method() === "PATCH") {
      const changes = route.request().postDataJSON();
      patches.push(changes);
      Object.assign(run, changes);
    }
    return route.fulfill({ json: run });
  });
  await page.route("**/activities/?*", (route) => {
    const filter = new URL(route.request().url()).searchParams.get("perceived_effort");
    const activities = !filter || filter === String(run.perceived_effort ?? "unrated") ? [run] : [];
    return route.fulfill({ json: { activities, pagination: { total: activities.length, page: 1, per_page: 25 } } });
  });
  await page.goto(`/activities/${run.id}`);
  const rating = page.getByRole("group", { name: "Perceived effort" });
  await expect(page.getByText("Unrated")).toBeVisible();
  const easy = rating.getByRole("button", { name: "2 · Easy" });
  await easy.hover();
  await expect(page.getByRole("tooltip")).toContainText("conversation");
  await easy.click();
  await expect.poll(() => patches.length).toBe(1);
  await page.reload();
  await expect(easy).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Edit activity" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "4 · Hard" }).click();
  expect(patches).toEqual([{ perceived_effort: 2 }]);
  await dialog.getByRole("button", { name: "Update Activity" }).click();
  await expect(dialog).toBeHidden();
  const hard = rating.getByRole("button", { name: "4 · Hard" });
  await expect(hard).toHaveAttribute("aria-pressed", "true");
  await page.goto("/activities?view=list");
  const link = page.getByRole("link", { name: /Morning Run/ });
  await expect(link).toContainText("4 · Hard");
  await page.setViewportSize({ width: 375, height: 812 });
  const filter = async (name: string) => {
    await page.getByRole("button", { name: "Filters", exact: true }).click();
    await page.getByLabel("Perceived effort", { exact: true }).click();
    await page.getByRole("option", { name, exact: true }).click();
    await page.getByRole("button", { name: "Apply filters" }).click();
  };
  await filter("Unrated");
  await expect(page.getByText("No activities found.")).toBeVisible();
  await filter("4 · Hard");
  await expect(page).toHaveURL(/perceived_effort=4/);
  await page.reload();
  await expect(page.getByText("Effort 4 · Hard")).toBeVisible();
  await expect(link).toContainText("4 · Hard");
  await link.click();
  await hard.click();
  await expect(page.getByText("Unrated")).toBeVisible();
  expect(patches).toEqual([{ perceived_effort: 2 }, { perceived_effort: 4 }, { perceived_effort: null }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
