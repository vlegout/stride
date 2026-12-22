import datetime
import os
import tempfile
import uuid
from zoneinfo import ZoneInfo

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy import select as sa_select
from sqlalchemy.orm import selectinload
from sqlmodel import Session, col, select
from sqlmodel.sql.expression import SelectOfScalar

from api.dependencies import (
    get_activity_service_dependency,
    get_current_user_id,
    get_session,
    get_week_timezone,
)
from api.model import (
    Activity,
    ActivityList,
    ActivityPublic,
    ActivityPublicWithoutTracepoints,
    ActivityTotals,
    ActivityUpdate,
    ActivityZoneHeartRate,
    ActivityZoneHeartRatePublic,
    ActivityZonePace,
    ActivityZonePacePublic,
    ActivityZonePower,
    ActivityZonePowerPublic,
    Notification,
    Pagination,
    PerceivedEffortFilter,
    Performance,
    PerformancePower,
    PreviousBest,
    Sport,
    Tracepoint,
    Zone,
    ZonePublic,
)
from api.services.activity import ActivityService
from api.services.performance import POWER_TARGETS

router = APIRouter()


def _totals(session: Session, query: SelectOfScalar[Activity]) -> ActivityTotals:
    rows = query.subquery().c
    count, distance, duration, ascent, tss = (
        session.connection()
        .execute(
            sa_select(
                func.count(),
                func.sum(rows.total_distance),
                func.sum(rows.total_timer_time),
                func.sum(rows.total_ascent),
                func.sum(rows.training_stress_score),
            )
        )
        .one()
    )
    return ActivityTotals(
        count=count,
        distance=distance or 0,
        duration=duration or 0,
        ascent=ascent or 0,
        tss=tss or 0,
    )


def _week_page(
    session: Session,
    query: SelectOfScalar[Activity],
    tz: ZoneInfo,
    page: int,
    limit: int,
) -> tuple[SelectOfScalar[Activity], int]:
    # Page by non-empty local weeks, projecting only timestamps for the index.
    times = query.subquery().c.start_time
    weeks = sorted(
        {
            datetime.datetime.fromtimestamp(t, tz).isocalendar()[:2]
            for t in session.exec(select(times))
        },
        reverse=True,
    )
    selected = weeks[(page - 1) * limit : page * limit]
    if not selected:
        return query.limit(0), len(weeks)
    first = datetime.datetime.fromisocalendar(*selected[-1], 1).replace(tzinfo=tz)
    end = datetime.datetime.fromisocalendar(*selected[0], 1).replace(
        tzinfo=tz
    ) + datetime.timedelta(weeks=1)
    return query.where(
        Activity.start_time >= int(first.timestamp()),
        Activity.start_time < int(end.timestamp()),
    ), len(weeks)


def _routes(
    session: Session, ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[tuple[float, float]]]:
    routes: dict[uuid.UUID, list[tuple[float, float]]] = {}
    points = session.exec(
        select(Tracepoint.activity_id, Tracepoint.lon, Tracepoint.lat)
        .where(
            col(Tracepoint.activity_id).in_(ids),
            col(Tracepoint.lon).is_not(None),
            col(Tracepoint.lat).is_not(None),
        )
        .order_by(col(Tracepoint.timestamp))
    )
    for activity_id, lon, lat in points:
        if lon is not None and lat is not None:
            routes.setdefault(activity_id, []).append((lon, lat))
    for key, route in routes.items():
        if len(route) > 80:
            routes[key] = [route[round(i * (len(route) - 1) / 79)] for i in range(80)]
    return routes


