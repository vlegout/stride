import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { DateTime } from "luxon";
import ActivitiesPage from "../../src/pages/Activities";
import { fetchActivityLog } from "../../src/api";
import { readLog } from "../../src/activityLog";
import { useActivitiesStore, defaultColumns } from "../../src/store";
import { createMockActivity, createMockActivitiesResponse } from "../mocks/apiMocks";

vi.mock("../../src/api", () => ({ fetchActivityLog: vi.fn() }));

const run = createMockActivity({
  start_time: DateTime.local(2024, 1, 11, 7).toSeconds(),
  race: true,
  notification_count: 2,
  route: [
    [1, 2],
    [2, 3],
  ],
});
const swim = createMockActivity({
  id: "95a760fa-1f54-5db9-b924-8e86129422bc",
  sport: "swimming",
  title: "Pool session",
  total_distance: 1000,
  start_time: DateTime.local(2024, 1, 12, 8).toSeconds(),
});
const data = {
  ...createMockActivitiesResponse([swim, run], 1, 32),
  totals: { count: 32, duration: 5400, distance: 70000, tss: 400, ascent: 0 },
};
function show(path = "/activities") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <ActivitiesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const request = () => new URLSearchParams(vi.mocked(fetchActivityLog).mock.lastCall?.[0]);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("Activity log", () => {
  beforeEach(() => {
    useActivitiesStore.setState({ view: "list", columns: defaultColumns });
    vi.mocked(fetchActivityLog).mockReset().mockResolvedValue(data);
  });
  afterEach(cleanup);

  it("uses the filtered totals, not the current page, and links the entire workout", async () => {
    show();
    expect(await screen.findByText("70.00 km")).toBeVisible();
    expect(screen.getByRole("link", { name: /Morning Run/ })).toHaveAttribute("href", `/activities/${run.id}`);
    expect(screen.getByLabelText("running route")).toBeVisible();
    expect(screen.getByLabelText("2 achievements")).toBeVisible();
    click(/Week 2 /);
    expect(screen.queryByText("Pool session")).toBeNull();
    click(/Week 2 /);
    expect(screen.getByText("Pool session")).toBeVisible();
  });
  it("paginates and resets the page when changing sort", async () => {
    show();
    await screen.findByText("Morning Run");
    click("Go to page 2");
    await waitFor(() => expect(request().get("page")).toBe("2"));
    fireEvent.click(await screen.findByRole("button", { name: "Duration" }));
    await waitFor(() => expect(request().get("order_by")).toBe("total_timer_time"));
    expect(request().get("page")).toBe("1");
    expect(screen.queryByRole("button", { name: /Week 2 / })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Duration" }));
    await waitFor(() => expect(request().get("order")).toBe("asc"));
  });
  it("changes metric columns and restores defaults", async () => {
    show();
    await screen.findByText("Morning Run");
    click("Choose columns");
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Avg HR" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Avg power" }));
    expect(screen.getAllByText("250 W")).toHaveLength(2);
    fireEvent.click(screen.getByText("Restore defaults"));
    expect(screen.queryByText("250 W")).toBeNull();
  });
  it("keeps all filters across weekly and calendar views", async () => {
    show(
      "/activities?q=hill%26track&sport=running&min_distance=100&max_duration=90&type=race&achievements=true&min_tss=35&from=2024-01-01&to=2024-01-31",
    );
    await screen.findByText("Morning Run");
    click("Weekly");
    await waitFor(() => expect(request().has("week_zone")).toBe(true));
    expect(await screen.findByText(/6.00 km · 1:00:00 · 130 TSS/)).toBeVisible();
    expect(screen.getByText(/Avg. 3.00 km/)).toBeVisible();
    click("Calendar");
    await screen.findByText("January 2024");
    expect(Object.fromEntries(request())).toMatchObject({
      q: "hill&track",
      sport: "running",
      min_distance: "100",
      max_duration: "90",
      race: "true",
      achievements: "true",
      min_tss: "35",
    });
    expect(request().has("week_zone")).toBe(false);
    expect(request().has("preview")).toBe(false);
    expect(screen.getByLabelText("Previous month")).toBeDisabled();
    click(/11 Jan 2024.*Morning Run/);
    expect(screen.getByText("Morning Run")).toBeVisible();
    expect(screen.queryByText("Pool session")).toBeNull();
    click("Clear all");
    await waitFor(() => expect(request().has("sport")).toBe(false));
  });
  it("compares against the preceding period with the same filters", async () => {
    vi.mocked(fetchActivityLog).mockResolvedValue({
      ...data,
      previous: { ...data.totals, distance: 68000, count: 33 },
    });
    show("/activities?from=2024-03-01&to=2024-03-31");
    expect(await screen.findByText("+2.00 km")).toBeVisible();
    expect(screen.getByText("−1")).toBeVisible();
    expect(screen.getByText(/1 Feb 2024 – 29 Feb 2024/)).toBeVisible();
  });
  it("checks input before applying distance and duration filters", async () => {
    show();
    click("Filters");
    const apply = screen.getByRole("button", { name: "Apply filters" });
    fireEvent.change(screen.getByLabelText("Min distance"), { target: { value: "101" } });
    fireEvent.change(screen.getByLabelText("Max distance"), { target: { value: "10" } });
    expect(apply).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Max distance"), { target: { value: "110" } });
    fireEvent.change(screen.getByLabelText("Min duration"), { target: { value: "60" } });
    fireEvent.click(screen.getByLabelText("With achievements"));
    fireEvent.click(apply);
    await waitFor(() => expect(request().get("min_distance")).toBe("101"));
    expect(request().get("achievements")).toBe("true");
    expect(request().get("min_duration")).toBe("60");
  });
  it("searches on Enter and clears the query", async () => {
    show();
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "Nantes & Paris" } });
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() => expect(request().get("q")).toBe("Nantes & Paris"));
    click("Clear all");
    expect(search).toHaveValue("");
  });
  it("offers a retry on failure", async () => {
    vi.mocked(fetchActivityLog).mockRejectedValueOnce(new Error("offline"));
    show();
    await screen.findByText("Failed to load activities.");
    click("Retry");
    expect(await screen.findByText("Morning Run")).toBeVisible();
  });
  it("shows a clear empty state", async () => {
    vi.mocked(fetchActivityLog).mockResolvedValue(createMockActivitiesResponse());
    show();
    expect(await screen.findByText("No activities found.")).toBeVisible();
  });
  it("ignores invalid URL options", () => {
    const result = readLog(new URLSearchParams("sport=fly&sort=bad&page=-1&min_tss=-5&from=x&view=no"), "list");
    expect(result.sortBy).toBe("start_time");
    expect(result.page).toBe(1);
    expect(result.view).toBe("list");
    expect(result.filters).toMatchObject({ sport: "", min_tss: "", from: "" });
  });
});
