import datetime
import math
import uuid
from collections.abc import AsyncGenerator, Callable, Generator
from contextlib import asynccontextmanager, contextmanager
from typing import Any, Literal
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
from api.model import Activity, PerceivedEffortFilter, Sport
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
(UTC). Use list_activities to find activities, then get_activity for laps and best \
efforts of one activity, and get_fit_file for a link to its original FIT file."""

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


def _activity(data: dict[str, Any]) -> dict[str, Any]:
    if "start_time" in data:
        data["start_date"] = _iso(data["start_time"])
    return data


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
    totals, and the user's heart rate, pace and power zones.

    Args:
        timezone: IANA timezone used to split years, e.g. "Europe/Paris".
    """
    user_id = _user_id(ctx)
    tz = _timezone(timezone)
    with _session() as session:
        profile = ProfileService(session).get_user_profile(user_id, tz=tz)
        return profile.model_dump(mode="json")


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
            min_duration=None,
            max_duration=None,
            min_tss=None,
            max_tss=None,
            achievements=False,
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
    return data


@_tool("Get activity")
def get_activity(ctx: Context, activity_id: uuid.UUID) -> dict[str, Any]:
    """Get one activity with its laps, best efforts (running: fastest time in
    seconds over standard distances in meters; cycling: best average power in
    watts over standard durations in seconds), achievements, and the user's
    previous bests for the same targets before this activity, for comparison.
    perceived_effort is the user's rating from 1 (very easy) to 5 (very hard),
    or null for an unrated activity.

    Args:
        activity_id: The activity id, as returned by list_activities.
    """
    user_id = _user_id(ctx)
    with _session() as session:
        activity = read_activity(
            activity_id=activity_id, session=session, user_id=user_id
        )
        data = _activity(activity.model_dump(mode="json", exclude=DETAIL_EXCLUDE))
    data["laps"] = [
        lap.model_dump(mode="json", exclude={"id", "activity_id"})
        for lap in sorted(activity.laps, key=lambda lap: lap.index)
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
        activity = session.exec(
            select(Activity).where(
                Activity.id == activity_id,
                Activity.user_id == user_id,
                Activity.status == "created",
            )
        ).first()
    if activity is None:
        raise ToolError("Activity not found")
    try:
        url = get_storage_service().fit_download_url(activity.fit, FIT_URL_EXPIRES_IN)
    except StorageServiceError as e:
        raise ToolError(str(e)) from None
    expires_at = datetime.datetime.now(datetime.UTC) + datetime.timedelta(
        seconds=FIT_URL_EXPIRES_IN
    )
    return {
        "filename": activity.fit,
        "url": url,
        "expires_at": expires_at.isoformat(),
    }


@_tool("Get activity zones")
def get_activity_zones(ctx: Context, activity_id: uuid.UUID) -> dict[str, Any]:
    """Get time spent (seconds) in each heart rate, pace and power zone during
    one activity.

    Args:
        activity_id: The activity id, as returned by list_activities.
    """
    user_id = _user_id(ctx)
    with _session() as session:
        zones = read_activity_zones(
            activity_id=activity_id, session=session, user_id=user_id
        )
        return zones.model_dump(mode="json")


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
    return {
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


@_tool("Get FTP history")
def get_ftp_history(ctx: Context) -> list[dict[str, Any]]:
    """Get the estimated cycling FTP (functional threshold power, watts) over the
    past five years."""
    user_id = _user_id(ctx)
    with _session() as session:
        return get_ftp_data(session, user_id)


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
        return read_weeks(
            session=session,
            user_id=user_id,
            offset=max(0, offset),
            limit=max(1, min(limit, 52)),
        ).model_dump(mode="json")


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
