import { Duration } from "luxon";
import type { Notification } from "../types";

export function raceDistanceName(metres: number) {
  if (metres === 1609.344) return "1 mile";
  if (metres === 21097.5) return "Half marathon";
  if (metres === 42195) return "Marathon";
}

export const formatDuration = (duration: string): string => {
  const total = Math.round(Duration.fromISO(duration).as("seconds"));
  if (!Number.isFinite(total)) return duration;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = total % 60;
  return (
    [hours && `${hours}hr`, minutes && `${minutes}min`, seconds && `${seconds}s`].filter(Boolean).join(" ") || "0s"
  );
};

export const getOrdinal = (rank: number | null): string => {
  if (!rank) return "";
  const suffixes = ["th", "st", "nd", "rd"];
  const v = rank % 100;
  return rank + (suffixes[(v - 20) % 10] || suffixes[v] || suffixes[0]);
};

export const getNotificationMessage = (notification: Notification): string => {
  const rank = notification.rank || 1;
  const ordinal = getOrdinal(rank);

  // Distance achievements (running) - have distance and optionally duration
  // Check this first to prioritize running notifications
  if (notification.distance) {
    const distanceLabel = raceDistanceName(notification.distance) ?? `${notification.distance / 1000}km`;
    const timeLabel = notification.duration ? ` in ${formatDuration(notification.duration)}` : "";

    if (notification.type === "best_effort_all_time") {
      if (rank === 1) {
        return `Personal Best ${distanceLabel}${timeLabel}!`;
      }
      return `${ordinal} Best ${distanceLabel}${timeLabel} of All Time!`;
    }

    if (notification.type === "best_effort_yearly" && notification.achievement_year) {
      if (rank === 1) {
        return `Best ${distanceLabel}${timeLabel} of ${notification.achievement_year}!`;
      }
      return `${ordinal} Best ${distanceLabel}${timeLabel} of ${notification.achievement_year}!`;
    }
  }

  // Power achievements (cycling) - have duration and power but no distance
  if (notification.power && notification.duration && !notification.distance) {
    const durationLabel = formatDuration(notification.duration);
    const powerLabel = `${Math.round(notification.power)}W`;

    if (notification.type === "best_effort_all_time") {
      if (rank === 1) {
        return `Personal Best Power ${durationLabel}: ${powerLabel}!`;
      }
      return `${ordinal} Best Power ${durationLabel} of All Time: ${powerLabel}!`;
    }

    if (notification.type === "best_effort_yearly" && notification.achievement_year) {
      if (rank === 1) {
        return `Best Power ${durationLabel} of ${notification.achievement_year}: ${powerLabel}!`;
      }
      return `${ordinal} Best Power ${durationLabel} of ${notification.achievement_year}: ${powerLabel}!`;
    }
  }

  return "";
};
