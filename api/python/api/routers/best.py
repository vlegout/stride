import datetime
from enum import StrEnum

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.orm import Mapped
from sqlmodel import Session, col, select

from api.dependencies import get_current_user_id, get_session
from api.model import (
    Activity,
    ActivityPublicWithoutTracepoints,
    BestPerformanceItem,
    BestPerformanceResponse,
    Performance,
    PerformancePower,
    PowerProfileResponse,
    RecordPoint,
    Sport,
)

router = APIRouter()


class CyclingDistance(StrEnum):
    one_minute = "1"
    five_minutes = "5"
    ten_minutes = "10"
    twenty_minutes = "20"
    one_hour = "60"
    two_hours = "120"
    four_hours = "240"
    longest = "longest"


class RunningDistance(StrEnum):
    one_km = "1"
    five_km = "5"
    ten_km = "10"
    half_marathon = "21.098"
    full_marathon = "42.195"
    longest = "longest"


@router.get("/best/", response_model=BestPerformanceResponse)
def read_best_performances(
    sport: Sport,
    distance: CyclingDistance | None = None,
    time: RunningDistance | None = None,
    year: int | None = Query(None, ge=1, le=9998),
    session: Session = Depends(get_session),
    user_id: str = Depends(get_current_user_id),
):
    # Validate parameters based on sport
    if sport == Sport.cycling:
        if distance is None:
            raise HTTPException(
                status_code=400, detail="Distance parameter required for cycling"
            )
        if time is not None:
            raise HTTPException(
                status_code=400, detail="Time parameter not valid for cycling"
            )
    elif sport == Sport.running:
        if time is None:
            raise HTTPException(
                status_code=400, detail="Time parameter required for running"
            )
        if distance is not None:
            raise HTTPException(
                status_code=400, detail="Distance parameter not valid for running"
            )
    else:
        raise HTTPException(status_code=400, detail="Unsupported sport")

    filters = [
        col(Activity.user_id) == user_id,
        col(Activity.status) == "created",
        col(Activity.sport) == sport.value,
    ]
    if year is not None:
        filters.extend(
            [
                col(Activity.start_time)
                >= int(datetime.datetime(year, 1, 1).timestamp()),
                col(Activity.start_time)
                < int(datetime.datetime(year + 1, 1, 1).timestamp()),
            ]
        )

    # Use the same activity set for the leaderboard and the full record history.
    metric: Mapped[float | datetime.timedelta | None]
    if distance == CyclingDistance.longest or time == RunningDistance.longest:
        parameter = "longest"
        metric = col(Activity.total_distance)
        filters.append(metric > 0)
    elif sport == Sport.cycling:
        assert distance is not None
        parameter = distance.value
        metric = col(PerformancePower.power)
        filters.extend(
            [
                col(PerformancePower.activity_id) == col(Activity.id),
                col(PerformancePower.time)
                == datetime.timedelta(minutes=int(parameter)),
                metric > 0,
            ]
        )
    else:
        assert time is not None
        parameter = time.value
        metric = col(Performance.time)
        target = (
            21097.5
            if time == RunningDistance.half_marathon
            else float(parameter) * 1000
        )
        filters.extend(
            [
                col(Performance.activity_id) == col(Activity.id),
                col(Performance.distance) == target,
                metric.is_not(None),
            ]
        )

    faster = sport == Sport.running and parameter != "longest"
    ordering = metric.asc() if faster else metric.desc()
    ranked = (
        select(Activity, metric)
        .where(*filters)
        .order_by(ordering, col(Activity.start_time).desc(), col(Activity.id))
        .limit(10)
    )
    performances = [
        BestPerformanceItem(
            value=raw.total_seconds() if isinstance(raw, datetime.timedelta) else raw,
            activity=ActivityPublicWithoutTracepoints.model_validate(
                activity.model_dump()
            ),
        )
        for activity, raw in session.exec(ranked)
        if raw is not None
    ]

    progression: list[RecordPoint] = []
    history = (
        select(Activity.start_time, metric)
        .where(*filters)
        .order_by(col(Activity.start_time), col(Activity.id))
    )
    for start, raw in session.exec(history):
        if raw is None:
            continue
        value = raw.total_seconds() if isinstance(raw, datetime.timedelta) else raw
        if not progression or (
            value < progression[-1].value if faster else value > progression[-1].value
        ):
            progression.append(RecordPoint(start_time=start, value=value))

    return BestPerformanceResponse(
        progression=progression,
        sport=sport.value,
        parameter=parameter,
        performances=performances,
    )


@router.get("/best/power-profile/", response_model=PowerProfileResponse)
def read_power_profile(
    session: Session = Depends(get_session),
    user_id: str = Depends(get_current_user_id),
):
    # Define time periods for power profile
    time_periods = [
        (datetime.timedelta(seconds=5), "5s"),
        (datetime.timedelta(seconds=15), "15s"),
        (datetime.timedelta(seconds=30), "30s"),
        (datetime.timedelta(minutes=1), "1min"),
        (datetime.timedelta(minutes=2), "2min"),
        (datetime.timedelta(minutes=5), "5min"),
        (datetime.timedelta(minutes=10), "10min"),
        (datetime.timedelta(minutes=20), "20min"),
        (datetime.timedelta(minutes=30), "30min"),
        (datetime.timedelta(minutes=60), "1h"),
        (datetime.timedelta(minutes=90), "1h30"),
        (datetime.timedelta(minutes=120), "2h"),
    ]

    labels = [label for _, label in time_periods]

    time_values = [t for t, _ in time_periods]

    # Single query to get max power per time period, both overall and by year
    query = """
        SELECT
            pp.time,
            MAX(pp.power) as max_power,
            EXTRACT(YEAR FROM to_timestamp(a.start_time))::int as year
        FROM performancepower pp
        JOIN activity a ON pp.activity_id = a.id
        WHERE a.user_id = :user_id
        AND a.status = 'created'
        AND pp.time = ANY(:time_values)
        GROUP BY pp.time, year
        ORDER BY year DESC, pp.time
    """
    results = session.execute(  # ty: ignore[deprecated]
        text(query).bindparams(user_id=user_id, time_values=time_values)
    ).all()

    # Build lookup: (time, year) -> power, and (time, None) -> overall max
    power_by_time_year: dict[tuple[datetime.timedelta, int | None], float] = {}
    available_years_set: set[int] = set()
    for row in results:
        time_val, power, year = row
        available_years_set.add(year)
        key = (time_val, year)
        power_by_time_year[key] = float(power) if power else 0.0
        # Track overall max
        overall_key = (time_val, None)
        if overall_key not in power_by_time_year:
            power_by_time_year[overall_key] = 0.0
        power_by_time_year[overall_key] = max(
            power_by_time_year[overall_key], float(power) if power else 0.0
        )

    available_years = sorted(available_years_set, reverse=True)

    # Build overall powers list
    overall_powers = [power_by_time_year.get((t, None), 0.0) for t, _ in time_periods]

    # Build years data
    years_data: dict[int, list[float]] = {}
    for year in available_years:
        years_data[year] = [
            power_by_time_year.get((t, year), 0.0) for t, _ in time_periods
        ]

    return PowerProfileResponse(
        labels=labels,
        overall=overall_powers,
        years=years_data,
        available_years=available_years,
    )
