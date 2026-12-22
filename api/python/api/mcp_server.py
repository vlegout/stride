import datetime
import math
import uuid
from collections.abc import AsyncGenerator, Callable, Generator, Sequence
from contextlib import asynccontextmanager, contextmanager
from typing import Any, Literal, get_args
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from mcp.server.mcpserver import Context, MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.server.transport_security import TransportSecuritySettings
from mcp_types import ToolAnnotations
from sqlmodel import Session, select
from starlette.routing import Route
from starlette.types import Receive, Scope, Send

from api.db import engine
from api.dependencies import MCP_PATH, get_timezone
from api.fitness import calculate_fitness_and_weekly_data, get_ftp_data
from api.model import (
    Activity,
    Lap,
    PerceivedEffortFilter,
    Sport,
    Tracepoint,
    ZonePublic,
)
from api.routers.activities import (
    read_activities,
    read_activity,
    read_activity_zones,
)
from api.routers.best import (
    CyclingDistance,
    RunningDistance,
    read_best_performances,
    read_power_profile,
)
from api.routers.weeks import read_weeks
from api.services import get_storage_service
from api.services.exceptions import StorageServiceError
from api.services.performance import POWER_TARGETS
from api.services.profile import ProfileService

INSTRUCTIONS = """Stride holds the user's running, cycling and swimming activities \
recorded from FIT files. Units: distances in meters, durations in seconds, speeds in \
km/h, power in watts, heart rate in beats per minute, ascent in meters. Timestamps \
(start_time, timestamp) are Unix seconds; start_date gives the same moment in ISO 8601 \
(UTC). Paces are written as min:sec per km (running) or per 100 m (swimming). Running \
cadence counts one leg: double it for steps per minute. A null value was not recorded. \
Use list_activities to find activities, then get_activity for laps and best efforts of \
one activity, get_activity_streams for how heart rate, pace, power or altitude changed \
during it, and get_fit_file for a link to its original FIT file."""

LIST_EXCLUDE = {
    "fit",
    "status",
    "user_id",
    "lat",
    "lon",
    "delta_lat",
    "delta_lon",
    "laps",
    "performances",
    "performance_power",
    "route",
    "created_at",
    "updated_at",
}
DETAIL_EXCLUDE = {
    "fit",
    "status",
    "user_id",
    "delta_lat",
    "delta_lon",
    "tracepoints",
    "laps",
    "performances",
    "performance_power",
    "created_at",
    "updated_at",
}

FIT_URL_EXPIRES_IN = 15 * 60

ZONE_TYPES = ("heart_rate", "pace", "power")

type Metric = Literal[
    "heart_rate", "pace", "speed", "power", "cadence", "altitude", "temperature"
]

mcp = MCPServer(name="Stride", instructions=INSTRUCTIONS)


def _user_id(ctx: Context) -> str:
    request = ctx.request_context.request
    user_id = getattr(getattr(request, "state", None), "user_id", None)
    if not user_id:
        raise ToolError("Not authenticated")
    return user_id


@contextmanager
def _session() -> Generator[Session]:
    with Session(engine) as session:
        try:
            yield session
        except HTTPException as e:
            raise ToolError(str(e.detail)) from None


def _iso(timestamp: int) -> str:
    return datetime.datetime.fromtimestamp(timestamp, datetime.UTC).isoformat()


def _heart_rate(value: float | None) -> float | None:
    # FIT files use 255 for a missing heart rate
    return value if value and value < 255 else None


def _clock(seconds: float) -> str:
    minutes, seconds = divmod(round(seconds), 60)
    return f"{minutes}:{seconds:02d}"


def _pace(sport: str, distance: float, seconds: float) -> str | None:
    if distance <= 0 or seconds <= 0:
        return None
    if sport == "running":
        return f"{_clock(seconds / distance * 1000)}/km"
    if sport == "swimming":
        return f"{_clock(seconds / distance * 100)}/100m"
    return None


def _round(data: Any) -> Any:
    if isinstance(data, float):
        return round(data, 2)
    if isinstance(data, dict):
        return {key: _round(value) for key, value in data.items()}
    if isinstance(data, list):
        return [_round(value) for value in data]
    return data


def _activity(data: dict[str, Any]) -> dict[str, Any]:
    data["start_date"] = _iso(data["start_time"])
    for key in ("avg_heart_rate", "max_heart_rate"):
        if key in data:
            data[key] = _heart_rate(data[key])
    pace = _pace(data["sport"], data["total_distance"], data["total_timer_time"])
    if pace:
        data["avg_pace"] = pace
    return data


