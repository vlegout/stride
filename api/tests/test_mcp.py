import datetime
import json
import uuid
from unittest.mock import patch

import pytest
from api.app import app
from api.auth import create_token_response, hash_api_token, verify_api_token
from api.dependencies import get_session
from api.model import (
    Activity,
    ActivityZonePace,
    ApiToken,
    Ftp,
    Lap,
    Notification,
    PerformancePower,
    PowerProfileResponse,
    Profile,
    Tracepoint,
    User,
    Zone,
    ZonePublic,
)
from api.services.exceptions import StorageServiceError
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine, select
from sqlmodel.pool import StaticPool

USER_ID = "user-1"
OTHER_ID = "user-2"


def _activity(user_id: str = USER_ID, **overrides) -> Activity:
    values = {
        "id": uuid.uuid4(),
        "fit": "ride.fit",
        "title": "Long ride",
        "sport": "cycling",
        "device": "Edge",
        "race": False,
        "start_time": 1745762918,
        "timestamp": 1745762918,
        "total_timer_time": 7200.0,
        "total_elapsed_time": 7300.0,
        "total_distance": 60000.0,
        "avg_speed": 30.0,
        "user_id": user_id,
    }
    return Activity.model_validate({**values, **overrides})


@pytest.fixture
def session():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        for user_id in (USER_ID, OTHER_ID):
            session.add(
                User(
                    id=user_id,
                    first_name="A",
                    last_name="B",
                    email=f"{user_id}@example.com",
                    google_id=user_id,
                )
            )
        session.commit()
        with (
            patch("api.dependencies.engine", engine),
            patch("api.mcp_server.engine", engine),
        ):
            app.dependency_overrides[get_session] = lambda: session
            yield session
            app.dependency_overrides.clear()
    engine.dispose()


@pytest.fixture
def client(session):
    with TestClient(app) as client:
        yield client


def _jwt(user_id: str = USER_ID) -> dict[str, str]:
    token = create_token_response(user_id, f"{user_id}@example.com").access_token
    return {"Authorization": f"Bearer {token}"}


def _api_token(client: TestClient, user_id: str = USER_ID) -> str:
    response = client.post("/tokens/", json={"name": "Claude"}, headers=_jwt(user_id))
    assert response.status_code == 201
    return response.json()["token"]


def _result(client: TestClient, token: str, tool: str, **arguments):
    response = client.post(
        "/mcp",
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": tool, "arguments": arguments},
        },
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json, text/event-stream",
        },
    )
    assert response.status_code == 200
    return response.json()["result"]


def _structured(client: TestClient, token: str, tool: str, **arguments):
    return _result(client, token, tool, **arguments)["structuredContent"]["result"]


def _call(client: TestClient, token: str, tool: str, **arguments):
    result = _result(client, token, tool, **arguments)
    text = result["content"][0]["text"]
    if result.get("isError"):
        return text
    return json.loads(text)


def test_create_list_and_delete_tokens(client, session):
    response = client.post("/tokens/", json={"name": " Claude "}, headers=_jwt())
    assert response.status_code == 201
    created = response.json()
    assert created["name"] == "Claude"
    assert created["token"].startswith("stride_")
    assert created["prefix"] == created["token"][:12]

    stored = session.exec(select(ApiToken)).one()
    assert stored.token_hash == hash_api_token(created["token"])
    assert created["token"] not in stored.token_hash

    listed = client.get("/tokens/", headers=_jwt()).json()
    assert [t["id"] for t in listed] == [created["id"]]
    assert "token" not in listed[0]
    assert client.get("/tokens/", headers=_jwt(OTHER_ID)).json() == []

    other = client.delete(f"/tokens/{created['id']}/", headers=_jwt(OTHER_ID))
    assert other.status_code == 404
    deleted = client.delete(f"/tokens/{created['id']}/", headers=_jwt())
    assert deleted.status_code == 204
    assert client.get("/tokens/", headers=_jwt()).json() == []


