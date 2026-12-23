import datetime
import uuid
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, field_serializer, field_validator, model_validator
from pydantic import Field as PydanticField
from sqlalchemy import JSON, CheckConstraint
from sqlmodel import Field, Relationship, SQLModel

from api.sensors import Altitude, HeartRate, SummaryHeartRate


class Sport(StrEnum):
    running = "running"
    cycling = "cycling"
    swimming = "swimming"


class UserBase(SQLModel):
    id: str = Field(primary_key=True)
    first_name: str
    last_name: str
    email: str = Field(unique=True)
    google_id: str = Field(unique=True)
    google_picture: str | None = None
    map: str = Field(default="leaflet")
    running_enabled: bool = Field(default=True)
    cycling_enabled: bool = Field(default=True)
    swimming_enabled: bool = Field(default=True)
    created_at: datetime.datetime = Field(
        default_factory=lambda: datetime.datetime.now(datetime.UTC)
    )
    updated_at: datetime.datetime = Field(
        default_factory=lambda: datetime.datetime.now(datetime.UTC)
    )

    @field_validator("map")
    @classmethod
    def validate_map(cls, v):
        if v not in ["leaflet", "openlayers", "mapbox"]:
            raise ValueError("Map must be one of: leaflet, openlayers, mapbox")
        return v


class User(UserBase, table=True):
    activities: list[Activity] = Relationship(back_populates="user")
    zones: list[Zone] = Relationship(back_populates="user")
    ftps: list[Ftp] = Relationship()


class UserPublic(UserBase):
    pass


class UserCreate(BaseModel):
    first_name: str
    last_name: str
    email: str
    google_id: str
    google_picture: str | None = None


class UserUpdate(BaseModel):
    map: str | None = None
    running_enabled: bool | None = None
    cycling_enabled: bool | None = None
    swimming_enabled: bool | None = None

    @field_validator("map")
    @classmethod
    def validate_map(cls, v):
        if v is not None and v not in ["leaflet", "openlayers", "mapbox"]:
            raise ValueError("Map must be one of: leaflet, openlayers, mapbox")
        return v


class ApiTokenBase(SQLModel):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    name: str
    prefix: str
    created_at: datetime.datetime = Field(
        default_factory=lambda: datetime.datetime.now(datetime.UTC)
    )
    last_used_at: datetime.datetime | None = None


class ApiToken(ApiTokenBase, table=True):
    user_id: str = Field(foreign_key="user.id", index=True)
    token_hash: str = Field(unique=True)


class ApiTokenPublic(ApiTokenBase):
    pass


class ApiTokenCreate(BaseModel):
    name: str = PydanticField(min_length=1, max_length=100)


class ApiTokenCreated(ApiTokenPublic):
    token: str


PerceivedEffortFilter = Annotated[int, PydanticField(ge=1, le=5)] | Literal["unrated"]


class ActivityUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    race: bool | None = None
    perceived_effort: int | None = PydanticField(default=None, strict=True, ge=1, le=5)


class ActivityBase(SQLModel):
    id: uuid.UUID = Field(default=None, primary_key=True)

    fit: str

    status: str = Field(default="created")

    title: str
    description: str | None = None

    sport: str
    device: str

    race: bool
    perceived_effort: int | None = Field(default=None, ge=1, le=5)

    start_time: int
    timestamp: int
    total_timer_time: float
    total_elapsed_time: float

    total_distance: float
    total_ascent: float | None = None

    avg_speed: float | None = None

    avg_heart_rate: SummaryHeartRate = None
    max_heart_rate: SummaryHeartRate = None

    avg_cadence: int | None = None
    max_cadence: int | None = None

    avg_power: float | None = None
    max_power: float | None = None
    np_power: float | None = None

    total_calories: float | None = None

    total_training_effect: float | None = None
    training_stress_score: float | None = None
    intensity_factor: float | None = None

    avg_temperature: int | None = None
    max_temperature: int | None = None
    min_temperature: int | None = None

    pool_length: int | None = None
    num_lengths: int | None = None

    lat: float | None = None
    lon: float | None = None
    delta_lat: float | None = None
    delta_lon: float | None = None
    city: str | None = None
    subdivision: str | None = None
    country: str | None = None

    user_id: str | None = Field(foreign_key="user.id", default=None)

    created_at: datetime.datetime = Field(
        default_factory=lambda: datetime.datetime.now(datetime.UTC)
    )
    updated_at: datetime.datetime = Field(
        default_factory=lambda: datetime.datetime.now(datetime.UTC)
    )