def _lap(lap: Lap, sport: str, first_start: int) -> dict[str, Any]:
    data = lap.model_dump(mode="json", exclude={"id", "activity_id", "max_speed"})
    data["start"] = lap.start_time - first_start
    data["end"] = data["start"] + (lap.total_elapsed_time or lap.total_timer_time)
    data["avg_speed"] = (
        round(lap.total_distance / lap.total_timer_time * 3.6, 2)
        if lap.total_timer_time > 0
        else None
    )
    pace = _pace(sport, lap.total_distance, lap.total_timer_time)
    if pace:
        data["avg_pace"] = pace
    for key in ("avg_heart_rate", "max_heart_rate"):
        data[key] = _heart_rate(data[key])
    return data


def _zones(zones: Sequence[ZonePublic], type: str) -> dict[uuid.UUID, dict[str, Any]]:
    """Describe the limits of each zone of one type, keyed by zone id."""
    rows = sorted((z for z in zones if z.type == type), key=lambda z: z.index)
    result: dict[uuid.UUID, dict[str, Any]] = {}
    for i, zone in enumerate(rows):
        last = i == len(rows) - 1
        if type == "pace":
            result[zone.id] = {
                "zone": zone.index,
                "slowest": f"{_clock(zone.max_value)}/km" if i else None,
                "fastest": None if last else f"{_clock(rows[i + 1].max_value)}/km",
            }
        else:
            result[zone.id] = {
                "zone": zone.index,
                "min": math.floor(rows[i - 1].max_value) + 1 if i else None,
                "max": None
                if last and i and type == "power"
                else math.floor(zone.max_value),
            }
    return result


def _own_activity(session: Session, user_id: str, activity_id: uuid.UUID) -> Activity:
    activity = session.exec(
        select(Activity).where(
            Activity.id == activity_id,
            Activity.user_id == user_id,
            Activity.status == "created",
        )
    ).first()
    if activity is None:
        raise ToolError("Activity not found")
    return activity


def _date(value: str | None) -> str | None:
    if value is None:
        return None
    try:
        return datetime.date.fromisoformat(value).isoformat()
    except ValueError:
        raise ToolError(f"Invalid date: {value}") from None


def _timestamp(value: str | None, tz: ZoneInfo | None) -> int | None:
    if value is None:
        return None
    try:
        parsed = datetime.datetime.fromisoformat(value)
    except ValueError:
        raise ToolError(f"Invalid date: {value}") from None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=tz or datetime.UTC)
    return int(parsed.timestamp())


def _timezone(timezone: str | None) -> ZoneInfo | None:
    try:
        return get_timezone(timezone)
    except HTTPException:
        raise ToolError(f"Invalid timezone: {timezone}") from None


def _tool(title: str) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    return mcp.tool(
        annotations=ToolAnnotations(
            title=title, read_only_hint=True, open_world_hint=False
        )
    )


@_tool("Get profile")
def get_profile(ctx: Context, timezone: str | None = None) -> dict[str, Any]:
    """Get overall statistics: activity counts and distances per sport, yearly
    totals, and the limits of the user's heart rate (bpm), pace and power (watts)
    zones. A null limit means the zone is open-ended.

    Args:
        timezone: IANA timezone used to split years, e.g. "Europe/Paris".
    """
    user_id = _user_id(ctx)
    tz = _timezone(timezone)
    with _session() as session:
        profile = ProfileService(session).get_user_profile(user_id, tz=tz)
    data = profile.model_dump(mode="json")
    data["zones"] = {
        type: list(_zones(profile.zones, type).values()) for type in ZONE_TYPES
    }
    return data


