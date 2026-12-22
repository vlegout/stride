import { DateTime } from "luxon";
import type { LogView } from "./store";
import type { Activity, ActivityTotals } from "./types";

export const sports = ["running", "cycling", "swimming"];
export const sortLabels = {
  start_time: "Date",
  total_distance: "Distance",
  total_timer_time: "Duration",
  avg_speed: "Pace / speed",
  avg_heart_rate: "Avg HR",
  training_stress_score: "TSS",
  avg_power: "Avg power",
  total_ascent: "Ascent",
  total_calories: "Calories",
};
export const ranges = [
  ["distance", "Distance", "km"],
  ["duration", "Duration", "min"],
  ["tss", "Training load", "TSS"],
] as const;
export type UpdateLog = (changes: Record<string, string>, replace?: boolean) => void;

function validDate(value: string | null) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && DateTime.fromISO(value).isValid ? value : "";
}

export function readLog(params: URLSearchParams, preferred: LogView) {
  const viewParam = params.get("view");
  const view = viewParam === "weekly" || viewParam === "calendar" || viewParam === "list" ? viewParam : preferred;
  const sort = params.get("sort") || "";
  const sortBy = Object.keys(sortLabels).includes(sort) ? sort : "start_time";
  const page = Math.max(1, Math.min(1000000, Math.trunc(Number(params.get("page"))) || 1));
  const order: "asc" | "desc" = params.get("order") === "asc" ? "asc" : "desc";
  const sport = params.get("sport") || "";
  const kind = params.get("type");
  const effort = params.get("perceived_effort") ?? "";
  const filters: Record<string, string> = {
    q: (params.get("q") || "").slice(0, 200),
    sport: sports.includes(sport) ? sport : "",
    type: kind === "race" || kind === "training" ? kind : "",
    perceived_effort: /^(?:[1-5]|unrated)$/.test(effort) ? effort : "",
    achievements: params.get("achievements") === "true" ? "true" : "",
    from: validDate(params.get("from")),
    to: validDate(params.get("to")),
  };
  if (filters.from && filters.to && filters.to < filters.from) filters.to = "";
  for (const [key] of ranges) {
    for (const prefix of ["min_", "max_"]) {
      const name = prefix + key;
      const value = params.get(name) || "";
      filters[name] = value.trim() && Number.isFinite(+value) && +value >= 0 ? String(+value) : "";
    }
  }

  const today = DateTime.local().toISODate() || "";
  let anchor = validDate(`${params.get("month")}-01`) || today;
  if (filters.to && anchor > filters.to) anchor = filters.to;
  if (filters.from && anchor < filters.from) anchor = filters.from;
  const month = DateTime.fromISO(anchor).startOf("month");
  const day = validDate(params.get("day"));
  let start = filters.from ? DateTime.fromISO(filters.from) : null;
  let end = filters.to ? DateTime.fromISO(filters.to).plus({ days: 1 }) : null;
  const calendar = view === "calendar";
  if (calendar) {
    const next = month.plus({ months: 1 });
    if (!start || start < month) start = month;
    if (!end || end > next) end = next;
  }
  const query = new URLSearchParams({ summary: "true", limit: calendar ? "100" : view === "weekly" ? "5" : "25" });
  for (const [key, value] of Object.entries(filters)) {
    if (value && !["from", "to", "type"].includes(key)) query.set(key, value);
  }
  if (filters.type) query.set(filters.type, "true");
  if (start) query.set("start", String(start.toSeconds()));
  if (end) query.set("end", String(end.toSeconds()));
  let comparison = "";
  if (start && end && end > start) {
    const previous =
      start.day === 1 && start.plus({ months: 1 }).equals(end)
        ? start.minus({ months: 1 })
        : start.minus({ days: end.diff(start, "days").days });
    query.set("previous_start", String(previous.toSeconds()));
    comparison = `${previous.toFormat("d MMM yyyy")} – ${start.minus({ days: 1 }).toFormat("d MMM yyyy")}`;
  }
  if (!calendar) {
    query.set("page", String(page));
    query.set("preview", "true");
    if (view === "weekly") query.set("week_zone", Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    else {
      query.set("order_by", sortBy);
      query.set("order", order);
    }
  }
  return { filters, view, page, order, sortBy, comparison, month, day, query: query.toString() };
}
export type LogState = ReturnType<typeof readLog>;

export function totals(rows: Activity[]): ActivityTotals {
  return rows.reduce(
    (t, a) => ({
      count: t.count + 1,
      distance: t.distance + a.total_distance,
      duration: t.duration + a.total_timer_time,
      ascent: t.ascent + (a.total_ascent ?? 0),
      tss: t.tss + (a.training_stress_score ?? 0),
    }),
    { count: 0, distance: 0, duration: 0, ascent: 0, tss: 0 },
  );
}

export function groupActivities(rows: Activity[], unit: "week" | "day") {
  const groups = new Map<number, Activity[]>();
  for (const a of rows) {
    const key = DateTime.fromSeconds(a.start_time).startOf(unit).toMillis();
    const group = groups.get(key);
    if (group) group.push(a);
    else groups.set(key, [a]);
  }
  return groups;
}