def test_token_name_is_required(client):
    response = client.post("/tokens/", json={"name": ""}, headers=_jwt())
    assert response.status_code == 422


def test_api_token_only_opens_mcp(client):
    token = _api_token(client)
    headers = {"Authorization": f"Bearer {token}"}
    assert client.get("/activities/", headers=headers).status_code == 401
    assert client.get("/tokens/", headers=headers).status_code == 401
    assert client.post("/tokens/", json={"name": "x"}, headers=headers).status_code == (
        401
    )


@pytest.mark.parametrize(
    "headers",
    [{}, {"Authorization": "Bearer stride_unknown"}, {"Authorization": "Bearer bad"}],
)
def test_mcp_rejects_missing_or_invalid_tokens(client, headers):
    response = client.post("/mcp", json={}, headers=headers)
    assert response.status_code == 401


def test_revoked_token_is_rejected(client):
    token = _api_token(client)
    token_id = client.get("/tokens/", headers=_jwt()).json()[0]["id"]
    client.delete(f"/tokens/{token_id}/", headers=_jwt())
    response = client.post(
        "/mcp", json={}, headers={"Authorization": f"Bearer {token}"}
    )
    assert response.status_code == 401


def test_verify_api_token_records_last_use(session):
    token = "stride_example"
    api_token = ApiToken(
        name="t", prefix=token[:12], user_id=USER_ID, token_hash=hash_api_token(token)
    )
    session.add(api_token)
    session.commit()

    assert verify_api_token(session, "stride_other") is None
    assert verify_api_token(session, token) == USER_ID
    first_use = api_token.last_used_at
    assert first_use is not None

    assert verify_api_token(session, token) == USER_ID
    assert api_token.last_used_at == first_use

    api_token.last_used_at = first_use - datetime.timedelta(hours=2)
    session.add(api_token)
    session.commit()
    verify_api_token(session, token)
    assert api_token.last_used_at > first_use - datetime.timedelta(hours=2)


def test_tools_list(client):
    token = _api_token(client)
    response = client.post(
        "/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json, text/event-stream",
        },
    )
    tools = {tool["name"]: tool for tool in response.json()["result"]["tools"]}
    assert set(tools) == {
        "get_profile",
        "list_activities",
        "get_activity",
        "get_activity_streams",
        "get_activity_zones",
        "get_fit_file",
        "get_best_performances",
        "get_power_profile",
        "get_fitness",
        "get_ftp_history",
        "get_weekly_summaries",
    }
    assert all(tool["annotations"]["readOnlyHint"] for tool in tools.values())


def test_list_activities_only_returns_own_activities(client, session):
    ride = _activity(perceived_effort=2)
    run = _activity(
        sport="running", title="Run", start_time=1745000000, total_distance=10000
    )
    session.add_all([ride, run, _activity(OTHER_ID, title="Not mine")])
    session.commit()
    token = _api_token(client)

    result = _call(client, token, "list_activities")
    assert [a["title"] for a in result["activities"]] == ["Long ride", "Run"]
    assert result["totals"]["count"] == 2
    assert result["activities"][0]["start_date"] == "2025-04-27T14:08:38+00:00"
    assert "laps" not in result["activities"][0]
    assert "fit" not in result["activities"][0]

    result = _call(client, token, "list_activities", perceived_effort=2)
    assert [a["perceived_effort"] for a in result["activities"]] == [2]
    result = _call(client, token, "list_activities", perceived_effort="unrated")
    assert [a["title"] for a in result["activities"]] == ["Run"]

    result = _call(client, token, "list_activities", sport="running")
    assert [a["title"] for a in result["activities"]] == ["Run"]

    result = _call(
        client,
        token,
        "list_activities",
        start_date="2025-04-27",
        timezone="Europe/Paris",
    )
    assert [a["title"] for a in result["activities"]] == ["Long ride"]

    result = _call(client, token, "list_activities", min_distance_km=20)
    assert [a["title"] for a in result["activities"]] == ["Long ride"]


