import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import Fitness from "../../src/pages/Fitness";
import * as api from "../../src/api";
import type { FitnessScoresResponse } from "../../src/types";

vi.mock("../../src/api", () => ({
  fetchFitnessScores: vi.fn(),
  fetchFitnessZones: vi.fn(),
  fetchFitnessFtp: vi.fn(),
}));

vi.mock("react-chartjs-2", () => {
  const Chart = (props: { "aria-label": string; data: unknown }) => (
    <div role="img" aria-label={props["aria-label"]} data-chart={JSON.stringify(props.data)} />
  );
  return { Chart, Line: Chart, Bar: Chart };
});

const weeks = ["2025-12-01", "2025-12-08", "2025-12-15", "2025-12-22", "2025-12-29", "2026-01-05", "2026-01-12"];
const response: FitnessScoresResponse = {
  scores: [50, 70, 55, 60].map((overall, i) => ({
    date: ["2025-12-01", "2026-01-13", "2026-01-14", "2026-01-15"][i],
    overall,
    running: overall - 20,
    cycling: 15,
    swimming: 5,
  })),
  weekly_tss: weeks.map((week_start, i) => ({ week_start, total_tss: (i + 1) * 20 })),
  weekly_running: weeks.map((week_start, i) => ({ week_start, distance: i * 5, time: i / 2 })),
  weekly_cycling: weeks.map((week_start) => ({ week_start, distance: 50, time: 2 })),
  weekly_swimming: [],
};
const zones = weeks.map((week_start, i) => ({
  week_start,
  heart_rate_zones: [
    { zone_index: 1, total_time: i * 600, running_time: i * 480, cycling_time: i * 120, max_value: 140 },
  ],
  pace_zones: [],
  power_zones: [],
}));
const ftp = [
  { date: "2026-01-08", ftp: 250 },
  { date: "2026-01-15", ftp: 260 },
];

function renderFitness(search = "") {
  window.history.replaceState(null, "", `/fitness${search}`);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Fitness />
      </BrowserRouter>
    </QueryClientProvider>,
  );
}

function datasets(name: RegExp) {
  const chart = screen.getByRole("img", { name });
  return JSON.parse(chart.getAttribute("data-chart") ?? "{}").datasets;
}