@router.get("/activities/", response_model=ActivityList)
def read_activities(
    session: Session = Depends(get_session),
    user_id: str = Depends(get_current_user_id),
    map: bool = Query(default=False),
    limit: int = Query(default=10, ge=1, le=100),
    race: bool | None = Query(default=None),
    sport: str | None = Query(default=None),
    min_distance: float | None = Query(default=None, ge=0),
    max_distance: float | None = Query(default=None, ge=0),
    q: str = Query("", max_length=200),
    start: int | None = Query(None, description="Inclusive start (Unix seconds)"),
    end: int | None = Query(None, description="Exclusive end (Unix seconds)"),
    previous_start: int | None = Query(None),
    min_duration: float | None = Query(None, ge=0, description="Minutes"),
    max_duration: float | None = Query(None, ge=0, description="Minutes"),
    min_tss: float | None = Query(None, ge=0),
    max_tss: float | None = Query(None, ge=0),
    achievements: bool = Query(False),
    training: bool = Query(False, description="Exclude races"),
    perceived_effort: PerceivedEffortFilter | None = None,
    summary: bool = Query(False),
    preview: bool = Query(False),
    week_zone: ZoneInfo | None = Depends(get_week_timezone),
    page: int = Query(default=1, ge=1),
    order: str = Query(default="desc", pattern="^(asc|desc)$"),
    order_by: str = Query(
        default="start_time",
        pattern="^(total_timer_time|avg_heart_rate|total_distance|start_time|avg_speed|avg_power|total_ascent|total_calories|training_stress_score)$",
    ),
):
    query = select(Activity).where(
        Activity.user_id == user_id, Activity.status == "created"
    )
    if race is True:
        query = query.where(Activity.race)
    if sport is not None:
        valid_sports = {s.value for s in Sport}
        sport_list = [s.strip() for s in sport.split(",") if s.strip()]
        invalid = [s for s in sport_list if s not in valid_sports]
        if invalid:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid sport(s): {', '.join(invalid)}",
            )
        if len(sport_list) == 1:
            query = query.where(Activity.sport == sport_list[0])
        elif len(sport_list) > 1:
            query = query.where(col(Activity.sport).in_(sport_list))
    if min_distance is not None:
        query = query.where(Activity.total_distance >= min_distance * 1000)
    if max_distance is not None:
        query = query.where(Activity.total_distance <= max_distance * 1000)

    if training:
        query = query.where(col(Activity.race).is_(False))
    if perceived_effort == "unrated":
        query = query.where(col(Activity.perceived_effort).is_(None))
    elif perceived_effort is not None:
        query = query.where(Activity.perceived_effort == perceived_effort)
    if q.strip():
        query = query.where(
            or_(
                *(
                    col(field).icontains(q.strip(), autoescape=True)
                    for field in (
                        Activity.title,
                        Activity.description,
                        Activity.city,
                        Activity.subdivision,
                        Activity.country,
                    )
                )
            )
        )
    if achievements:
        query = query.where(col(Activity.id).in_(select(Notification.activity_id)))
    if min_duration is not None:
        query = query.where(Activity.total_timer_time >= min_duration * 60)
    if max_duration is not None:
        query = query.where(Activity.total_timer_time <= max_duration * 60)
    if min_tss is not None:
        query = query.where(col(Activity.training_stress_score) >= min_tss)
    if max_tss is not None:
        query = query.where(col(Activity.training_stress_score) <= max_tss)

    previous = None
    if summary and previous_start is not None and start is not None:
        previous = _totals(
            session,
            query.where(
                Activity.start_time >= previous_start, Activity.start_time < start
            ),
        )
    if start is not None:
        query = query.where(Activity.start_time >= start)
    if end is not None:
        query = query.where(Activity.start_time < end)

    totals = _totals(session, query) if summary else None
    if week_zone is not None:
        if map or limit > 10:
            raise HTTPException(
                422, "Weekly pages support up to 10 weeks without full maps"
            )
        query, total = _week_page(session, query, week_zone, page, limit)
    else:
        total = (
            totals.count
            if totals
            else session.exec(select(func.count()).select_from(query.subquery())).one()
        )
        query = query.offset((page - 1) * limit).limit(limit)

    order_column = col(getattr(Activity, order_by))
    # Older imports can store a missing heart rate as 0 or 255.
    order_value = (
        func.nullif(func.nullif(order_column, 255), 0)
        if order_by == "avg_heart_rate"
        else order_column
    )
    ordering = order_value.asc() if order == "asc" else order_value.desc()
    query = query.order_by(ordering.nulls_last(), col(Activity.id))
    activities = session.exec(query).all()

    notification_counts = {}
    if not map:
        activity_ids = [a.id for a in activities]
        notification_count_query = (
            select(col(Notification.activity_id), func.count(col(Notification.id)))
            .where(col(Notification.activity_id).in_(activity_ids))
            .group_by(col(Notification.activity_id))
        )
        notification_count_results = session.exec(notification_count_query).all()
        notification_counts = {
            activity_id: count for activity_id, count in notification_count_results
        }

    activity_models: list[ActivityPublic | ActivityPublicWithoutTracepoints] = []
    if map:
        activity_models = [ActivityPublic.model_validate(a) for a in activities]
    else:
        routes = _routes(session, activity_ids) if preview and activities else {}
        activity_models = [
            ActivityPublicWithoutTracepoints.model_validate(
                {
                    **a.model_dump(),
                    "route": routes.get(a.id, []),
                    "notification_count": notification_counts.get(a.id, 0),
                }
            )
            for a in activities
        ]

    return ActivityList(
        totals=totals,
        previous=previous,
        activities=activity_models,
        pagination=Pagination(
            page=page,
            per_page=limit,
            total=total,
        ),
    )


