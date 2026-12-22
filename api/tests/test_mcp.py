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
    ApiToken,
    Lap,
    PerformancePower,
    PowerProfileResponse,
    Profile,
    User,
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


def _call(client: TestClient, token: str, tool: str, **arguments):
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
    result = response.json()["result"]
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