def test_list_activities_rejects_bad_input(client):
    token = _api_token(client)
    assert "Invalid date" in _call(client, token, "list_activities", start_date="x")
    assert "Invalid timezone" in _call(
        client, token, "list_activities", timezone="Mars/Base"
    )


def test_get_activity(client, session):
    ride = _activity(perceived_effort=4)
    other = _activity(OTHER_ID)
    session.add_all([ride, other])
    session.add(
        Lap(
            id=uuid.uuid4(),
            activity_id=ride.id,
            index=0,
            start_time=ride.start_time,
            total_elapsed_time=7300,
            total_timer_time=7200,
            total_distance=60000,
        )
    )
    for seconds, power in [(5, 600.0), (7, 590.0), (1200, 250.0)]:
        session.add(
            PerformancePower(
                id=uuid.uuid4(),
                activity_id=ride.id,
                time=datetime.timedelta(seconds=seconds),
                power=power,
            )
        )
    session.commit()
    token = _api_token(client)

    result = _call(client, token, "get_activity", activity_id=str(ride.id))
    assert result["title"] == "Long ride"
    assert result["perceived_effort"] == 4
    assert result["start_date"] == "2025-04-27T14:08:38+00:00"
    assert result["best_efforts"] == [
        {"duration": 5.0, "power": 600.0},
        {"duration": 1200.0, "power": 250.0},
    ]
    assert result["laps"][0]["total_distance"] == 60000
    assert "id" not in result["laps"][0]
    assert "tracepoints" not in result
    assert "performance_power" not in result

    assert (
        _call(client, token, "get_activity", activity_id=str(other.id))
        == "Error executing tool get_activity: Activity not found"
    )


def test_get_best_performances(client, session):
    ride = _activity()
    session.add(ride)
    session.add(
        PerformancePower(
            id=uuid.uuid4(),
            activity_id=ride.id,
            time=datetime.timedelta(minutes=20),
            power=250.0,
        )
    )
    session.commit()
    token = _api_token(client)

    result = _call(client, token, "get_best_performances", sport="cycling", target="20")
    assert [p["value"] for p in result["performances"]] == [250.0]
    assert result["progression"] == [
        {"date": "2025-04-27T14:08:38+00:00", "value": 250.0}
    ]
    assert "Invalid target" in _call(
        client, token, "get_best_performances", sport="running", target="7"
    )


def test_other_tools(client, session):
    session.add(_activity())
    session.commit()
    token = _api_token(client)

    with patch(
        "api.services.profile.ProfileService.get_user_profile",
        return_value=Profile(cycling_n_activities=1),
    ) as profile:
        result = _call(client, token, "get_profile", timezone="Europe/Paris")
    assert result["cycling_n_activities"] == 1
    assert profile.call_args.args == (USER_ID,)
    assert str(profile.call_args.kwargs["tz"]) == "Europe/Paris"
    fitness = _call(client, token, "get_fitness", days=10)
    assert len(fitness["scores"]) == 10
    assert len(fitness["weekly_tss"]) == 2
    assert _call(client, token, "get_ftp_history") == []
    assert "weeks" in _call(client, token, "get_weekly_summaries", limit=2)
    with patch(
        "api.mcp_server.read_power_profile",
        return_value=PowerProfileResponse(
            labels=["5s"], overall=[500.0], years={2025: [500.0]}, available_years=[]
        ),
    ):
        assert _call(client, token, "get_power_profile")["overall"] == [500.0]
    zones = _call(
        client,
        token,
        "get_activity_zones",
        activity_id=str(session.exec(select(Activity)).one().id),
    )
    assert zones == {"pace": [], "power": [], "heart_rate": []}


