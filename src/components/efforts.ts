import { Duration } from "luxon";
import type { Activity, Notification, Performance, PowerPerformance } from "../types";
import { clock, formatSpeed } from "../utils";
import { formatDuration, getOrdinal } from "./activityNotificationUtils";

export const notificationTarget = (n: Notification) => n.distance ?? Duration.fromISO(n.duration ?? "").as("seconds");
export const targetOf = (p: Performance | PowerPerformance) =>
  "distance" in p ? p.distance : Duration.fromISO(p.time).as("seconds");

export function bestEfforts(activity: Activity) {
  return activity.sport === "cycling"
    ? (activity.performance_power ?? []).filter(
        (p) => p.power > 0 && [5, 60, 300, 600, 1200, 3600, 7200, 14400].includes(targetOf(p)),
      )
    : (activity.performances ?? []);
}

export function effortSummary(p: Performance | PowerPerformance, previous?: number, award?: Notification) {
  const target = targetOf(p);
  const running = "distance" in p;
  const value = running ? Duration.fromISO(p.time).as("seconds") : p.power;
  const format = (n: number) => (running ? clock(n) : `${Math.round(n)} W`);
  const label = running
    ? target === 1609.344
      ? "1 mile"
      : target === 21097.5
        ? "Half marathon"
        : target === 42195
          ? "Marathon"
          : `${target / 1000} km`
    : `${formatDuration(p.time)} power`;
  const improvement = previous == null ? null : running ? previous - value : value - previous;
  const rank = award?.rank ?? 1;
  const badge = award
    ? award.type === "best_effort_yearly"
      ? `${getOrdinal(rank)} in ${award.achievement_year}`
      : rank === 1
        ? "Personal best"
        : `${getOrdinal(rank)} all-time`
    : "";
  const change =
    improvement == null
      ? badge
      : improvement === 0
        ? "Matched best"
        : running
          ? clock(Math.abs(improvement)) + (improvement > 0 ? " faster" : " slower")
          : (improvement > 0 ? "+" : "−") +
            Math.abs(improvement).toLocaleString(undefined, { maximumFractionDigits: 1 }) +
            " W";
  const details = p.effort;
  const speed = running
    ? (target * 3.6) / value
    : details
      ? ((details.end_distance - details.start_distance) * 3.6) / target
      : 0;
  const metrics = [
    speed > 0 ? formatSpeed(speed, running ? "running" : "cycling") : "",
    details?.heart_rate && `${details.heart_rate} bpm`,
    details?.ascent != null && `${details.ascent} m ascent`,
    previous != null && `Previous best ${format(previous)}`,
  ].filter(Boolean);
  return { label, result: format(value), change, badge, metrics, improvement };
}
