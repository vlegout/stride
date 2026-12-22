import type { Activity, Effort, Lap, TracePoint, ZoneSummary } from "../types";
import { clock } from "../utils";

export type Interval = Pick<Effort, "start" | "end" | "start_distance" | "end_distance"> &
  Partial<Pick<Effort, "start_lat" | "start_lon" | "end_lat" | "end_lon">>;
export interface Selection {
  label: string;
  intervals: Interval[];
  metric?: string;
}
export function elapsed(trace: TracePoint[]) {
  const start = Date.parse(trace[0]?.timestamp);
  return trace.map((p) => (Date.parse(p.timestamp) - start) / 1000);
}

// Interpolate only between recorded samples. Clamp the unsampled ends of a trace.
export function interpolate(xs: number[], ys: number[], x: number) {
  const i = xs.findIndex((v) => v >= x);
  if (i < 0) return ys[ys.length - 1] ?? NaN;
  if (i === 0 || xs[i] === x) return ys[i];
  return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
}

interface Split {
  interval: Interval;
  seconds: number;
  hr: number | null;
  elevation: number | null;
  partial: boolean;
}

export function splits(laps: Lap[], activity?: Activity) {
  const trace = activity?.tracepoints ?? [];
  const times = elapsed(trace);
  const distances = trace.map((p) => p.distance);
  const heights = trace.map((p) =>
    p.altitude != null && p.altitude < 10000 && p.altitude !== -500 ? p.altitude : NaN,
  );
  const elevation = (a: number, b: number) => {
    const delta = interpolate(times, heights, b) - interpolate(times, heights, a);
    return Number.isFinite(delta) ? Math.round(delta) : null;
  };
  const ordered = [...laps].sort((a, b) => a.index - b.index);
  let distance = 0;
  const recorded = ordered.map((lap, i): Split => {
    const start = lap.start_time - ordered[0].start_time;
    const end = start + (lap.total_elapsed_time || lap.total_timer_time);
    const start_distance = distance;
    distance += lap.total_distance;
    const partial =
      i > 0 &&
      i === ordered.length - 1 &&
      lap.total_distance < 999 &&
      lap.total_distance > 0 &&
      ordered.slice(0, i).every((l) => Math.abs(l.total_distance - 1000) <= 2);
    return {
      interval: { start, end, start_distance, end_distance: distance },
      seconds: lap.total_timer_time || lap.total_elapsed_time,
      hr: lap.avg_heart_rate || null,
      elevation: elevation(start, end),
      partial,
    };
  });
  const auto: Split[] = [];
  if (
    !activity ||
    times.length < 2 ||
    (distances[distances.length - 1] ?? 0) <= distances[0] ||
    distances.some((d, i) => i > 0 && d < distances[i - 1])
  )
    return { recorded, auto };

  const total = Math.max(activity.total_distance, distances[distances.length - 1] ?? 0);
  const duration = Math.max(activity.total_elapsed_time, times[times.length - 1] ?? 0);
  // Downsampling can omit the exact finish, including the last partial kilometre.
  const distanceAxis = [0, ...distances, total],
    timeAxis = [0, ...times, duration];
  const atDistance = (d: number) => interpolate(distanceAxis, timeAxis, d);
  let start = 0;
  for (let d = 0; d < total; d += 1000) {
    const finish = Math.min(d + 1000, total);
    const end = finish === total ? duration : atDistance(finish);
    let beats = 0,
      measured = 0;
    for (let i = 0; i < times.length - 1; i++) {
      const dt = Math.min(end, times[i + 1]) - Math.max(start, times[i]);
      if (dt > 0 && trace[i].heart_rate > 0) {
        beats += trace[i].heart_rate * dt;
        measured += dt;
      }
    }
    if (end > start)
      auto.push({
        interval: { start, end, start_distance: d, end_distance: finish },
        seconds: end - start,
        hr: measured ? Math.round(beats / measured) : null,
        elevation: elevation(start, end),
        partial: finish - d < 1000,
      });
    start = end;
  }
  return { recorded, auto };
}

export type ZoneMetric = "Heart rate" | "Pace" | "Power";
export function zoneRows(metric: ZoneMetric, zones: ZoneSummary[], trace: TracePoint[]) {
  const times = elapsed(trace);
  const pace = metric === "Pace";
  const rows = zones.map((z, i) => {
    const lower = zones[pace ? i + 1 : i - 1]?.max;
    const open = pace ? z.zone === 1 : metric === "Power" && i > 0 && i === zones.length - 1;
    const upper = open ? undefined : z.max;
    const format = (v: number) => (pace ? clock(v) : Math.floor(v).toString());
    const range =
      upper == null
        ? lower == null
          ? ""
          : `> ${format(lower)}`
        : lower == null
          ? `≤ ${format(upper)}`
          : `${format(pace ? lower : Math.floor(lower) + 1)}–${format(upper)}`;
    return { ...z, range, intervals: [] as Interval[] };
  });
  // Match ZoneService's inclusive upper limits, open-ended top power zone and reversed pace ordering.
  const ordered = pace ? [...rows].reverse() : rows;
  for (let i = 0; i < trace.length - 1; i++) {
    const p = trace[i];
    const value = pace ? (p.speed > 0 ? 3600 / p.speed : null) : metric === "Power" ? p.power : p.heart_rate;
    if (value == null) continue;
    const row =
      ordered.find((r) => value <= r.max) ?? (pace ? rows[0] : metric === "Power" ? rows[rows.length - 1] : undefined);
    if (!row) continue;
    const prev = row.intervals[row.intervals.length - 1];
    const end = times[i + 1],
      end_distance = trace[i + 1].distance;
    if (prev?.end === times[i]) {
      prev.end = end;
      prev.end_distance = end_distance;
    } else row.intervals.push({ start: times[i], end, start_distance: p.distance, end_distance });
  }
  return rows;
}

// A moving window in seconds, independent of the sampling rate and the chart axis.
export function smooth(data: number[], times: number[], seconds: number) {
  if (!seconds || times.length !== data.length) return data;
  let left = 0,
    sum = 0,
    count = 0;
  return times.map((t, i) => {
    if (Number.isFinite(data[i])) {
      sum += data[i];
      count++;
    }
    while (left < i && times[left] < t - seconds) {
      if (Number.isFinite(data[left])) {
        sum -= data[left];
        count--;
      }
      left++;
    }
    return count && Number.isFinite(data[i]) ? sum / count : NaN;
  });
}

export function chartBounds(data: number[], labels: number[], zoom?: number[] | null, pace = false, full = false) {
  const visible = data.filter(
    (v, i) => Number.isFinite(v) && (!zoom || (labels[i] >= zoom[0] && labels[i] <= zoom[1])),
  );
  const values = (visible.length ? visible : data.filter(Number.isFinite)).sort((a, b) => a - b);
  if (!values.length) return { min: 0, max: 1, clipped: false };
  const first = values[0],
    last = values[values.length - 1];
  const trim = full || values.length < 10 ? 0 : Math.max(1, Math.floor(values.length * 0.04));
  const low = values[trim],
    high = values[values.length - 1 - trim];
  const spread = Math.max(high - low, pace ? 20 : 4);
  const lower = Math.max(first, low - spread * 0.5),
    upper = Math.min(last, high + spread * 0.5);
  const padding = Math.max((upper - lower) * 0.1, pace ? 5 : 1);
  const min = Math.floor(pace ? Math.max(0, lower - padding) : lower - padding),
    max = Math.ceil(upper + padding);
  return { min, max, clipped: first < min || last > max };
}
