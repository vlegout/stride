import datetime
import itertools
import uuid

from api.model import Activity, Performance, PerformancePower, Tracepoint
from api.sensors import altitude, heart_rate
from api.utils import (
    DISTANCE_1KM,
    DISTANCE_1MILE,
    DISTANCE_5KM,
    DISTANCE_10KM,
    DISTANCE_FULL_MARATHON,
    DISTANCE_HALF_MARATHON,
    POWER_TIME_TOLERANCE_SECONDS,
)

POWER_TARGETS = (5, 60, 300, 600, 1200, 3600, 7200, 14400)


def effort_details(
    points: list[Tracepoint], start: int, end: int
) -> dict[str, float | None]:
    first, last = points[start], points[end]
    samples = points[start : end + 1]
    hr = [v for p in samples if (v := heart_rate(p.heart_rate)) is not None]
    heights = [h for p in samples if (h := altitude(p.altitude)) is not None]
    return {
        "start": (first.timestamp - points[0].timestamp).total_seconds(),
        "end": (last.timestamp - points[0].timestamp).total_seconds(),
        "start_distance": first.distance,
        "end_distance": last.distance,
        "start_lat": first.lat,
        "start_lon": first.lon,
        "end_lat": last.lat,
        "end_lon": last.lon,
        "heart_rate": round(sum(hr) / len(hr)) if hr else None,
        "ascent": round(sum(max(0, b - a) for a, b in itertools.pairwise(heights)))
        if len(heights) > 1
        else None,
    }


class PerformanceService:
    def calculate_running_performances(
        self, activity: Activity, tracepoints: list[Tracepoint]
    ) -> list[Performance]:
        if not tracepoints:
            return []

        if activity.sport != "running":
            return []

        distances = [
            DISTANCE_1KM,
            DISTANCE_1MILE,
            DISTANCE_5KM,
            DISTANCE_10KM,
            DISTANCE_HALF_MARATHON,
            DISTANCE_FULL_MARATHON,
        ]
        max_distance = tracepoints[-1].distance
        performances = [
            Performance(id=uuid.uuid4(), activity_id=activity.id, distance=d)
            for d in distances
            if max_distance >= d
        ]
        if not performances:
            return []

        best_times = [datetime.timedelta.max] * len(performances)
        n = len(tracepoints)

        for i, perf in enumerate(performances):
            winner = None
            start = 0
            end = 0
            while (
                start < n
                and tracepoints[start].distance <= max_distance - perf.distance
            ):
                while (
                    end < n
                    and tracepoints[end].distance - tracepoints[start].distance
                    < perf.distance
                ):
                    end += 1
                if end < n:
                    time = tracepoints[end].timestamp - tracepoints[start].timestamp
                    if not best_times[i] or time < best_times[i]:
                        best_times[i] = time
                        winner = (start, end)
                start += 1
            if winner is not None:
                perf.effort = effort_details(tracepoints, *winner)

        for perf, t in zip(performances, best_times):
            perf.time = t

        return performances

    def calculate_cycling_performances(
        self, activity: Activity, tracepoints: list[Tracepoint]
    ) -> list[PerformancePower]:
        if not tracepoints:
            return []

        if activity.sport != "cycling":
            return []

        time_periods = []

        for s in range(1, 121):
            time_periods.append(datetime.timedelta(seconds=s))

        for s in range(130, 3601, 10):
            time_periods.append(datetime.timedelta(seconds=s))

        for m in range(61, 241):
            time_periods.append(datetime.timedelta(minutes=m))

        max_time = tracepoints[-1].timestamp - tracepoints[0].timestamp
        performance_powers = [
            PerformancePower(
                id=uuid.uuid4(), activity_id=activity.id, time=t, power=0.0
            )
            for t in time_periods
            if max_time >= t
        ]
        if not performance_powers:
            return []

        period_seconds = [int(p.time.total_seconds()) for p in performance_powers]
        best_powers = [0.0] * len(performance_powers)
        n = len(tracepoints)

        valid_tracepoints = [
            (i, tp) for i, tp in enumerate(tracepoints) if tp.power is not None
        ]

        if not valid_tracepoints:
            return performance_powers

        for period_idx, target_seconds in enumerate(period_seconds):
            if target_seconds == 0:
                continue

            winner = None
            max_power = 0.0

            left = 0
            power_sum = 0.0
            power_count = 0

            for right in range(n):
                right_power = tracepoints[right].power
                if right_power is not None:
                    power_sum += right_power
                    power_count += 1

                while left <= right:
                    time_diff = (
                        tracepoints[right].timestamp - tracepoints[left].timestamp
                    ).total_seconds()
                    if time_diff < target_seconds:
                        break

                    left_power = tracepoints[left].power
                    if left_power is not None:
                        power_sum -= left_power
                        power_count -= 1
                    left += 1

                if power_count > 0:
                    time_diff = (
                        tracepoints[right].timestamp - tracepoints[left].timestamp
                    ).total_seconds()
                    if time_diff >= target_seconds - POWER_TIME_TOLERANCE_SECONDS:
                        avg_power = power_sum / power_count
                        if avg_power > max_power:
                            max_power = avg_power
                            winner = (left, right)

            best_powers[period_idx] = max_power
            if winner is not None and target_seconds in POWER_TARGETS:
                performance_powers[period_idx].effort = effort_details(
                    tracepoints, *winner
                )

        for perf, best_power in zip(performance_powers, best_powers):
            perf.power = best_power

        return performance_powers
