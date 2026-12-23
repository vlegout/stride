import datetime
import math
import uuid
from collections.abc import Iterable
from itertools import groupby

from shapely.geometry import LineString
from sqlalchemy import select as sa_select
from sqlalchemy.dialects.postgresql import insert
from sqlmodel import Session, col, select

from api.model import Activity, Heatmap, HeatmapPolyline, HeatmapPublic, Tracepoint

SIMPLIFICATION_TOLERANCE = 0.0001  # ~11 meters at equator
MAX_GAP_SECONDS = 120
MAX_SPEED_MPS = 45  # Allow fast descents, but reject GPS jumps.
type Position = tuple[float, float]
type Sample = tuple[datetime.datetime, float | None, float | None]


def _segments(samples: Iterable[Sample]) -> list[list[Position]]:
    segments: list[list[Position]] = []
    points: list[Position] = []
    previous = None

    def flush() -> None:
        if len(points) >= 2:
            line = LineString(points).simplify(
                SIMPLIFICATION_TOLERANCE, preserve_topology=False
            )
            segments.append([(y, x) for y, x in line.coords])
        points.clear()

    for timestamp, lat, lon in samples:
        if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            flush()
            continue
        if points and previous is not None:
            seconds = (timestamp - previous).total_seconds()
            y, x = points[-1]
            metres = 111320 * math.hypot(
                lat - y, (lon - x) * math.cos(math.radians(lat))
            )
            if seconds > MAX_GAP_SECONDS or metres > max(100, seconds * MAX_SPEED_MPS):
                flush()
        if not points or points[-1] != (lat, lon):
            points.append((lat, lon))
        previous = timestamp
    flush()
    return segments


class HeatmapService:
    def __init__(self, session: Session):
        self.session = session

    def get_heatmap(self, user_id: str) -> HeatmapPublic:
        return self._build(user_id, refresh=False)

    def compute_heatmap(self, user_id: str) -> HeatmapPublic:
        """Force a full rebuild for the update-heatmap CLI command."""
        return self._build(user_id, refresh=True)

    def _build(self, user_id: str, *, refresh: bool) -> HeatmapPublic:
        saved = self.session.exec(
            select(Heatmap).where(Heatmap.user_id == user_id)
        ).first()
        # Old cache rows had no activity IDs. Rebuild them on first access.
        cached = (
            {
                entry["activity_id"]: entry
                for entry in saved.polylines
                if "activity_id" in entry and "segments" in entry
            }
            if saved and not refresh
            else {}
        )
        activities = (
            self.session.connection()
            .execute(
                sa_select(
                    col(Activity.id),
                    col(Activity.updated_at),
                    col(Activity.sport),
                    col(Activity.start_time),
                    col(Activity.total_distance),
                    col(Activity.country),
                )
                .where(
                    col(Activity.user_id) == user_id,
                    col(Activity.status) == "created",
                    col(Activity.sport).in_(["running", "cycling"]),
                    col(Activity.lat).isnot(None),
                )
                .order_by(col(Activity.start_time).desc(), col(Activity.id))
            )
            .all()
        )
        entries: dict[uuid.UUID, dict] = {}
        missing = []
        for activity in activities:
            key = str(activity.id)
            revision = activity.updated_at.isoformat()
            entry = cached.get(key)
            if entry is None or entry["revision"] != revision:
                entry = {"activity_id": key, "revision": revision, "segments": []}
                missing.append(activity.id)
            entries[activity.id] = entry

        if missing:
            # Stream only the columns needed for simplification, one activity at a time.
            query = (
                select(
                    Tracepoint.activity_id,
                    Tracepoint.timestamp,
                    Tracepoint.lat,
                    Tracepoint.lon,
                )
                .where(col(Tracepoint.activity_id).in_(missing))
                .order_by(
                    col(Tracepoint.activity_id),
                    col(Tracepoint.timestamp),
                    col(Tracepoint.id),
                )
                .execution_options(yield_per=4096)
            )
            for activity_id, rows in groupby(
                self.session.exec(query), key=lambda row: row[0]
            ):
                entries[activity_id]["segments"] = _segments(
                    (t, lat, lon) for _, t, lat, lon in rows
                )

        lines = [
            HeatmapPolyline(
                activity_id=a.id,
                start_time=a.start_time,
                total_distance=a.total_distance,
                country=a.country,
                sport=a.sport,
                segment=i,
                coordinates=coords,
            )
            for a in activities
            for i, coords in enumerate(entries[a.id]["segments"])
        ]
        activity_count = sum(bool(entry["segments"]) for entry in entries.values())
        point_count = sum(len(line.coordinates) for line in lines)
        if (
            saved
            and not refresh
            and not missing
            and len(entries) == len(saved.polylines)
        ):
            updated_at = saved.updated_at
        else:
            updated_at = datetime.datetime.now(datetime.UTC)
            values = {
                "polylines": list(entries.values()),
                "activity_count": activity_count,
                "point_count": point_count,
                "updated_at": updated_at,
            }
            # Concurrent first visits must not violate the unique user constraint.
            statement = insert(Heatmap).values(
                user_id=user_id, created_at=updated_at, **values
            )
            self.session.connection().execute(
                statement.on_conflict_do_update(
                    index_elements=[col(Heatmap.user_id)], set_=values
                )
            )
            self.session.commit()

        return HeatmapPublic(
            polylines=lines,
            activity_count=activity_count,
            point_count=point_count,
            updated_at=updated_at,
        )
