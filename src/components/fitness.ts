import { DateTime } from "luxon";
import type { ActiveElement } from "chart.js";
import { colors } from "../colors";
import type { FitnessScore, Sport } from "../types";

export type ScoreKey = Exclude<keyof FitnessScore, "date">;
export const scoreKeys = ["overall", "running", "cycling", "swimming"] as const;
export const scoreColors = {
  overall: colors.chart.overall,
  running: colors.chart.running,
  cycling: colors.chart.cycling,
  swimming: "#09958a",
};
export const scoreLabels = { overall: "Overall", running: "Running", cycling: "Cycling", swimming: "Swimming" };
export const sportKeys: Sport[] = ["running", "cycling", "swimming"];
export const panel = { p: { xs: 1.75, sm: 2.5 }, borderRadius: 2, minWidth: 0 };
export const row = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, flexWrap: "wrap" };
export const chartHeight = { height: { xs: 190, sm: 220 }, position: "relative", mt: 1.5 };
export const axis = { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 7 } };
export const shortDate = (date: string, long = false) => DateTime.fromISO(date).toFormat(long ? "MMM yy" : "d MMM");
export const fullDate = (date: string) => DateTime.fromISO(date).toFormat("d MMM yyyy");
export function duration(hours: number) {
  const minutes = Math.round(hours * 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export function summary(values: number[]) {
  const current = values[values.length - 1] ?? 0;
  const peak = values.length ? Math.max(...values) : 0;
  const average = values.length ? Math.round(values.reduce((sum, n) => sum + n, 0) / values.length) : 0;
  return { current, peak, average, delta: current - (values[0] ?? 0) };
}

export interface WeekSelection {
  selectedWeek?: string;
  onSelectWeek?: (date: string) => void;
}

export function weeklyOptions(
  dates: string[],
  unit: string,
  format: (v: number) => string,
  onSelect?: WeekSelection["onSelectWeek"],
) {
  return {
    animation: false as const,
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index" as const, axis: "x" as const, intersect: false },
    onClick: (_: unknown, items: ActiveElement[]) => {
      if (items.length) onSelect?.(dates[items[0].index]);
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items: { dataIndex: number }[]) => `Week of ${fullDate(dates[items[0].dataIndex])}`,
          label: (item: { dataset: { label?: string | undefined }; parsed: { y: number | null } }) =>
            `${item.dataset.label} · ${format(item.parsed.y ?? 0)}`,
        },
      },
    },
    scales: {
      x: {
        ...axis,
        stacked: true,
        ticks: { ...axis.ticks, callback: (i: string | number) => shortDate(dates[+i], dates.length > 40) },
      },
      y: {
        stacked: true,
        beginAtZero: true,
        grid: { color: "#edf0f4" },
        ticks: { maxTicksLimit: 5, callback: (v: number | string) => v + unit },
      },
    },
  };
}
