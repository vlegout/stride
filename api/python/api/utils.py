import datetime
import math
import os
import random
import string
import uuid

from sqlmodel import Session, select

from api.model import (
    Location,
    Tracepoint,
)

# Training zone percentages - Heart Rate
HR_ZONE_1_MAX_PCT = 0.60  # Recovery zone
HR_ZONE_2_MAX_PCT = 0.70  # Aerobic base zone
HR_ZONE_3_MAX_PCT = 0.80  # Aerobic zone
HR_ZONE_4_MAX_PCT = 0.90  # Lactate threshold zone
HR_ZONE_5_MAX_PCT = 1.00  # VO2 max zone

# Training zone multipliers - Pace (relative to threshold pace)
PACE_ZONE_1_MULTIPLIER = 1.30  # Easy/Recovery (30% slower)
PACE_ZONE_2_MULTIPLIER = 1.20  # Aerobic (20% slower)
PACE_ZONE_3_MULTIPLIER = 1.10  # Marathon (10% slower)
PACE_ZONE_4_MULTIPLIER = 1.00  # Threshold (baseline)
PACE_ZONE_5_MULTIPLIER = 0.90  # VO2 max (10% faster)

# Training zone percentages - Power (relative to FTP)
POWER_ZONE_1_MAX_PCT = 0.55  # Recovery
POWER_ZONE_2_MAX_PCT = 0.75  # Endurance
POWER_ZONE_3_MAX_PCT = 0.90  # Tempo
POWER_ZONE_4_MAX_PCT = 1.05  # Lactate threshold
POWER_ZONE_5_MAX_PCT = 1.20  # VO2 max

# Default zone values for new users
DEFAULT_HR_ZONE_1_MAX = 114.0  # Recovery
DEFAULT_HR_ZONE_2_MAX = 133.0  # Aerobic base
DEFAULT_HR_ZONE_3_MAX = 152.0  # Aerobic
DEFAULT_HR_ZONE_4_MAX = 171.0  # Lactate threshold
DEFAULT_HR_ZONE_5_MAX = 190.0  # VO2 max

DEFAULT_PACE_ZONE_1_MAX = 390.0  # Recovery pace (sec/km)
DEFAULT_PACE_ZONE_2_MAX = 360.0  # Easy pace (sec/km)
DEFAULT_PACE_ZONE_3_MAX = 330.0  # Marathon pace (sec/km)
DEFAULT_PACE_ZONE_4_MAX = 300.0  # Lactate threshold (sec/km)
DEFAULT_PACE_ZONE_5_MAX = 270.0  # VO2 max pace (sec/km)

DEFAULT_POWER_ZONE_1_MAX = 138.0  # Recovery (watts)
DEFAULT_POWER_ZONE_2_MAX = 184.0  # Endurance (watts)
DEFAULT_POWER_ZONE_3_MAX = 230.0  # Tempo (watts)
DEFAULT_POWER_ZONE_4_MAX = 264.0  # Lactate threshold (watts)
DEFAULT_POWER_ZONE_5_MAX = 310.0  # VO2 max (watts)

# Estimation constants
FTP_FROM_MAX_POWER_MULTIPLIER = 0.85  # Estimate FTP as 85% of max power
MAX_HR_SAFETY_CAP = 200  # Cap estimated max HR at 200 bpm
HR_PERCENTILE_95_INDEX = 0.05  # Use 95th percentile (top 5%)
PACE_CONSERVATIVENESS_FACTOR = 1.15  # Add 15% when estimating from short runs
LONG_RUN_MIN_DISTANCE_METERS = 5000  # Minimum distance for "long run" (5km)
THRESHOLD_RUN_MIN_DISTANCE_METERS = 5000  # Min distance for threshold pace (5km)
THRESHOLD_RUN_MAX_DISTANCE_METERS = 15000  # Max distance for threshold pace (15km)
FASTEST_RUNS_PERCENTILE = 0.20  # Use fastest 20% for threshold estimation

# Time periods
ONE_YEAR_IN_DAYS = 365
SECONDS_PER_KM_CONVERSION = 3600

# Geolocation constants
EARTH_RADIUS_METERS = 6371000
METERS_PER_DEGREE = 111139
LOCATION_SEARCH_LAT_DELTA = 0.0045
LOCATION_SEARCH_LON_DELTA_BASE = 0.0045

# Performance tracking distances (meters)
DISTANCE_1KM = 1000
DISTANCE_1MILE = 1609.344
DISTANCE_5KM = 5000
DISTANCE_10KM = 10000
DISTANCE_HALF_MARATHON = 21097.5
DISTANCE_FULL_MARATHON = 42195

# Power performance tracking durations
DURATION_5S = datetime.timedelta(seconds=5)
DURATION_1MIN = datetime.timedelta(seconds=60)
DURATION_5MIN = datetime.timedelta(seconds=300)
DURATION_20MIN = datetime.timedelta(seconds=1200)
DURATION_1HR = datetime.timedelta(seconds=3600)
DURATION_2HR = datetime.timedelta(seconds=7200)
DURATION_4HR = datetime.timedelta(seconds=14400)

# Time zone calculation tolerance
POWER_TIME_TOLERANCE_SECONDS = 1

# API response limits
MAX_TRACEPOINTS_FOR_RESPONSE = 500


def get_lat_lon(points: list[Tracepoint]) -> tuple[float, float]:
    x = y = z = 0.0
    total = 0

    for point in points:
        if point.lat is None or point.lon is None:
            continue
        total += 1
        lon = math.radians(point.lon)
        lat = math.radians(point.lat)

        x += math.cos(lon) * math.cos(lat)
        y += math.cos(lon) * math.sin(lat)
        z += math.sin(lon)

    if not total:
        return 0.0, 0.0

    x = x / total
    y = y / total
    z = z / total

    lon = math.atan2(y, x)
    lat = math.atan2(z, math.sqrt(x * x + y * y))

    lat, lon = map(math.degrees, (lon, lat))

    return lat, lon


def get_delta_lat_lon(lat: float, max_distance: float) -> tuple[float, float]:
    delta_lat = max_distance / EARTH_RADIUS_METERS * (180 / math.pi)
    delta_lon = (
        max_distance
        / (EARTH_RADIUS_METERS * math.cos(math.radians(lat)))
        * (180 / math.pi)
    )

    return (delta_lat, delta_lon)


def get_uuid(filename: str) -> uuid.UUID:
    return uuid.uuid5(uuid.NAMESPACE_DNS, os.path.basename(filename))


def generate_random_string(length: int = 8) -> str:
    return "".join(random.choices(string.ascii_lowercase + string.digits, k=length))


def get_activity_location(
    session: Session, lat: float, lon: float
) -> tuple[str | None, str | None, str | None]:
    lat_delta = LOCATION_SEARCH_LAT_DELTA
    lon_delta = LOCATION_SEARCH_LON_DELTA_BASE / math.cos(math.radians(lat))

    location = session.exec(
        select(Location).where(
            (Location.lat >= lat - lat_delta) & (Location.lat <= lat + lat_delta),
            (Location.lon >= lon - lon_delta) & (Location.lon <= lon + lon_delta),
        )
    ).first()

    if location:
        return location.city, location.subdivision, location.country

    return None, None, None