class Activity(ActivityBase, table=True):
    __table_args__ = (
        CheckConstraint(
            "perceived_effort BETWEEN 1 AND 5", name="ck_activity_perceived_effort"
        ),
    )

    laps: list[Lap] = Relationship()
    performances: list[Performance] = Relationship()
    performance_power: list[PerformancePower] = Relationship(back_populates="activity")
    notifications: list[Notification] = Relationship(back_populates="activity")
    tracepoints: list[Tracepoint] = Relationship(back_populates="activity")
    zone_paces: list[ActivityZonePace] = Relationship(back_populates="activity")
    zone_powers: list[ActivityZonePower] = Relationship(back_populates="activity")
    zone_heart_rates: list[ActivityZoneHeartRate] = Relationship(
        back_populates="activity"
    )
    user: User = Relationship(back_populates="activities")


class PreviousBest(BaseModel):
    target: float
    value: float


class ActivityPublic(ActivityBase):
    previous_bests: list[PreviousBest] = []
    laps: list[Lap] = []
    performances: list[Performance] = []
    performance_power: list[PerformancePower] = []
    notifications: list[NotificationPublic] = []
    tracepoints: list[Tracepoint] = []

    @field_serializer("tracepoints")
    def serialize_tracepoints(self, tracepoints: list[Tracepoint]):
        return sorted(tracepoints, key=lambda a: a.timestamp)


class ActivityPublicWithoutTracepoints(ActivityBase):
    laps: list[Lap] = []
    performances: list[Performance] = []
    performance_power: list[PerformancePower] = []
    notification_count: int = 0
    route: list[tuple[float, float]] = []


class Pagination(BaseModel):
    page: int = 1
    per_page: int = 10
    total: int = 10


class ActivityTotals(BaseModel):
    count: int
    distance: float
    duration: float
    ascent: float
    tss: float


class ActivityList(BaseModel):
    totals: ActivityTotals | None = None
    previous: ActivityTotals | None = None
    activities: list[ActivityPublic | ActivityPublicWithoutTracepoints] = []
    pagination: Pagination = Pagination()


class LapBase(SQLModel):
    id: uuid.UUID = Field(primary_key=True)
    activity_id: uuid.UUID = Field(foreign_key="activity.id")
    index: int
    start_time: int
    total_elapsed_time: float
    total_timer_time: float
    total_distance: float
    max_speed: float | None = None
    max_heart_rate: HeartRate = None
    avg_heart_rate: HeartRate = None


class Lap(LapBase, table=True):
    activity: Activity = Relationship(back_populates="laps")


class PerformanceBase(SQLModel):
    effort: dict[str, float | None] | None = Field(default=None, sa_type=JSON)
    distance: float
    time: datetime.timedelta | None = None


class Performance(PerformanceBase, table=True):
    id: uuid.UUID = Field(primary_key=True)
    activity_id: uuid.UUID = Field(foreign_key="activity.id")
    activity: Activity = Relationship(back_populates="performances")


class PerformancePowerBase(SQLModel):
    effort: dict[str, float | None] | None = Field(default=None, sa_type=JSON)
    time: datetime.timedelta
    power: float


class PerformancePower(PerformancePowerBase, table=True):
    id: uuid.UUID = Field(primary_key=True)
    activity_id: uuid.UUID = Field(foreign_key="activity.id")
    activity: Activity = Relationship(back_populates="performance_power")


class NotificationBase(SQLModel):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    activity_id: uuid.UUID = Field(foreign_key="activity.id")
    type: str
    distance: float | None = None
    duration: datetime.timedelta | None = None
    power: float | None = None
    achievement_year: int | None = None
    rank: int | None = None
    message: str
    created_at: datetime.datetime = Field(
        default_factory=lambda: datetime.datetime.now(datetime.UTC)
    )

    @model_validator(mode="after")
    def validate_distance_or_duration(self):
        if self.distance is None and self.duration is None:
            raise ValueError("Either distance or duration must be set")
        return self


class Notification(NotificationBase, table=True):
    activity: Activity = Relationship(back_populates="notifications")


class NotificationPublic(NotificationBase):
    pass


class TracepointBase(SQLModel):
    id: uuid.UUID = Field(primary_key=True)
    activity_id: uuid.UUID = Field(foreign_key="activity.id")
    lat: float | None = None
    lon: float | None = None
    timestamp: datetime.datetime
    distance: float
    heart_rate: HeartRate
    speed: float
    cadence: int | None = None
    power: int | None = None
    altitude: Altitude = None
    temperature: int | None = None


class Tracepoint(TracepointBase, table=True):
    activity: Activity = Relationship(back_populates="tracepoints")


class Location(SQLModel, table=True):
    id: uuid.UUID = Field(primary_key=True)
    lat: float
    lon: float
    city: str | None = None
    subdivision: str | None = None
    country: str | None = None


class ActivityZonePaceBase(SQLModel):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    activity_id: uuid.UUID = Field(foreign_key="activity.id")
    zone_id: uuid.UUID = Field(foreign_key="zone.id")
    time_in_zone: float


class ActivityZonePace(ActivityZonePaceBase, table=True):
    activity: Activity = Relationship(back_populates="zone_paces")
    zone: Zone = Relationship()