def test_get_fit_file(client, session):
    ride = _activity(fit="ride.fit")
    other = _activity(OTHER_ID, fit="other.fit")
    deleted = _activity(fit="deleted.fit", status="deleted")
    session.add_all([ride, other, deleted])
    session.commit()
    token = _api_token(client)

    with patch("api.mcp_server.get_storage_service") as storage:
        storage.return_value.fit_download_url.return_value = "https://s3/ride.fit"
        result = _call(client, token, "get_fit_file", activity_id=str(ride.id))
        assert result["filename"] == "ride.fit"
        assert result["url"] == "https://s3/ride.fit"
        assert datetime.datetime.fromisoformat(result["expires_at"]) > (
            datetime.datetime.now(datetime.UTC)
        )
        storage.return_value.fit_download_url.assert_called_once_with("ride.fit", 900)

        for activity in (other, deleted):
            assert _call(
                client, token, "get_fit_file", activity_id=str(activity.id)
            ) == ("Error executing tool get_fit_file: Activity not found")

        storage.return_value.fit_download_url.side_effect = StorageServiceError(
            "File not found in object storage: data/fit/ride.fit"
        )
        assert "File not found" in _call(
            client, token, "get_fit_file", activity_id=str(ride.id)
        )


def _run(user_id: str = USER_ID, **overrides) -> Activity:
    values = {
        "sport": "running",
        "total_distance": 10000.0,
        "total_timer_time": 3000.0,
        **overrides,
    }
    return _activity(user_id, **values)


def _trace(activity: Activity, count: int, **values) -> list[Tracepoint]:
    start = datetime.datetime(2026, 1, 1, tzinfo=datetime.UTC)
    return [
        Tracepoint(
            id=uuid.uuid4(),
            activity_id=activity.id,
            timestamp=start + datetime.timedelta(seconds=10 * i),
            distance=30.0 * i,
            **{
                "heart_rate": 140 if i % 2 else 150,
                "speed": 12.0,
                "altitude": -500.0,
                **values,
            },
        )
        for i in range(count)
    ]


def test_get_activity_streams(client, session):
    run, other = _run(), _run(user_id=OTHER_ID)
    session.add_all([run, other, *_trace(run, 40)])
    session.commit()
    token = _api_token(client)

    def streams(activity=run, **arguments):
        return _call(
            client,
            token,
            "get_activity_streams",
            activity_id=str(activity.id),
            **arguments,
        )

    result = streams(max_points=20)
    assert set(result) == {"sport", "elapsed", "distance", "heart_rate", "pace"}
    assert result["elapsed"] == list(range(0, 400, 20))
    assert result["distance"][:2] == [0, 60]
    assert result["heart_rate"] == [145] * 20
    assert result["pace"] == ["5:00"] * 20

    result = streams(metrics=["speed"], start=100, end=130)
    assert result == {
        "sport": "running",
        "elapsed": [100, 110, 120],
        "distance": [300, 330, 360],
        "speed": [12.0] * 3,
    }
    assert streams(start=9999)["elapsed"] == []
    assert "Activity not found" in streams(other)
    assert "Error" in streams(metrics=["fit"])


def test_streams_ignore_missing_sensor_values(client, session):
    ride = _activity()
    session.add_all(
        [ride, *_trace(ride, 20, heart_rate=255, speed=0.0, cadence=255, power=0)]
    )
    session.commit()
    result = _call(
        client, _api_token(client), "get_activity_streams", activity_id=str(ride.id)
    )
    assert set(result) == {"sport", "elapsed", "distance"}


def test_activity_paces_and_missing_heart_rate(client, session):
    run = _run(avg_heart_rate=255, max_heart_rate=255)
    session.add_all([run, _run(title="Slow", start_time=1, avg_heart_rate=120)])
    for i in range(2):
        session.add(
            Lap(
                id=uuid.uuid4(),
                activity_id=run.id,
                index=i,
                start_time=run.start_time + 250 * i,
                total_elapsed_time=250,
                total_timer_time=240,
                total_distance=1000,
                avg_heart_rate=255,
                max_heart_rate=160,
            )
        )
    session.add(
        Notification(
            activity_id=run.id,
            type="best_effort_all_time",
            distance=1000,
            rank=1,
            message="",
        )
    )
    session.commit()
    token = _api_token(client)

    result = _call(client, token, "get_activity", activity_id=str(run.id))
    assert result["avg_pace"] == "5:00/km"
    assert result["avg_heart_rate"] is None
    assert result["max_heart_rate"] is None
    lap = result["laps"][1]
    assert (lap["start"], lap["end"]) == (250, 500)
    assert (lap["avg_pace"], lap["avg_speed"]) == ("4:00/km", 15.0)
    assert (lap["avg_heart_rate"], lap["max_heart_rate"]) == (None, 160)
    assert "id" not in result["notifications"][0]

    result = _call(client, token, "list_activities", order_by="avg_heart_rate")
    assert [a["avg_heart_rate"] for a in result["activities"]] == [120, None]
    weeks = _call(client, token, "get_weekly_summaries")["weeks"]
    assert weeks[0]["activities"][0]["avg_heart_rate"] is None
    assert weeks[0]["activities"][0]["avg_pace"] == "5:00/km"


