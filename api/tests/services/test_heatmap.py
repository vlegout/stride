import datetime
import uuid

import pytest
from api.model import Activity, Heatmap, Tracepoint
from api.services.heatmap import HeatmapService, _segments
from sqlmodel import Session, SQLModel, create_engine, select

NOW = datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC)


@pytest.fixture
def session():
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session
    engine.dispose()


def add_route(
    session, *, sport="running", user="runner", status="created", coords=(0, 1, 2)
):
    activity = Activity(
        id=uuid.uuid4(),
        user_id=user,
        sport=sport,
        status=status,
        title="Test",
        race=False,
        start_time=1767225600,
        total_distance=5000,
        total_elapsed_time=1800,
        total_timer_time=1800,
        lat=47.2,
        lon=-1.55,
        country="France",
        fit="test.fit",
        device="test",
        timestamp=1767225600,
    )
    session.add(activity)
    for i, x in enumerate(coords):
        session.add(
            Tracepoint(
                id=uuid.uuid4(),
                activity_id=activity.id,
                lat=47.2,
                lon=None if x is None else -1.55 + x * 0.001,
                timestamp=NOW + datetime.timedelta(seconds=i * 10),
                distance=i * 100,
                heart_rate=None,
                speed=12,
            )
        )
    session.commit()
    return activity


def test_empty_and_unmapped_routes(session):
    service = HeatmapService(session)
    assert service.get_heatmap("runner").polylines == []
    for coords in [(), (0,), (None, 0), (0, 0)]:
        add_route(session, coords=coords)
    result = service.get_heatmap("runner")
    assert result.polylines == []
    assert result.activity_count == result.point_count == 0


def test_rebuild_legacy_map_with_metadata_and_gaps(session):
    session.add(
        Heatmap(
            user_id="runner",
            polylines=[{"sport": "cycling", "coordinates": [[1, 2], [3, 4]]}],
        )
    )
    run = add_route(session, coords=(0, 1, 2, None, 4, 5))
    ride = add_route(session, sport="cycling")
    add_route(session, sport="swimming")
    add_route(session, user="other")
    add_route(session, status="deleted")
    service = HeatmapService(session)
    result = service.get_heatmap("runner")
    assert result.activity_count == 2
    assert result.point_count == 6
    assert {line.activity_id for line in result.polylines} == {run.id, ride.id}
    lines = [line for line in result.polylines if line.activity_id == run.id]
    assert [line.segment for line in lines] == [0, 1]
    assert lines[0].coordinates == [(47.2, -1.55), (47.2, -1.548)]
    assert lines[0].total_distance == 5000
    assert lines[0].start_time == run.start_time
    assert lines[0].country == "France"
    assert {line.sport for line in result.polylines} == {"running", "cycling"}
    assert service.get_heatmap("runner").polylines == result.polylines
    assert session.exec(select(Heatmap)).one().activity_count == 2


def test_refresh_only_changed_routes(session, monkeypatch):
    service = HeatmapService(session)
    run = add_route(session)
    calls = []

    def track(samples):
        calls.append(list(samples))
        return _segments(calls[-1])

    monkeypatch.setattr("api.services.heatmap._segments", track)
    service.get_heatmap("runner")
    service.get_heatmap("runner")
    assert len(calls) == 1
    ride = add_route(session, sport="cycling")
    assert service.get_heatmap("runner").activity_count == 2
    assert len(calls) == 2
    ride.updated_at = NOW
    ride.total_distance = 7000
    run.status = "deleted"
    session.commit()
    result = service.get_heatmap("runner")
    assert len(calls) == 3
    assert result.activity_count == 1
    assert result.polylines[0].total_distance == 7000
    assert result.polylines[0].activity_id == ride.id
    assert service.compute_heatmap("runner").polylines == result.polylines
    assert len(calls) == 4
    ride.status = "deleted"
    session.commit()
    assert service.get_heatmap("runner").polylines == []


def test_simplification_keeps_endpoints_and_splits_pauses_and_jumps():
    samples = [
        (NOW + datetime.timedelta(seconds=i), 0.0, i * 0.00001) for i in range(100)
    ]
    assert _segments(samples) == [[(0, 0), (0, 99 * 0.00001)]]
    samples.extend(
        (NOW + datetime.timedelta(seconds=t), lat, lon)
        for t, lat, lon in [
            (300, 0, 0.001),
            (301, 0, 0.0011),
            (302, 2, 2),
            (303, 2, 2.0001),
            (304, 91, 2),
            (305, 2, 2.0002),
        ]
    )
    assert _segments(samples)[1:] == [[(0, 0.001), (0, 0.0011)], [(2, 2), (2, 2.0001)]]
