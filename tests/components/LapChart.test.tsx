import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import LapChart from "../../src/components/LapChart";
import { chartBounds, smooth, splits, zoneRows } from "../../src/components/activityAnalysis";
import { createMockActivity } from "../mocks/apiMocks";

function lap(index: number, total_distance: number, total_timer_time: number) {
  return {
    index,
    start_time: 1000 + index * 300,
    total_distance,
    total_timer_time,
    total_elapsed_time: total_timer_time,
    avg_heart_rate: 130 + index,
    max_heart_rate: 150,
    max_speed: null,
  };
}
const tracepoints = [0, 600, 1400, 2000, 2400].map((distance, i) => ({
  timestamp: new Date(distance * 300).toISOString(),
  distance,
  altitude: distance / 100,
  heart_rate: [120, 120, 155, 130, 130][i],
  speed: [12, 10, 9, 12, 12][i],
  power: null,
  temperature: null,
  cadence: null,
}));
const activity = createMockActivity({ tracepoints, total_distance: 2410, total_elapsed_time: 723, avg_speed: 12 });
const laps = [lap(0, 1000, 295), lap(1, 1000, 305), lap(2, 410, 111)];
afterEach(cleanup);

describe("Splits", () => {
  it("uses only measured time for heart rate and leaves missing elevation unknown", () => {
    const trace = tracepoints.map((p, i) => ({
      ...p,
      heart_rate: i === 1 ? 142 : null,
      altitude: i === 0 ? null : p.altitude,
    }));
    const { auto, recorded } = splits([{ ...laps[0], avg_heart_rate: null }], { ...activity, tracepoints: trace });
    expect(recorded[0].hr).toBeNull();
    expect(auto[0]).toMatchObject({ hr: 142, elevation: null });
    expect(auto[2].hr).toBeNull();
    const [zone] = zoneRows("Heart rate", [{ zone: 1, max: 160, time: 240, percentage: 100 }], trace);
    expect(zone.intervals).toEqual([{ start: 180, end: 420, start_distance: 600, end_distance: 1400 }]);
  });
  it("shows elapsed bounds separately from recorded timer pace", () => {
    const split = splits([{ ...laps[0], total_elapsed_time: 300 }], activity).recorded[0];
    expect(split).toMatchObject({ seconds: 295, interval: { start: 0, end: 300 }, elevation: 10 });
  });
  it("compares whole laps, excluding the quick partial from rankings", () => {
    const select = vi.fn();
    render(<LapChart sport="running" activity={activity} laps={laps} onSelect={select} />);
    expect(screen.getByRole("button", { name: /Fastest/ })).toHaveTextContent("4:55");
    expect(screen.getByRole("button", { name: /Slowest/ })).toHaveTextContent("5:05");
    const partial = screen.getByRole("button", { name: /Partial/ });
    expect(partial).toHaveTextContent("0.41 km");
    fireEvent.click(partial);
    expect(select).toHaveBeenCalledWith({
      label: "Lap 3",
      intervals: [{ start: 600, end: 711, start_distance: 2000, end_distance: 2410 }],
    });
    fireEvent.click(screen.getByRole("button", { name: "1 km" }));
    expect(screen.getByText(/including pauses/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Partial/ }));
    expect(select).toHaveBeenLastCalledWith({
      label: "Kilometre 3",
      intervals: [{ start: 600, end: 723, start_distance: 2000, end_distance: 2410 }],
    });
  });
  it("interpolates distance crossings, weights heart rate by time and includes the unsampled finish", () => {
    const { auto } = splits([], activity);
    expect(auto.map((s) => s.seconds)).toEqual([300, 300, 123]);
    expect(auto.map((s) => s.hr)).toEqual([120, 141, 130]);
    expect(auto.map((s) => s.elevation)).toEqual([10, 10, 4]);
    expect(auto[2].partial).toBe(true);
  });
  it("does not create automatic splits from a stationary or reversing trace", () => {
    expect(splits([], { ...activity, tracepoints: [tracepoints[0], tracepoints[0]] }).auto).toEqual([]);
    expect(splits([], { ...activity, tracepoints: [tracepoints[0], tracepoints[2], tracepoints[1]] }).auto).toEqual([]);
    const { container } = render(<LapChart sport="running" laps={[]} />);
    expect(container.firstChild).toBeNull();
  });
  it("keeps long workouts compact and expands the complete lap list", () => {
    render(<LapChart sport="cycling" laps={Array.from({ length: 25 }, (_, i) => lap(i, 1000, 120))} />);
    const toggle = screen.getByRole("button", { name: "Show all 25 splits" });
    expect(screen.queryByText("25")).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByText("25")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Show fewer splits" }));
    expect(screen.queryByText("25")).toBeNull();
  });
  it("uses km/h for cycling and pace per 100 m for swims, including rest laps", () => {
    const view = render(<LapChart sport="cycling" laps={[lap(0, 1000, 120)]} />);
    expect(screen.getByText(/Average 30.0 km\/h/)).toBeVisible();
    view.rerender(<LapChart sport="swimming" laps={[lap(0, 200, 210), lap(1, 0, 20)]} />);
    expect(screen.getByText("1:45")).toBeVisible();
    expect(screen.getByText("0 m")).toBeInTheDocument();
  });
});

