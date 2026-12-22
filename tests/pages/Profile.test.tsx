import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { buildCalendar } from "../../src/components/consistency";
import Profile from "../../src/pages/Profile";
import * as api from "../../src/api";
import { useAuthStore } from "../../src/store";
import { createMockProfile, createMockUser } from "../mocks/apiMocks";

vi.mock("../../src/api", () => ({ fetchProfile: vi.fn(), fetchTrainingDays: vi.fn() }));

function renderProfile(search = "") {
  window.history.replaceState(null, "", `/profile${search}`);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Profile />
      </BrowserRouter>
    </QueryClientProvider>,
  );
  return client;
}

describe("Profile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: createMockUser() });
    vi.mocked(api.fetchProfile).mockResolvedValue(createMockProfile());
    vi.mocked(api.fetchTrainingDays).mockResolvedValue([]);
  });

  afterEach(() => cleanup());

  it("counts local training dates, resets streaks after rest and ignores future workouts", () => {
    const day = { count: 2, duration: 1800, distance: 5000, tss: 0, tss_count: 1 };
    const dates = ["2024-02-28", "2024-02-29", "2024-03-01", "2024-03-03", "2024-03-05"];
    const calendar = buildCalendar(
      2024,
      "2024-03-04",
      dates.map((date) => ({ ...day, date })),
    );
    expect(calendar).toMatchObject({
      active: 4,
      rest: 59,
      longest: 3,
      total: { count: 8, tss_count: 4, duration: 7200, distance: 20000 },
    });
    expect(calendar.months[1].sum.duration).toBe(3600);
    expect(calendar.months[1].days[28]).toMatchObject({ date: "2024-02-29", weekday: 4 });
    expect(buildCalendar(2023, "2024-01-01", []).rest).toBe(365);
    expect(buildCalendar(2024, "2024-01-01", [{ ...day, date: "2024-01-01" }])).toMatchObject({ rest: 0, active: 1 });
  });

  it("opens a day, changes metrics locally, and distinguishes missing load from zero", async () => {
    const day = { count: 1, duration: 1800, distance: 5000, tss: 0, tss_count: 1 };
    vi.mocked(api.fetchTrainingDays).mockResolvedValue([
      { ...day, date: "2024-02-29" },
      { ...day, date: "2024-03-01", count: 2, tss_count: 0 },
    ]);
    renderProfile("?year=2024&heatSport=running&metric=activities");
    const calendar = within(await screen.findByRole("region", { name: "Training consistency" }));
    const march = await calendar.findByRole("link", { name: /2 activities/ });
    expect(march).toHaveAttribute("href", "/activities?view=list&from=2024-03-01&to=2024-03-01&sport=running");
    expect(march).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(march, { key: "ArrowLeft" });
    expect(calendar.getByRole("link", { name: /0 TSS/ })).toHaveFocus();
    expect(calendar.getByText("2 days")).toBeInTheDocument();
    fireEvent.click(calendar.getByRole("button", { name: "Distance" }));
    expect(calendar.getByText("10.00 km")).toBeInTheDocument();
    fireEvent.click(calendar.getByRole("button", { name: "Training load" }));
    expect(calendar.getByText(/No load data for 2 of 3/)).toBeInTheDocument();
    expect(march.style.background).not.toBe(calendar.getByRole("link", { name: /0 TSS/ }).style.background);
    expect(api.fetchTrainingDays).toHaveBeenCalledTimes(1);
    expect(window.location.search).toContain("metric=activities");
  });

  it("retries the calendar independently of profile totals", async () => {
    vi.mocked(api.fetchTrainingDays).mockRejectedValueOnce(new Error("offline"));
    renderProfile("?year=2024");
    expect(await screen.findByText(/load training days/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/No activities in 2024/)).toBeInTheDocument();
    expect(api.fetchProfile).toHaveBeenCalledTimes(1);
  });

  it("renders a loading indicator", () => {
    vi.mocked(api.fetchProfile).mockImplementationOnce(() => new Promise(() => undefined));
    renderProfile();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("retries a failed request", async () => {
    vi.mocked(api.fetchProfile).mockRejectedValueOnce(new Error("offline"));
    renderProfile();
    expect(await screen.findByText(/load your profile/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Yearly history")).toBeInTheDocument();
  });

  it("shows account details and lifetime totals for the signed-in user", async () => {
    const client = renderProfile();
    expect(await screen.findByText("Test User")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Profile" })).toBeInTheDocument();
    expect(screen.getByText(/Member since/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(screen.getByText("100")).toBeInTheDocument();
    expect(screen.getByText("1,550.00 km")).toBeInTheDocument();
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(api.fetchProfile).toHaveBeenCalledWith(zone);
    expect(client.getQueryData(["profile", "user-1", zone])).toEqual(createMockProfile());
  });

  it("links each lifetime sport to its activity list", async () => {
    renderProfile();
    await screen.findByText("Yearly history");
    for (const [sport, activities, km] of [
      ["running", 50, "500.00"],
      ["cycling", 40, "1,000.00"],
      ["swimming", 10, "50.00"],
    ] as const) {
      const link = screen.getByRole("link", { name: new RegExp(sport, "i") });
      expect(link).toHaveAttribute("href", `/activities?view=list&sport=${sport}`);
      expect(link).toHaveTextContent(`${activities} activities`);
      expect(link).toHaveTextContent(`${km} km`);
    }
  });

  it.each(["running", "cycling", "swimming"] as const)(
    "respects the disabled %s setting in the summary and history",
    async (sport) => {
      useAuthStore.setState({ user: { ...createMockUser(), [`${sport}_enabled`]: false } });
      renderProfile(`?sport=${sport}`);
      await screen.findByText("Yearly history");
      expect(screen.queryByText(new RegExp(sport, "i"))).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByText("60 activities")).toBeInTheDocument();
      expect(screen.getByText(/hidden sports/)).toBeInTheDocument();
    },
  );

  it("switches between sport totals and aggregate totals and links to the year", async () => {
    renderProfile("?sport=running");
    const year = await screen.findByRole("link", { name: /2024/ });
    expect(year).toHaveTextContent("30 activities");
    expect(year).toHaveTextContent("300.00 km");
    expect(year).toHaveAttribute("href", "/activities?view=list&from=2024-01-01&to=2024-12-31&sport=running");
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(year).toHaveTextContent("60 activities");
    expect(year).toHaveTextContent("825.00 km");
    expect(year).toHaveAttribute("href", "/activities?view=list&from=2024-01-01&to=2024-12-31");
    expect(api.fetchProfile).toHaveBeenCalledTimes(1);
  });

  it("ranks years by the selected metric, including years outside the initial five", async () => {
    const profile = createMockProfile();
    profile.years = Array.from({ length: 7 }, (_, i) => ({
      year: 2015 + i,
      statistics: profile.years[0].statistics.map((s) => ({
        ...s,
        n_activities: i + 1,
        total_distance: (7 - i) * 1000,
      })),
    }));
    vi.mocked(api.fetchProfile).mockResolvedValue(profile);
    renderProfile();
    expect(await screen.findByText(/Best year was 2015/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /2015/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all 7 years" }));
    expect(screen.getByRole("link", { name: /2015/ })).toHaveTextContent("Best");
    fireEvent.click(screen.getByRole("button", { name: "Activities" }));
    expect(screen.getByRole("link", { name: /2021/ })).toHaveTextContent("Best");
    expect(screen.getByRole("link", { name: /2015/ })).not.toHaveTextContent("Best");
    fireEvent.click(screen.getByRole("button", { name: "Show recent years" }));
    expect(location.search).toBe("?metric=activities");
  });

  it("can recover from an empty sport selection and shows zero-distance workouts", async () => {
    const profile = createMockProfile();
    profile.years[0].statistics[0].n_activities = 0;
    profile.years[0].statistics[1].total_distance = 0;
    vi.mocked(api.fetchProfile).mockResolvedValue(profile);
    renderProfile("?sport=running");
    expect(await screen.findByText(/No activities recorded/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cycling" }));
    expect(screen.getByRole("link", { name: /2024/ })).toHaveTextContent("0.00 km");
  });

  it("aligns zone values by index and rounds pace before splitting minutes and seconds", async () => {
    const profile = createMockProfile();
    const zone = profile.zones[1];
    profile.zones = [{ ...zone, id: "pace", type: "pace", max_value: 359.8 }, zone, profile.zones[0]];
    vi.mocked(api.fetchProfile).mockResolvedValue(profile);
    renderProfile();
    const table = await screen.findByRole("table", { name: "Training zone limits" });
    const rows = within(table).getAllByRole("row");
    expect(rows[0]).toHaveTextContent("Heart rate");
    expect(rows[0]).toHaveTextContent("min/km");
    expect(rows[0]).not.toHaveTextContent("Power");
    expect(rows[1]).toHaveTextContent("—");
    expect(rows[2]).toHaveTextContent("160");
    expect(rows[2]).toHaveTextContent("6:00");
    expect(screen.getByRole("link", { name: /Explore fitness/ })).toHaveAttribute("href", "/fitness");
  });

  it("guides a new user to upload and skips blank history", async () => {
    vi.mocked(api.fetchProfile).mockResolvedValue({
      n_activities: 0,
      run_n_activities: 0,
      run_total_distance: 0,
      cycling_n_activities: 0,
      cycling_total_distance: 0,
      swimming_n_activities: 0,
      swimming_total_distance: 0,
      years: [],
      zones: [],
    });
    renderProfile();
    expect(await screen.findByRole("link", { name: /Upload a workout/ })).toHaveAttribute("href", "/upload");
    expect(screen.getByText(/No training zones/)).toBeInTheDocument();
    expect(screen.queryByText("Yearly history")).not.toBeInTheDocument();
  });
});