@router.get("/activities/{activity_id}/", response_model=ActivityPublic)
def read_activity(
    activity_id: uuid.UUID,
    session: Session = Depends(get_session),
    user_id: str = Depends(get_current_user_id),
):
    activity = session.exec(
        select(Activity).where(
            Activity.id == activity_id,
            Activity.user_id == user_id,
            Activity.status == "created",
        )
    ).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Activity not found")
    result = ActivityPublic.model_validate(activity)
    earlier = (
        Activity.user_id == user_id,
        Activity.sport == activity.sport,
        Activity.status == "created",
        Activity.start_time < activity.start_time,
    )
    if activity.sport == "running":
        times = session.exec(
            select(Performance.distance, func.min(col(Performance.time)))
            .join(Activity)
            .where(*earlier, col(Performance.time).is_not(None))
            .group_by(col(Performance.distance))
        )
        result.previous_bests = [
            PreviousBest(target=d, value=t.total_seconds()) for d, t in times if t
        ]
    elif activity.sport == "cycling":
        powers = session.exec(
            select(col(PerformancePower.time), func.max(col(PerformancePower.power)))
            .join(Activity)
            .where(
                *earlier,
                PerformancePower.power > 0,
                col(PerformancePower.time).in_(
                    [datetime.timedelta(seconds=s) for s in POWER_TARGETS]
                ),
            )
            .group_by(col(PerformancePower.time))
        )
        result.previous_bests = [
            PreviousBest(target=t.total_seconds(), value=w) for t, w in powers
        ]
    return result


class ActivityZonesResponse(BaseModel):
    configured: list[ZonePublic] = Field(
        default_factory=list, exclude_if=lambda zones: not zones
    )
    pace: list[ActivityZonePacePublic]
    power: list[ActivityZonePowerPublic]
    heart_rate: list[ActivityZoneHeartRatePublic]