def test_list_activities_filters(client, session):
    easy = _run(title="Easy", training_stress_score=40.1)
    hard = _run(title="Hard", training_stress_score=90.2, total_timer_time=6000)
    session.add_all([easy, hard])
    session.add(Notification(activity_id=easy.id, type="t", distance=1000, message=""))
    session.commit()
    token = _api_token(client)

    def titles(**filters):
        result = _call(client, token, "list_activities", **filters)
        return {a["title"] for a in result["activities"]}

    assert titles(min_tss=50) == titles(min_duration_minutes=60) == {"Hard"}
    assert titles(max_tss=50) == titles(max_duration_minutes=60) == {"Easy"}
    assert titles(achievements_only=True) == {"Easy"}


def test_zone_limits(client, session):
    run = _run()
    zones = [
        Zone(user_id=USER_ID, type=type, index=i, max_value=value)
        for type, values in (
            ("heart_rate", (110.4, 128.8)),
            ("pace", (349.0, 322.2)),
            ("power", (115.0, 156.8)),
        )
        for i, value in enumerate(values, 1)
    ]
    session.add_all([run, *zones])
    session.flush()
    session.add(
        ActivityZonePace(activity_id=run.id, zone_id=zones[2].id, time_in_zone=60)
    )
    session.commit()
    token = _api_token(client)

    pace = [
        {"zone": 1, "slowest": None, "fastest": "5:22/km"},
        {"zone": 2, "slowest": "5:22/km", "fastest": None},
    ]
    with patch(
        "api.services.profile.ProfileService.get_user_profile",
        return_value=Profile(zones=[ZonePublic.model_validate(z) for z in zones]),
    ):
        assert _call(client, token, "get_profile")["zones"] == {
            "heart_rate": [
                {"zone": 1, "min": None, "max": 110},
                {"zone": 2, "min": 111, "max": 128},
            ],
            "pace": pace,
            "power": [
                {"zone": 1, "min": None, "max": 115},
                {"zone": 2, "min": 116, "max": None},
            ],
        }
    assert _call(client, token, "get_activity_zones", activity_id=str(run.id)) == {
        "heart_rate": [],
        "pace": [{**pace[0], "time_in_zone": 60}, {**pace[1], "time_in_zone": 0}],
        "power": [],
    }


def test_ftp_history_returns_changes(client, session):
    today = datetime.datetime.now(datetime.UTC).date()
    days = [(today - datetime.timedelta(days=d)).isoformat() for d in (50, 40, 30, 20)]
    for day, ftp in zip(days, (200, 200, 210, 220)):
        session.add(
            Ftp(user_id=USER_ID, date=datetime.date.fromisoformat(day), ftp=ftp)
        )
    session.commit()
    token = _api_token(client)

    def history(**arguments):
        return _structured(client, token, "get_ftp_history", **arguments)

    assert history() == [
        {"date": days[0], "ftp": 200},
        {"date": days[2], "ftp": 210},
        {"date": days[3], "ftp": 220},
    ]
    assert history(start_date=days[1], end_date=days[2]) == [
        {"date": days[0], "ftp": 200},
        {"date": days[2], "ftp": 210},
    ]
    assert "Invalid date" in _call(client, token, "get_ftp_history", start_date="x")