@_tool("List activities")
def list_activities(
    ctx: Context,
    sport: Literal["running", "cycling", "swimming"] | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    search: str = "",
    races_only: bool = False,
    perceived_effort: PerceivedEffortFilter | None = None,
    min_distance_km: float | None = None,
    max_distance_km: float | None = None,
    min_duration_minutes: float | None = None,
    max_duration_minutes: float | None = None,
    min_tss: float | None = None,
    max_tss: float | None = None,
    achievements_only: bool = False,
    order_by: Literal[
        "start_time",
        "total_distance",
        "total_timer_time",
        "avg_speed",
        "avg_heart_rate",
        "avg_power",
        "total_ascent",
        "training_stress_score",
    ] = "start_time",
    order: Literal["asc", "desc"] = "desc",
    limit: int = 20,
    page: int = 1,
    timezone: str | None = None,
) -> dict[str, Any]:
    """List activities with filters, newest first by default. Also returns totals
    (count, distance, duration, ascent, training stress) for all matching activities.

    Args:
        sport: Only activities of this sport.
        start_date: Inclusive start, ISO 8601 date or datetime, e.g. "2026-01-01".
        end_date: Exclusive end, ISO 8601 date or datetime.
        search: Text to look for in title, description and location.
        races_only: Only activities marked as races.
        perceived_effort: Self-rating (1 very easy, 2 easy, 3 moderate, 4 hard,
            5 very hard), or "unrated" for activities without a rating.
        min_distance_km: Minimum distance in kilometers.
        max_distance_km: Maximum distance in kilometers.
        min_duration_minutes: Minimum moving time in minutes.
        max_duration_minutes: Maximum moving time in minutes.
        min_tss: Minimum training stress score.
        max_tss: Maximum training stress score.
        achievements_only: Only activities with a personal or yearly best.
        order_by: Field to sort by.
        order: Sort direction.
        limit: Activities per page, 1 to 100.
        page: Page number, starting at 1.
        timezone: IANA timezone for dates without an offset (default UTC).
    """
    user_id = _user_id(ctx)
    tz = _timezone(timezone)
    with _session() as session:
        result = read_activities(
            session=session,
            user_id=user_id,
            map=False,
            limit=max(1, min(limit, 100)),
            race=True if races_only else None,
            sport=sport,
            min_distance=min_distance_km,
            max_distance=max_distance_km,
            q=search,
            start=_timestamp(start_date, tz),
            end=_timestamp(end_date, tz),
            previous_start=None,
            min_duration=min_duration_minutes,
            max_duration=max_duration_minutes,
            min_tss=min_tss,
            max_tss=max_tss,
            achievements=achievements_only,
            training=False,
            perceived_effort=perceived_effort,
            summary=True,
            preview=False,
            week_zone=None,
            page=max(1, page),
            order=order,
            order_by=order_by,
        )
    data = result.model_dump(mode="json")
    data["activities"] = [
        _activity(a.model_dump(mode="json", exclude=LIST_EXCLUDE))
        for a in result.activities
    ]
    data.pop("previous", None)
    return _round(data)


@_tool("Get activity")
def get_activity(ctx: Context, activity_id: uuid.UUID) -> dict[str, Any]:
    """Get one activity with its laps, best efforts (running: fastest time in
    seconds over standard distances in meters; cycling: best average power in
    watts over standard durations in seconds), achievements, and the user's
    previous bests for the same targets before this activity, for comparison.
    perceived_effort is the user's rating from 1 (very easy) to 5 (very hard),
    or null for an unrated activity. The start and end of a lap are seconds since
    the start of the activity, as used by get_activity_streams.

    Args:
        activity_id: The activity id, as returned by list_activities.
    """
    user_id = _user_id(ctx)
    with _session() as session:
        activity = read_activity(
            activity_id=activity_id, session=session, user_id=user_id
        )
        data = _activity(activity.model_dump(mode="json", exclude=DETAIL_EXCLUDE))
    laps = sorted(activity.laps, key=lambda lap: lap.index)
    data["laps"] = [_lap(lap, activity.sport, laps[0].start_time) for lap in laps]
    data["notifications"] = [
        n.model_dump(
            mode="json", exclude={"id", "activity_id", "message", "created_at"}
        )
        for n in activity.notifications
    ]
    data["best_efforts"] = [
        {"distance": p.distance, "time": p.time.total_seconds()}
        for p in sorted(activity.performances, key=lambda p: p.distance)
        if p.time is not None
    ] + [
        {"duration": p.time.total_seconds(), "power": p.power}
        for p in sorted(activity.performance_power, key=lambda p: p.time)
        if p.time.total_seconds() in POWER_TARGETS
    ]
    return data


