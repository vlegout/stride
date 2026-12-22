import { createTheme, ThemeProvider } from "@mui/material/styles";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateActivity } from "../../src/api";
import ActivityBox from "../../src/components/ActivityBox";
import type { Activity } from "../../src/types";

vi.mock("../../src/api", () => ({ updateActivity: vi.fn() }));

vi.mock("../../src/store", () => ({
  useAuthStore: vi.fn(() => ({ user: { map: "leaflet" } })),
}));

vi.mock("../../src/components/EditActivityModal", () => ({
  default: () => <div data-testid="edit-modal" />,
}));

vi.mock("../../src/components/ActivityLogo", () => ({
  default: () => <div data-testid="activity-logo" />,
}));

const theme = createTheme();

const renderWithProviders = (ui: React.ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ThemeProvider theme={theme}>{ui}</ThemeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const createMockActivity = (overrides: Partial<Activity> = {}): Activity =>
  ({
    id: "123e4567-e89b-12d3-a456-426614174000",
    fit: "test.fit",
    title: "Morning Run",
    description: "",
    sport: "running",
    device: "Garmin",
    race: false,
    start_time: 1700000000,
    timestamp: 1700000000,
    total_timer_time: 3600,
    total_elapsed_time: 3700,
    total_distance: 10000,
    total_ascent: 100,
    avg_speed: 10,
    avg_heart_rate: 150,
    max_heart_rate: 180,
    avg_cadence: 170,
    max_cadence: 190,
    avg_power: null,
    max_power: null,
    np_power: null,
    total_calories: null,
    total_training_effect: null,
    training_stress_score: null,
    intensity_factor: null,
    avg_temperature: null,
    max_temperature: null,
    min_temperature: null,
    pool_length: null,
    num_lengths: null,
    lat: 48.8566,
    lon: 2.3522,
    delta_lat: 0.01,
    delta_lon: 0.01,
    city: "Paris",
    subdivision: null,
    country: "France",
    user_id: "user-1",
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    laps: [],
    performances: [],
    performance_power: [],
    notifications: [],
    tracepoints: [],
    status: "created",
    ...overrides,
  }) as Activity;

describe("ActivityBox", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("saves a self-rating immediately and sends null when tapped again", async () => {
    const activity = createMockActivity();
    vi.mocked(updateActivity).mockResolvedValue({ ...activity, perceived_effort: 2 });
    const view = renderWithProviders(<ActivityBox isDetailed activity={activity} />);
    expect(screen.getByText("Unrated")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2 · Easy" }));
    await waitFor(() => expect(updateActivity).toHaveBeenCalledWith(activity.id, { perceived_effort: 2 }));
    view.unmount();
    renderWithProviders(<ActivityBox isDetailed activity={{ ...activity, perceived_effort: 2 }} />);
    const easy = screen.getByRole("button", { name: "2 · Easy" });
    expect(easy).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(easy);
    await waitFor(() => expect(updateActivity).toHaveBeenLastCalledWith(activity.id, { perceived_effort: null }));
  });

  it("keeps the previous rating and shows a retry message when saving fails", async () => {
    vi.mocked(updateActivity).mockRejectedValueOnce(new Error("offline"));
    renderWithProviders(<ActivityBox isDetailed activity={createMockActivity({ perceived_effort: 3 })} />);
    fireEvent.click(screen.getByRole("button", { name: "1 · Very easy" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/try again/);
    expect(screen.getByRole("button", { name: "3 · Moderate" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows a compact rating for the activity log", () => {
    renderWithProviders(<ActivityBox activity={createMockActivity({ perceived_effort: 5 })} />);
    expect(screen.getByText("5 · Very hard")).toBeVisible();
    expect(screen.queryByRole("group", { name: "Perceived effort" })).toBeNull();
  });

  it("renders descriptions as plain text with line breaks on the detail page", () => {
    const description = "Felt good 🏃\n\n<img src='test'> Second paragraph";
    renderWithProviders(<ActivityBox isDetailed activity={createMockActivity({ description })} />);
    const paragraph = screen.getByText(/Second paragraph/);
    expect(paragraph.textContent).toBe(description);
    expect(paragraph.querySelector("img")).toBeNull();
    expect(paragraph).toHaveStyle({ whiteSpace: "pre-wrap" });
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
  });

  it("keeps the compact activity row free of long descriptions", () => {
    renderWithProviders(<ActivityBox activity={createMockActivity({ description: "Long workout notes" })} />);
    expect(screen.queryByText("Long workout notes")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add description" })).not.toBeInTheDocument();
  });

  it("renders activity title", () => {
    const activity = createMockActivity({ title: "Treadmill 5k" });
    renderWithProviders(<ActivityBox activity={activity} />);
    expect(screen.getByText("Treadmill 5k")).toBeInTheDocument();
  });

  it("does not render map when tracepoints are empty", () => {
    const activity = createMockActivity({ tracepoints: [] });
    renderWithProviders(<ActivityBox activity={activity} />);
    expect(screen.queryByRole("img", { name: "running route" })).not.toBeInTheDocument();
  });

  it("does not render map when tracepoints has only 1 point", () => {
    const activity = createMockActivity({
      tracepoints: [
        {
          lat: 48.85,
          lon: 2.35,
          timestamp: "2024-01-01T00:00:00Z",
          distance: 0,
          heart_rate: 150,
          speed: 10,
          cadence: null,
          power: null,
          altitude: 100,
          temperature: null,
        },
      ],
    });
    renderWithProviders(<ActivityBox activity={activity} />);
    expect(screen.queryByRole("img", { name: "running route" })).not.toBeInTheDocument();
  });

  it("renders map when tracepoints has 2 or more points", () => {
    const activity = createMockActivity({
      tracepoints: [
        {
          lat: 48.85,
          lon: 2.35,
          timestamp: "2024-01-01T00:00:00Z",
          distance: 0,
          heart_rate: 150,
          speed: 10,
          cadence: null,
          power: null,
          altitude: 100,
          temperature: null,
        },
        {
          lat: 48.86,
          lon: 2.36,
          timestamp: "2024-01-01T00:01:00Z",
          distance: 100,
          heart_rate: 155,
          speed: 11,
          cadence: null,
          power: null,
          altitude: 101,
          temperature: null,
        },
      ],
    });
    renderWithProviders(<ActivityBox activity={activity} />);
    expect(screen.getByRole("img", { name: "running route" })).toBeInTheDocument();
  });
});
