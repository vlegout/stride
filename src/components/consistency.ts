import { DateTime } from "luxon";
import type { TrainingDay } from "../types";

export type Metric = "duration" | "distance" | "tss";

export interface CalendarDay {
  date: string;
  weekday: number;
  workout: TrainingDay | undefined;
}

const totals = () => ({ duration: 0, distance: 0, tss: 0, count: 0, tss_count: 0 });
export type Totals = ReturnType<typeof totals>;

export function buildCalendar(year: number, today: string, records: TrainingDay[]) {
  const byDate = new Map(records.map((record) => [record.date, record]));
  const total = totals();
  let active = 0;
  let rest = 0;
  let streak = 0;
  let longest = 0;

  // Use UTC for calendar arithmetic only. The API has already assigned local dates.
  const months = Array.from({ length: 12 }, (_, i) => {
    const first = DateTime.utc(year, i + 1, 1);
    const sum = totals();
    const days: CalendarDay[] = [];
    for (let day = 1; day <= (first.daysInMonth ?? 0); day++) {
      const current = first.set({ day });
      const date = current.toFormat("yyyy-MM-dd");
      const workout = date <= today ? byDate.get(date) : undefined;
      days.push({ date, weekday: current.weekday, workout });
      if (!workout) {
        if (date < today) rest++;
        streak = 0;
        continue;
      }
      active++;
      longest = Math.max(longest, ++streak);
      for (const target of [sum, total]) {
        target.duration += workout.duration;
        target.distance += workout.distance;
        target.tss += workout.tss;
        target.tss_count += workout.tss_count;
        target.count += workout.count;
      }
    }
    return { name: first.setLocale("en").toFormat("MMM"), days, sum };
  });
  return { months, total, active, rest, longest };
}