@_tool("Get activity streams")
def get_activity_streams(
    ctx: Context,
    activity_id: uuid.UUID,
    metrics: list[Metric] | None = None,
    start: float | None = None,
    end: float | None = None,
    max_points: int = 150,
) -> dict[str, Any]:
    """Get how an activity evolved over time, for example to compare intervals.

    Returns parallel lists: elapsed (seconds since the start, pauses included),
    distance (meters), and one list per metric. Each point averages the samples
    from its elapsed time to the next one. Metrics that were not recorded are left
    out. Units: pace in min:sec per km, speed in km/h, power in watts, altitude in
    meters, temperature in degrees Celsius. At most 500 samples are stored per
    activity, so very short efforts may not be visible.

    Args:
        activity_id: The activity id, as returned by list_activities.
        metrics: Metrics to return. By default all recorded ones, with pace for
            running and speed for other sports.
        start: Only samples from this elapsed time in seconds, e.g. a lap start.
        end: Only samples before this elapsed time in seconds, e.g. a lap end.
        max_points: Maximum number of points, 10 to 500.
    """
    user_id = _user_id(ctx)
    with _session() as session:
        activity = _own_activity(session, user_id, activity_id)
        sport = activity.sport
        trace = sorted(activity.tracepoints, key=lambda p: p.timestamp)
    samples = [
        (seconds, p)
        for p in trace
        if (seconds := (p.timestamp - trace[0].timestamp).total_seconds())
        >= (start or 0)
        and (end is None or seconds < end)
    ]
    size = math.ceil(len(samples) / max(10, min(max_points, 500))) or 1
    buckets = [samples[i : i + size] for i in range(0, len(samples), size)]
    if metrics is None:
        skipped = "speed" if sport == "running" else "pace"
        metrics = [m for m in get_args(Metric.__value__) if m != skipped]

    data: dict[str, Any] = {
        "sport": sport,
        "elapsed": [bucket[0][0] for bucket in buckets],
        "distance": [round(bucket[0][1].distance) for bucket in buckets],
    }
    for metric in metrics:
        values = [_average(metric, [p for _, p in bucket]) for bucket in buckets]
        if any(values):
            data[metric] = values
    return data


def _average(metric: Metric, points: list[Tracepoint]) -> float | str | None:
    field = "speed" if metric == "pace" else metric
    values = [v for p in points if (v := getattr(p, field)) is not None]
    if metric == "heart_rate":
        values = [v for v in values if _heart_rate(v)]
    elif metric == "cadence":
        values = [v for v in values if v < 255]
    elif metric == "altitude":
        # -500 and values above 10000 m come from missing altitudes
        values = [v for v in values if -500 < v < 10000]
    if not values:
        return None
    mean = sum(values) / len(values)
    if metric == "pace":
        return _clock(3600 / mean) if mean >= 1 else None
    return round(mean, 1) if metric in ("speed", "altitude") else round(mean)


@_tool("Get FIT file")
def get_fit_file(ctx: Context, activity_id: uuid.UUID) -> dict[str, Any]:
    """Get a link to download the original FIT file of one activity, as recorded
    by the device. The link is valid for 15 minutes and needs no authentication;
    give it to the user or fetch it, for example with curl -o.

    Args:
        activity_id: The activity id, as returned by list_activities.
    """
    user_id = _user_id(ctx)
    with _session() as session:
        filename = _own_activity(session, user_id, activity_id).fit
    try:
        url = get_storage_service().fit_download_url(filename, FIT_URL_EXPIRES_IN)
    except StorageServiceError as e:
        raise ToolError(str(e)) from None
    expires_at = datetime.datetime.now(datetime.UTC) + datetime.timedelta(
        seconds=FIT_URL_EXPIRES_IN
    )
    return {
        "filename": filename,
        "url": url,
        "expires_at": expires_at.isoformat(),
    }


@_tool("Get activity zones")
def get_activity_zones(ctx: Context, activity_id: uuid.UUID) -> dict[str, Any]:
    """Get time spent (seconds) in each heart rate (bpm), pace and power (watts)
    zone during one activity, with the limits of each zone. A null limit means the
    zone is open-ended; an empty list means the metric was not recorded.

    Args:
        activity_id: The activity id, as returned by list_activities.
    """
    user_id = _user_id(ctx)
    with _session() as session:
        zones = read_activity_zones(
            activity_id=activity_id, session=session, user_id=user_id
        )
    result: dict[str, Any] = {}
    for type, rows in (
        ("heart_rate", zones.heart_rate),
        ("pace", zones.pace),
        ("power", zones.power),
    ):
        times = {row.zone_id: row.time_in_zone for row in rows}
        result[type] = [
            {**zone, "time_in_zone": round(times.get(zone_id, 0))}
            for zone_id, zone in _zones(zones.configured, type).items()
            if times
        ]
    return result


