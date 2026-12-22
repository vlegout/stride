import datetime
from zoneinfo import ZoneInfo

from sqlmodel import Session, col, select, text

from api.model import (
    Activity,
    Profile,
    Sport,
    Statistic,
    TrainingDay,
    YearsStatistics,
    Zone,
    ZonePublic,
)

STATISTICS_START_YEAR = 2013

type YearlyStats = dict[int, dict[str, dict[str, int | float]]]


class ProfileService:
    def __init__(self, session: Session):
        self.session = session

    def training_days(
        self, user_id: str, year: int, tz: ZoneInfo, sport: Sport | None
    ) -> list[TrainingDay]:
        start = datetime.datetime(year, 1, 1, tzinfo=tz)
        stop = start.replace(year=year + 1)
        query = select(
            Activity.start_time,
            Activity.total_timer_time,
            Activity.total_distance,
            Activity.training_stress_score,
        ).where(
            Activity.user_id == user_id,
            Activity.status == "created",
            Activity.start_time >= int(start.timestamp()),
            Activity.start_time < int(stop.timestamp()),
        )
        if sport is not None:
            query = query.where(Activity.sport == sport.value)

        days: dict[datetime.date, TrainingDay] = {}
        for timestamp, duration, distance, tss in self.session.exec(
            query.order_by(col(Activity.start_time))
        ):
            date = datetime.datetime.fromtimestamp(timestamp, tz).date()
            if date not in days:
                days[date] = TrainingDay(date=date)
            day = days[date]
            day.count += 1
            day.duration += duration
            day.distance += distance
            if tss is not None:
                day.tss += tss
                day.tss_count += 1
        return list(days.values())

    def get_user_profile(self, user_id: str, *, tz: ZoneInfo | None = None) -> Profile:
        current_date = datetime.datetime.now(tz)

        overall_stats = self.session.execute(  # ty: ignore[deprecated]
            text("""
                SELECT
                    COUNT(*) as total_activities,
                    COUNT(CASE WHEN sport = 'running' THEN 1 END) as run_activities,
                    COALESCE(SUM(CASE WHEN sport = 'running' THEN total_distance END), 0) as run_distance,
                    COUNT(CASE WHEN sport = 'cycling' THEN 1 END) as cycling_activities,
                    COALESCE(SUM(CASE WHEN sport = 'cycling' THEN total_distance END), 0) as cycling_distance,
                    COUNT(CASE WHEN sport = 'swimming' THEN 1 END) as swimming_activities,
                    COALESCE(SUM(CASE WHEN sport = 'swimming' THEN total_distance END), 0) as swimming_distance
                 FROM activity
                WHERE user_id = :user_id AND status = 'created'
            """).bindparams(user_id=user_id)
        ).one()

        yearly_stats = self.session.execute(  # ty: ignore[deprecated]
            text("""
                SELECT
                    EXTRACT(YEAR FROM TO_TIMESTAMP(start_time)
                        AT TIME ZONE COALESCE(:tz, current_setting('TimeZone'))) as year,
                    sport,
                    COUNT(*) as n_activities,
                    COALESCE(SUM(total_distance), 0) as total_distance
                FROM activity
                WHERE user_id = :user_id AND status = 'created'
                GROUP BY year, sport
                ORDER BY year, sport
            """).bindparams(user_id=user_id, tz=tz.key if tz else None)
        ).all()

        yearly_dict: YearlyStats = {}
        for row in yearly_stats:
            year = int(row[0])
            if year not in yearly_dict:
                yearly_dict[year] = {}
            yearly_dict[year][row[1]] = {
                "n_activities": row[2],
                "total_distance": row[3] or 0,
            }

        years_data = []
        years = set(range(STATISTICS_START_YEAR, current_date.year + 1))
        years.update(year for year in yearly_dict if year < STATISTICS_START_YEAR)
        for year in sorted(years):
            year_data = yearly_dict.get(year, {})
            years_data.append(
                YearsStatistics(
                    year=year,
                    statistics=[
                        Statistic(
                            sport="running",
                            n_activities=int(
                                year_data.get("running", {}).get("n_activities", 0)
                            ),
                            total_distance=year_data.get("running", {}).get(
                                "total_distance", 0.0
                            ),
                        ),
                        Statistic(
                            sport="cycling",
                            n_activities=int(
                                year_data.get("cycling", {}).get("n_activities", 0)
                            ),
                            total_distance=year_data.get("cycling", {}).get(
                                "total_distance", 0.0
                            ),
                        ),
                        Statistic(
                            sport="swimming",
                            n_activities=int(
                                year_data.get("swimming", {}).get("n_activities", 0)
                            ),
                            total_distance=year_data.get("swimming", {}).get(
                                "total_distance", 0.0
                            ),
                        ),
                    ],
                )
            )

        zones = self.session.exec(
            select(Zone)
            .where(Zone.user_id == user_id)
            .order_by(col(Zone.type), col(Zone.index))
        ).all()

        zones_public = [ZonePublic.model_validate(zone) for zone in zones]

        return Profile(
            n_activities=overall_stats[0],
            run_n_activities=overall_stats[1],
            run_total_distance=overall_stats[2] or 0.0,
            cycling_n_activities=overall_stats[3],
            cycling_total_distance=overall_stats[4] or 0.0,
            swimming_n_activities=overall_stats[5],
            swimming_total_distance=overall_stats[6] or 0.0,
            years=years_data,
            zones=zones_public,
        )