describe("Analysis", () => {
  it("uses a trailing window in seconds without filling missing readings or spanning pauses", () => {
    const data = [10, 20, NaN, 30, 40],
      times = [0, 4, 5, 8, 120];
    expect(smooth(data, times, 0)).toBe(data);
    expect(smooth(data, times, 10)).toEqual([10, 15, NaN, 20, 40]);
    expect(smooth(data, times, 5)).toEqual([10, 15, NaN, 25, 40]);
  });
  it("scales to the visible window, with a way to include extremes", () => {
    const labels = Array.from({ length: 100 }, (_, i) => i);
    const data = labels.map((i) => (i === 0 ? 810 : i < 50 ? 300 : 360));
    expect(chartBounds(data, labels, null, true).clipped).toBe(true);
    expect(chartBounds(data, labels, null, true, true).max).toBeGreaterThan(810);
    expect(chartBounds(data, labels, [10, 20], true)).toEqual({ min: 295, max: 305, clipped: false });
    expect(chartBounds([NaN], [0])).toEqual({ min: 0, max: 1, clipped: false });
  });
  it("keeps disjoint zone intervals and includes values on upper boundaries", () => {
    const zones = [130, 155].map((max, i) => ({ zone: i + 1, time: 60, percentage: 50, max }));
    const [easy, hard] = zoneRows("Heart rate", zones, tracepoints);
    expect(easy.intervals.map((i) => [i.start, i.end])).toEqual([
      [0, 420],
      [600, 720],
    ]);
    expect(hard.range).toBe("131–155");
    expect(hard.intervals).toHaveLength(1);
    expect(zoneRows("Power", zones, tracepoints)[0].intervals).toEqual([]);
  });
  it("keeps the top power zone open-ended", () => {
    const zones = [100, 200].map((max, i) => ({ zone: i + 1, time: 60, percentage: 50, max }));
    const trace = tracepoints.map((p) => ({ ...p, power: 500 }));
    const rows = zoneRows("Power", zones, trace);
    expect(rows.map((r) => r.range)).toEqual(["≤ 100", "> 100"]);
    expect(rows.map((r) => r.intervals.length)).toEqual([0, 1]);
  });
  it("applies reversed pace thresholds and includes slower samples in zone one", () => {
    const zones = [390, 360, 300].map((max, i) => ({ zone: i + 1, time: 60, percentage: 33, max }));
    const rows = zoneRows("Pace", zones, tracepoints);
    expect(rows.map((r) => r.range)).toEqual(["> 6:00", "5:00–6:00", "≤ 5:00"]);
    expect(rows.map((r) => r.intervals.length)).toEqual([1, 1, 2]);
  });
});