@_tool("Get best performances")
def get_best_performances(
    ctx: Context,
    sport: Literal["running", "cycling"],
    target: str,
    year: int | None = None,
) -> dict[str, Any]:
    """Get the best performances and record progression for a target.

    Running targets are distances in km: "1", "5", "10", "21.098", "42.195", or
    "longest"; values are times in seconds. Cycling targets are durations in
    minutes: "1", "5", "10", "20", "60", "120", "240", or "longest"; values are
    average power in watts. "longest" ranks activities by distance in meters.

    Args:
        sport: "running" or "cycling".
        target: Distance (running) or duration (cycling), see above.
        year: Only activities from this calendar year.
    """
    user_id = _user_id(ctx)
    try:
        distance = CyclingDistance(target) if sport == "cycling" else None
        time = RunningDistance(target) if sport == "running" else None
    except ValueError:
        raise ToolError(f"Invalid target for {sport}: {target}") from None
    with _session() as session:
        best = read_best_performances(
            sport=Sport(sport),
            distance=distance,
            time=time,
            year=year,
            session=session,
            user_id=user_id,
        )
    data = best.model_dump(mode="json")
    data["performances"] = [
        {
            "value": item.value,
            "activity": _activity(
                item.activity.model_dump(mode="json", exclude=LIST_EXCLUDE)
            ),
        }
        for item in best.performances
    ]
    data["progression"] = [
        {"date": _iso(point.start_time), "value": point.value}
        for point in best.progression
    ]
    return data


@_tool("Get power profile")
def get_power_profile(ctx: Context) -> dict[str, Any]:
    """Get the cycling power profile: best average power in watts over durations
    from 5 seconds to several hours, overall and per year."""
    user_id = _user_id(ctx)
    with _session() as session:
        return read_power_profile(session=session, user_id=user_id).model_dump(
            mode="json"
        )


@_tool("Get fitness")
def get_fitness(
    ctx: Context, days: int = 90, timezone: str | None = None
) -> dict[str, Any]:
    """Get the daily fitness score (0 to 200, overall and per sport, built from
    the training load of the previous 42 days) and weekly training stress,
    distance (km) and time (hours) per sport.

    Args:
        days: Number of most recent days to return, 1 to 1825.
        timezone: IANA timezone used to split days and weeks.
    """
    user_id = _user_id(ctx)
    tz = _timezone(timezone)
    days = max(1, min(days, 1825))
    weeks = math.ceil(days / 7)
    with _session() as session:
        data = calculate_fitness_and_weekly_data(session, user_id, tz=tz)
    return _round(
        {
            "scores": data["scores"][-days:],
            **{
                key: data[key][-weeks:]
                for key in (
                    "weekly_tss",
                    "weekly_running",
                    "weekly_cycling",
                    "weekly_swimming",
                )
            },
        }
    )


@_tool("Get FTP history")
def get_ftp_history(
    ctx: Context, start_date: str | None = None, end_date: str | None = None
) -> list[dict[str, Any]]:
    """Get changes of the estimated cycling FTP (functional threshold power, watts)
    over the past five years, oldest first. Each value applies until the next
    entry; the last one is the FTP at the end of the period.

    Args:
        start_date: Only from this date, e.g. "2026-01-01". The first entry is then
            the FTP already in effect on that date, if there is one.
        end_date: Only up to and including this date.
    """
    user_id = _user_id(ctx)
    start, end = _date(start_date), _date(end_date)
    with _session() as session:
        records = get_ftp_data(session, user_id)
    changes: list[dict[str, Any]] = []
    for record in records:
        if end and record["date"] > end:
            break
        if changes and changes[-1]["ftp"] == record["ftp"]:
            continue
        if start and record["date"] <= start:
            changes.clear()
        changes.append(record)
    return changes


@_tool("Get weekly summaries")
def get_weekly_summaries(
    ctx: Context, offset: int = 0, limit: int = 5
) -> dict[str, Any]:
    """Get week-by-week summaries, most recent first: activities of each week and
    totals per sport.

    Args:
        offset: Number of weeks to skip, for paging (use next_offset).
        limit: Number of weeks, 1 to 52.
    """
    user_id = _user_id(ctx)
    with _session() as session:
        data = read_weeks(
            session=session,
            user_id=user_id,
            offset=max(0, offset),
            limit=max(1, min(limit, 52)),
        ).model_dump(mode="json")
    for week in data["weeks"]:
        week["activities"] = [_activity(a) for a in week["activities"]]
    return _round(data)


class _MCPEndpoint:
    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        await mcp.session_manager.asgi_app(scope, receive, send)


mcp_route = Route(MCP_PATH, endpoint=_MCPEndpoint())


@asynccontextmanager
async def mcp_lifespan() -> AsyncGenerator[None]:
    mcp.streamable_http_app(
        streamable_http_path=MCP_PATH,
        stateless_http=True,
        json_response=True,
        transport_security=TransportSecuritySettings(
            enable_dns_rebinding_protection=False
        ),
    )
    async with mcp.session_manager.run():
        yield