describe("Fitness", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 0, 15, 12));
    vi.clearAllMocks();
    vi.mocked(api.fetchFitnessScores).mockResolvedValue(response);
    vi.mocked(api.fetchFitnessZones).mockResolvedValue({ weekly_zones: zones });
    vi.mocked(api.fetchFitnessFtp).mockResolvedValue({ ftp });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows loading state, page title and default range", () => {
    vi.mocked(api.fetchFitnessScores).mockImplementation(() => new Promise(() => undefined));
    renderFitness();
    expect(screen.getByLabelText("Loading fitness data...")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Fitness" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1 year" })).toHaveAttribute("aria-pressed", "true");
  });

  it("renders error state when fetching scores fails", async () => {
    vi.mocked(api.fetchFitnessScores).mockRejectedValue(new Error("Network error"));
    renderFitness();
    expect(await screen.findByText(/Failed to load data/)).toBeInTheDocument();
  });

  it("handles unavailable fitness data", async () => {
    vi.mocked(api.fetchFitnessScores).mockResolvedValue({
      ...response,
      scores: null,
    } as unknown as FitnessScoresResponse);
    renderFitness();
    expect(await screen.findByText("No fitness data available")).toBeInTheDocument();
  });

  it("offers an upload when the API returns only zeroes", async () => {
    vi.mocked(api.fetchFitnessScores).mockResolvedValue({
      scores: [{ date: "2026-01-15", overall: 0, running: 0, cycling: 0, swimming: 0 }],
      weekly_running: [],
      weekly_cycling: [],
      weekly_swimming: [],
      weekly_tss: [{ week_start: weeks[6], total_tss: 0 }],
    });
    vi.mocked(api.fetchFitnessFtp).mockResolvedValue({ ftp: [] });
    renderFitness();
    expect(await screen.findByRole("link", { name: /Upload a workout/ })).toHaveAttribute("href", "/upload");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("keeps daily peaks and the newest score when isolating a sport", async () => {
    renderFitness();
    const overall = await screen.findByRole("button", { name: /Overall/ });
    expect(overall).toHaveTextContent("Peak 70 · Avg 59");
    expect(overall).toHaveTextContent("+10");
    expect(datasets(/Combined daily/)[0].data).toEqual([50, 70, 55, 60]);
    fireEvent.click(screen.getByRole("button", { name: /Running.*Peak/ }));
    expect(datasets(/Running daily/)).toMatchObject([{ data: [30, 50, 35, 40] }]);
    fireEvent.click(screen.getByRole("button", { name: /Show all scores/ }));
    expect(datasets(/Combined daily/)).toHaveLength(4);
  });

  it("switches ranges and uses earlier weeks to compute the rolling average", async () => {
    renderFitness("?week=2025-12-01");
    await screen.findByText("Weekly training");
    fireEvent.click(screen.getByRole("button", { name: "30 days" }));
    expect(location.search).toBe("?range=30d");
    expect(datasets(/Combined daily/)[0].data).toEqual([70, 55, 60]);
    expect(datasets(/Weekly training stress/)[1].data).toEqual([50, 70, 90, 110]);
    expect(screen.getByText("This week so far")).toBeInTheDocument();
    expect(api.fetchFitnessScores).toHaveBeenCalledTimes(1);
  });

  it("restores a week, combines sports and links through Sunday", async () => {
    renderFitness("?range=30d&week=2026-01-05");
    const workouts = await screen.findByRole("link", { name: /View workouts/ });
    expect(workouts).toHaveAttribute("href", "/activities?view=list&from=2026-01-05&to=2026-01-11");
    expect(screen.getByText("75.00 km")).toBeInTheDocument();
    expect(screen.getByText("4h 30m")).toBeInTheDocument();
    expect(screen.getByText("120 TSS")).toBeInTheDocument();
    expect(await screen.findByText(/Week of .*50 min/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
    expect(location.search).toBe("?range=30d&week=2025-12-29");
    expect(workouts).toHaveAttribute("href", "/activities?view=list&from=2025-12-29&to=2026-01-04");
    expect(screen.getByText(/Week of .*40 min/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(screen.getByText("4-week avg 90")).toBeInTheDocument();
  });

  it("falls back to the latest week and switches volume units with missing swimming data", async () => {
    renderFitness("?range=invalid&week=1999-01-01");
    expect(await screen.findByRole("button", { name: "Next week" })).toBeDisabled();
    expect(datasets(/Weekly time/)[0].data.at(-1)).toBe(3);
    fireEvent.click(screen.getByRole("button", { name: "Distance" }));
    expect(datasets(/Weekly distance/)[0].data.at(-1)).toBe(30);
    expect(datasets(/Weekly distance/)[2].data.at(-1)).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: /Running.*km/ }));
    expect(datasets(/Weekly distance/)[1].hidden).toBe(true);
  });

  it("can retry a failed zones request without losing other panels", async () => {
    vi.mocked(api.fetchFitnessZones).mockRejectedValueOnce(new Error("Network error"));
    renderFitness();
    expect(await screen.findByText(/load training zones/)).toBeInTheDocument();
    expect(screen.getByText("Weekly training")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByRole("img", { name: "Heart rate zones by week" })).toBeInTheDocument();
  });

  it("displays FTP change and a dated chart", async () => {
    renderFitness();
    expect(await screen.findByText(/\+10 W since/)).toBeInTheDocument();
    expect(datasets(/FTP evolution/)[0].data[1].y).toBe(260);
  });

  it("shows a single estimate without drawing a line", async () => {
    vi.mocked(api.fetchFitnessFtp).mockResolvedValue({ ftp: ftp.slice(0, 1) });
    renderFitness();
    expect(await screen.findByText("250 W")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /FTP evolution/ })).not.toBeInTheDocument();
  });

  it("hides empty optional panels", async () => {
    vi.mocked(api.fetchFitnessFtp).mockResolvedValue({ ftp: [] });
    vi.mocked(api.fetchFitnessZones).mockResolvedValue({ weekly_zones: [] });
    renderFitness();
    await screen.findByText("Weekly training");
    expect(screen.queryByText("Cycling FTP")).not.toBeInTheDocument();
    expect(screen.queryByText("Time in zones")).not.toBeInTheDocument();
  });
});