@router.get("/activities/{activity_id}/zones/", response_model=ActivityZonesResponse)
def read_activity_zones(
    activity_id: uuid.UUID,
    session: Session = Depends(get_session),
    user_id: str = Depends(get_current_user_id),
):
    activity = session.exec(
        select(Activity).where(
            Activity.id == activity_id,
            Activity.user_id == user_id,
            Activity.status == "created",
        )
    ).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Activity not found")

    pace_zones = session.exec(
        select(ActivityZonePace)
        .where(ActivityZonePace.activity_id == activity_id)
        .options(selectinload(ActivityZonePace.zone))  # type: ignore
        .join(Zone)
        .order_by(Zone.index)  # type: ignore
    ).all()

    power_zones = session.exec(
        select(ActivityZonePower)
        .where(ActivityZonePower.activity_id == activity_id)
        .options(selectinload(ActivityZonePower.zone))  # type: ignore
        .join(Zone)
        .order_by(Zone.index)  # type: ignore
    ).all()

    heart_rate_zones = session.exec(
        select(ActivityZoneHeartRate)
        .where(ActivityZoneHeartRate.activity_id == activity_id)
        .options(selectinload(ActivityZoneHeartRate.zone))  # type: ignore
        .join(Zone)
        .order_by(Zone.index)  # type: ignore
    ).all()

    configured = session.exec(select(Zone).where(Zone.user_id == user_id)).all()

    return ActivityZonesResponse(
        configured=[ZonePublic.model_validate(zone) for zone in configured],
        pace=[ActivityZonePacePublic.model_validate(zone) for zone in pace_zones],
        power=[ActivityZonePowerPublic.model_validate(zone) for zone in power_zones],
        heart_rate=[
            ActivityZoneHeartRatePublic.model_validate(zone)
            for zone in heart_rate_zones
        ],
    )


@router.post(
    "/activities/", response_model=ActivityPublic, status_code=status.HTTP_201_CREATED
)
def create_activity(
    fit_file: UploadFile = File(...),
    title: str = Form(...),
    race: bool = Form(False),
    description: str = Form(""),
    user_id: str = Depends(get_current_user_id),
    activity_service: ActivityService = Depends(get_activity_service_dependency),
    session: Session = Depends(get_session),
):
    if not fit_file.filename or not fit_file.filename.endswith(".fit"):
        raise HTTPException(status_code=400, detail="File must be a .fit file")

    existing_activity = session.exec(
        select(Activity).where(
            Activity.fit == fit_file.filename,
            Activity.user_id == user_id,
            Activity.status == "created",
        )
    ).first()
    if existing_activity:
        raise HTTPException(
            status_code=409, detail="Activity with this FIT file already exists"
        )

    with tempfile.NamedTemporaryFile(delete=False, suffix=".fit") as temp_file:
        temp_file.write(fit_file.file.read())
        temp_fit_path = temp_file.name

    try:
        activity = activity_service.create_activity(
            user_id=user_id,
            fit_file_path=temp_fit_path,
            fit_filename=fit_file.filename,
            title=title,
            description=description,
            race=race,
        )
        return ActivityPublic.model_validate(activity)

    except Exception as e:  # noqa: BLE001
        session.rollback()
        raise HTTPException(status_code=500, detail=f"Error processing FIT file: {e!s}")
    finally:
        try:
            os.unlink(temp_fit_path)
        except OSError:
            pass


@router.delete("/activities/{activity_id}/", status_code=status.HTTP_204_NO_CONTENT)
def delete_activity(
    activity_id: uuid.UUID,
    session: Session = Depends(get_session),
    user_id: str = Depends(get_current_user_id),
):
    activity = session.exec(
        select(Activity).where(
            Activity.id == activity_id,
            Activity.user_id == user_id,
            Activity.status == "created",
        )
    ).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Activity not found")

    activity.status = "deleted"
    activity.updated_at = datetime.datetime.now(datetime.UTC)
    session.add(activity)
    session.commit()


@router.patch("/activities/{activity_id}/", response_model=ActivityPublic)
def update_activity(
    activity_id: uuid.UUID,
    activity_update: ActivityUpdate,
    session: Session = Depends(get_session),
    user_id: str = Depends(get_current_user_id),
):
    activity = session.exec(
        select(Activity).where(
            Activity.id == activity_id,
            Activity.user_id == user_id,
            Activity.status == "created",
        )
    ).first()
    if not activity:
        raise HTTPException(status_code=404, detail="Activity not found")

    update_data = activity_update.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(activity, field, value)

    activity.updated_at = datetime.datetime.now(datetime.UTC)

    session.add(activity)
    session.commit()
    session.refresh(activity)

    return ActivityPublic.model_validate(activity)