class ActivityZonePacePublic(ActivityZonePaceBase):
    zone: ZonePublic


class ActivityZonePowerBase(SQLModel):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    activity_id: uuid.UUID = Field(foreign_key="activity.id")
    zone_id: uuid.UUID = Field(foreign_key="zone.id")
    time_in_zone: float


class ActivityZonePower(ActivityZonePowerBase, table=True):
    activity: Activity = Relationship(back_populates="zone_powers")
    zone: Zone = Relationship()


class ActivityZonePowerPublic(ActivityZonePowerBase):
    zone: ZonePublic


class ActivityZoneHeartRateBase(SQLModel):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    activity_id: uuid.UUID = Field(foreign_key="activity.id")
    zone_id: uuid.UUID = Field(foreign_key="zone.id")
    time_in_zone: float


class ActivityZoneHeartRate(ActivityZoneHeartRateBase, table=True):
    activity: Activity = Relationship(back_populates="zone_heart_rates")
    zone: Zone = Relationship()


class ActivityZoneHeartRatePublic(ActivityZoneHeartRateBase):
    zone: ZonePublic


class ZoneBase(SQLModel):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: str = Field(foreign_key="user.id")
    index: int
    type: str = Field(regex="^(heart_rate|pace|power)$")
    max_value: float


class Zone(ZoneBase, table=True):
    user: User = Relationship(back_populates="zones")


class ZonePublic(ZoneBase):
    pass


class FtpBase(SQLModel):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: str = Field(foreign_key="user.id")
    date: datetime.date
    ftp: int


class Ftp(FtpBase, table=True):
    user: User = Relationship(back_populates="ftps")


class FtpPublic(FtpBase):
    pass


class Statistic(BaseModel):
    sport: str
    n_activities: int = 0
    total_distance: float | None = None


class YearsStatistics(BaseModel):
    year: int
    statistics: list[Statistic]


class WeeksStatistics(BaseModel):
    start: datetime.datetime
    week: int
    statistics: list[Statistic]


class TrainingDay(BaseModel):
    date: datetime.date
    count: int = 0
    duration: float = 0
    distance: float = 0
    tss: float = 0
    tss_count: int = 0


class Profile(BaseModel):
    n_activities: int = 0
    run_n_activities: int = 0
    run_total_distance: float = 0.0
    cycling_n_activities: int = 0
    cycling_total_distance: float = 0.0
    swimming_n_activities: int = 0
    swimming_total_distance: float = 0.0
    years: list[YearsStatistics] = []
    zones: list[ZonePublic] = []


class BestPerformanceItem(BaseModel):
    value: float
    activity: ActivityPublicWithoutTracepoints


class RecordPoint(BaseModel):
    start_time: int
    value: float


class BestPerformanceResponse(BaseModel):
    progression: list[RecordPoint] = []
    sport: str
    parameter: str
    performances: list[BestPerformanceItem]


class PowerProfileResponse(BaseModel):
    labels: list[str]
    overall: list[float]
    years: dict[int, list[float]]
    available_years: list[int]


class WeeklyActivitySummary(BaseModel):
    training_stress_score: float | None = None
    id: uuid.UUID
    title: str
    sport: str
    start_time: int
    total_distance: float
    total_timer_time: float
    avg_speed: float | None = None
    avg_heart_rate: SummaryHeartRate = None
    avg_power: float | None = None
    race: bool
    perceived_effort: int | None = None


class WeeklySummary(BaseModel):
    week_start: datetime.datetime
    week_number: int
    year: int
    activities: list[WeeklyActivitySummary]
    total_activities: int
    total_distance: float
    total_time: float
    total_tss: float
    sports_breakdown: dict[
        str, dict[str, float]
    ]  # {sport: {distance: float, time: float, count: int}}


class WeeksResponse(BaseModel):
    weeks: list[WeeklySummary]
    has_more: bool
    next_offset: int


class HeatmapPolyline(BaseModel):
    activity_id: uuid.UUID
    segment: int
    start_time: int
    total_distance: float
    country: str | None
    coordinates: list[tuple[float, float]]
    sport: str


class HeatmapBase(SQLModel):
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: str = Field(foreign_key="user.id", unique=True)
    polylines: list[dict] = Field(default=[], sa_type=JSON)
    activity_count: int = Field(default=0)
    point_count: int = Field(default=0)
    created_at: datetime.datetime = Field(
        default_factory=lambda: datetime.datetime.now(datetime.UTC)
    )
    updated_at: datetime.datetime = Field(
        default_factory=lambda: datetime.datetime.now(datetime.UTC)
    )


class Heatmap(HeatmapBase, table=True):
    user: User = Relationship()


class HeatmapPublic(BaseModel):
    polylines: list[HeatmapPolyline]
    activity_count: int
    point_count: int
    updated_at: datetime.datetime
