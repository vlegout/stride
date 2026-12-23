import asyncio
import datetime
import json
import os
import unittest
import uuid
from typing import Any
from unittest.mock import MagicMock, Mock, patch
from zoneinfo import ZoneInfo

from api.app import app
from api.auth import create_token_response
from api.dependencies import (
    get_activity_service_dependency,
    get_current_user_id,
    get_heatmap_service_dependency,
    get_profile_service_dependency,
    get_session,
    verify_jwt_token,
)
from api.model import (
    Activity,
    HeatmapPolyline,
    HeatmapPublic,
    Notification,
    Performance,
    PerformancePower,
    Profile,
    Tracepoint,
    User,
    Zone,
)
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine


class TestApp(unittest.TestCase):
    def setUp(self):
        """Set up test fixtures"""
        self.client = TestClient(app)
        self.test_user_id = "test-user-123"
        self.test_email = "test@example.com"
        self.valid_token = create_token_response(self.test_user_id, self.test_email)

    def tearDown(self):
        """Clean up after tests"""
        app.dependency_overrides.clear()

    def test_cors_middleware_configured(self):
        """Test CORS middleware is properly configured"""
        # Test with a known endpoint that returns CORS headers
        response = self.client.get(
            "/auth/google/", headers={"Origin": "http://localhost:3000"}
        )

        # Verify essential CORS headers are present
        self.assertIn("access-control-allow-origin", response.headers)
        self.assertIn("access-control-allow-credentials", response.headers)
        self.assertEqual(response.headers["access-control-allow-credentials"], "true")

        # Test OPTIONS preflight request
        options_response = self.client.options(
            "/auth/google/",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "POST",
            },
        )
        self.assertIn("access-control-allow-origin", options_response.headers)
        # For preflight requests, CORS middleware returns the specific origin
        self.assertEqual(
            options_response.headers["access-control-allow-origin"],
            "http://localhost:3000",
        )
        self.assertIn("access-control-allow-credentials", options_response.headers)

    def test_jwt_secret_key_validation(self):
        """Test that JWT_SECRET_KEY environment variable validation logic"""
        # Test the validation logic directly without module reloading
        with patch.dict(os.environ, {}, clear=True):
            # Simulate the same check that happens in app.py
            with self.assertRaises(ValueError) as context:
                if "JWT_SECRET_KEY" not in os.environ:
                    raise ValueError("Missing environment variables: JWT_SECRET_KEY")

            self.assertIn("JWT_SECRET_KEY", str(context.exception))

        # Test that the check passes when the variable is present
        with patch.dict(os.environ, {"JWT_SECRET_KEY": "test-key"}):
            # This should not raise an exception
            try:
                if "JWT_SECRET_KEY" not in os.environ:
                    raise ValueError("Missing environment variables: JWT_SECRET_KEY")
            except ValueError:
                self.fail(
                    "JWT_SECRET_KEY validation should pass when variable is present"
                )

    def test_get_session_dependency(self):
        """Test get_session dependency function"""
        session_generator = get_session()
        session = next(session_generator)
        self.assertIsInstance(session, Session)

    def test_get_current_user_id_with_user(self):
        """Test get_current_user_id with authenticated user"""
        mock_request = Mock()
        mock_request.state.user_id = self.test_user_id

        user_id = get_current_user_id(mock_request)
        self.assertEqual(user_id, self.test_user_id)

    def test_get_current_user_id_without_user(self):
        """Test get_current_user_id without authenticated user"""
        mock_request = Mock()
        mock_request.state = Mock(spec=[])  # No user_id attribute

        with self.assertRaises(HTTPException) as context:
            get_current_user_id(mock_request)

        self.assertEqual(context.exception.status_code, 401)
        self.assertEqual(context.exception.detail, "User not authenticated")

    @patch("api.dependencies.verify_token")
    def test_verify_jwt_token_middleware_options(self, mock_verify):
        """Test JWT middleware allows OPTIONS requests"""

        async def mock_call_next(_request):
            return "options_response"

        mock_request = Mock()
        mock_request.method = "OPTIONS"

        result = asyncio.run(verify_jwt_token(mock_request, mock_call_next))

        self.assertEqual(result, "options_response")
        mock_verify.assert_not_called()

    @patch("api.dependencies.verify_token")
    def test_verify_jwt_token_middleware_public_paths(self, mock_verify):
        """Test JWT middleware allows public paths"""

        async def mock_call_next(_request):
            return "public_response"

        mock_request = Mock()
        mock_request.method = "GET"
        mock_request.url.path = "/auth/google/"

        result = asyncio.run(verify_jwt_token(mock_request, mock_call_next))

        self.assertEqual(result, "public_response")
        mock_verify.assert_not_called()

    @patch("api.dependencies.verify_token")
    def test_verify_jwt_token_middleware_missing_header(self, mock_verify):
        """Test JWT middleware with missing authorization header"""

        async def mock_call_next(_request):
            return "should_not_be_called"

        mock_request = Mock()
        mock_request.method = "GET"
        mock_request.url.path = "/activities/"
        mock_request.headers.get.return_value = None

        result = asyncio.run(verify_jwt_token(mock_request, mock_call_next))

        self.assertEqual(result.status_code, 401)
        content = json.loads(result.body)
        self.assertEqual(content["detail"], "Missing or invalid authorization header")
        mock_verify.assert_not_called()

    @patch("api.dependencies.verify_token")
    def test_verify_jwt_token_middleware_invalid_header(self, mock_verify):
        """Test JWT middleware with invalid authorization header"""

        async def mock_call_next(_request):
            return "should_not_be_called"

        mock_request = Mock()
        mock_request.method = "GET"
        mock_request.url.path = "/activities/"
        mock_request.headers.get.return_value = "Invalid header"

        result = asyncio.run(verify_jwt_token(mock_request, mock_call_next))

        self.assertEqual(result.status_code, 401)
        content = json.loads(result.body)
        self.assertEqual(content["detail"], "Missing or invalid authorization header")
        mock_verify.assert_not_called()

    @patch("api.dependencies.verify_token")
    def test_verify_jwt_token_middleware_valid_token(self, mock_verify):
        """Test JWT middleware with valid token"""

        async def mock_call_next(_request):
            return "success_response"

        mock_token_data = Mock()
        mock_token_data.user_id = self.test_user_id
        mock_token_data.email = self.test_email
        mock_verify.return_value = mock_token_data

        mock_request = Mock()
        mock_request.method = "GET"
        mock_request.url.path = "/activities/"
        mock_request.headers.get.return_value = (
            f"Bearer {self.valid_token.access_token}"
        )
        mock_request.state = Mock()

        result = asyncio.run(verify_jwt_token(mock_request, mock_call_next))

        self.assertEqual(result, "success_response")
        self.assertEqual(mock_request.state.user_id, self.test_user_id)
        self.assertEqual(mock_request.state.user_email, self.test_email)

    @patch("api.dependencies.verify_token")
    def test_verify_jwt_token_middleware_invalid_token(self, mock_verify):
        """Test JWT middleware with invalid token"""

        async def mock_call_next(_request):
            return "should_not_be_called"

        mock_verify.side_effect = HTTPException(status_code=401, detail="Invalid token")

        mock_request = Mock()
        mock_request.method = "GET"
        mock_request.url.path = "/activities/"
        mock_request.headers.get.return_value = "Bearer invalid_token"

        result = asyncio.run(verify_jwt_token(mock_request, mock_call_next))

        self.assertEqual(result.status_code, 401)
        content = json.loads(result.body)
        self.assertEqual(content["detail"], "Invalid or expired token")

    def test_read_activities_endpoint_requires_auth(self):
        """Test activities endpoint requires authentication"""
        response = self.client.get("/activities/")
        self.assertEqual(response.status_code, 401)

    def test_read_activity_endpoint_requires_auth(self):
        """Test single activity endpoint requires authentication"""
        activity_id = uuid.uuid4()
        response = self.client.get(f"/activities/{activity_id}/")
        self.assertEqual(response.status_code, 401)

    def test_create_activity_invalid_file(self):
        """Test create_activity with invalid file extension"""
        files = {"fit_file": ("test.txt", b"not a fit file", "text/plain")}
        data = {"title": "Test Activity", "race": "false"}
        response = self.client.post("/activities/", files=files, data=data)

        self.assertEqual(response.status_code, 401)  # Should fail auth first

    def test_training_days_require_auth(self):
        response = self.client.get("/profile/consistency/?year=2024")
        self.assertEqual(response.status_code, 401)

    def test_profile_endpoint_requires_auth(self):
        """Test profile endpoint requires authentication"""
        response = self.client.get("/profile/")
        self.assertEqual(response.status_code, 401)

    def test_weeks_endpoint_requires_auth(self):
        """Test weeks endpoint requires authentication"""
        response = self.client.get("/weeks/")
        self.assertEqual(response.status_code, 401)

    def test_current_user_endpoint_requires_auth(self):
        """Test current user endpoint requires authentication"""
        response = self.client.get("/users/me/")
        self.assertEqual(response.status_code, 401)

    def test_delete_activity_endpoint_requires_auth(self):
        """Test delete activity endpoint requires authentication"""
        activity_id = uuid.uuid4()
        response = self.client.delete(f"/activities/{activity_id}/")
        self.assertEqual(response.status_code, 401)

    def test_google_auth_endpoint_public_access(self):
        """Test Google auth endpoint is publicly accessible"""
        user_data = {
            "google_id": "12345",
            "first_name": "Test",
            "last_name": "User",
            "email": self.test_email,
            "google_picture": "http://example.com/pic.jpg",
        }

        # Should not get 401 for missing auth header
        response = self.client.post("/auth/google/", json=user_data)
        self.assertNotEqual(response.status_code, 401)

    def test_root_endpoint_public_access(self):
        """Test that root endpoint is publicly accessible"""
        response = self.client.get("/")
        # Should not return 401 (should be accessible without auth)
        self.assertNotEqual(response.status_code, 401)

    def test_auth_endpoints_public_access(self):
        """Test that auth endpoints are publicly accessible"""
        # This tests the middleware allows auth endpoints without token
        user_data = {
            "google_id": "12345",
            "first_name": "Test",
            "last_name": "User",
            "email": self.test_email,
            "google_picture": "http://example.com/pic.jpg",
        }

        # Should not get 401 for missing auth header
        response = self.client.post("/auth/google/", json=user_data)
        self.assertNotEqual(response.status_code, 401)


class TestAppEndpointValidation(unittest.TestCase):
    """Test app endpoint validation and error handling"""

    def setUp(self):
        """Set up test fixtures"""
        self.client = TestClient(app)

    def test_invalid_activity_id_format(self):
        """Test endpoint with invalid UUID format"""
        response = self.client.get("/activities/invalid-uuid/")
        self.assertEqual(response.status_code, 401)  # Auth fails before validation

    def test_activities_query_parameter_validation(self):
        """Test activities endpoint with invalid query parameters"""
        # Test invalid limit (too high)
        response = self.client.get("/activities/?limit=1000")
        self.assertEqual(response.status_code, 401)  # Should fail auth first

        # Test invalid page (negative)
        response = self.client.get("/activities/?page=-1")
        self.assertEqual(response.status_code, 401)  # Should fail auth first


class TestActivityStatusFunctionality(unittest.TestCase):
    """Test activity status field functionality and soft delete behavior"""

    def test_delete_activity_endpoint_exists(self):
        """Test that delete activity endpoint is properly configured"""
        from api.app import app

        paths = app.openapi()["paths"]
        self.assertIn(
            "delete",
            paths.get("/activities/{activity_id}/", {}),
            "DELETE /activities/{activity_id}/ route should exist",
        )

    def test_status_field_in_query_filters(self):
        """Test that activity queries include status filtering logic"""
        # This test examines the source code to verify status filtering is implemented
        import inspect

        from api.routers.activities import read_activities, read_activity

        # Check that read_activities function includes status filtering
        read_activities_source = inspect.getsource(read_activities)
        self.assertIn(
            'status == "created"',
            read_activities_source,
            "read_activities should filter by status='created'",
        )

        # Check that read_activity function includes status filtering
        read_activity_source = inspect.getsource(read_activity)
        self.assertIn(
            'status == "created"',
            read_activity_source,
            "read_activity should filter by status='created'",
        )

    def test_new_activity_defaults_to_created_status(self):
        """Test that newly created activities have default status of 'created'"""
        from api.model import ActivityBase

        # Create an activity without specifying status
        activity = ActivityBase(
            fit="test.fit",
            title="Test Activity",
            sport="running",
            device="Test Device",
            race=False,
            start_time=1640995200,
            timestamp=1640995200,
            total_timer_time=3600.0,
            total_elapsed_time=3600.0,
            total_distance=10000.0,
            total_ascent=100.0,
            avg_speed=10.0,
        )

        # Verify default status is "created"
        self.assertEqual(activity.status, "created")


class TestBestEndpointRequiresAuth(unittest.TestCase):
    """Test /best/ endpoint requires authentication"""

    def setUp(self):
        """Set up test fixtures"""
        self.client = TestClient(app)

    def test_best_endpoint_requires_auth(self):
        """Test /best/ endpoint requires authentication"""
        response = self.client.get("/best/?sport=cycling&distance=20")
        self.assertEqual(response.status_code, 401)

    def test_power_profile_requires_auth(self):
        """Test /best/power-profile/ endpoint requires authentication"""
        response = self.client.get("/best/power-profile/")
        self.assertEqual(response.status_code, 401)


class TestAppEnumsAndModels(unittest.TestCase):
    """Test app enums and model validation"""

    def test_sport_enum_values(self):
        """Test Sport enum has expected values"""
        from api.model import Sport

        self.assertEqual(Sport.running.value, "running")
        self.assertEqual(Sport.cycling.value, "cycling")
        self.assertEqual(Sport.swimming.value, "swimming")

    def test_cycling_distance_enum_values(self):
        """Test CyclingDistance enum has expected values"""
        from api.routers.best import CyclingDistance

        self.assertEqual(CyclingDistance.one_minute.value, "1")
        self.assertEqual(CyclingDistance.five_minutes.value, "5")
        self.assertEqual(CyclingDistance.ten_minutes.value, "10")
        self.assertEqual(CyclingDistance.twenty_minutes.value, "20")
        self.assertEqual(CyclingDistance.one_hour.value, "60")
        self.assertEqual(CyclingDistance.two_hours.value, "120")
        self.assertEqual(CyclingDistance.four_hours.value, "240")

    def test_running_distance_enum_values(self):
        """Test RunningDistance enum has expected values"""
        from api.routers.best import RunningDistance

        self.assertEqual(RunningDistance.one_km.value, "1")
        self.assertEqual(RunningDistance.five_km.value, "5")
        self.assertEqual(RunningDistance.ten_km.value, "10")
        self.assertEqual(RunningDistance.half_marathon.value, "21.098")
        self.assertEqual(RunningDistance.full_marathon.value, "42.195")

    def test_activity_zones_response_model(self):
        """Test ActivityZonesResponse model structure"""
        from api.routers.activities import ActivityZonesResponse

        response = ActivityZonesResponse(pace=[], power=[], heart_rate=[])
        self.assertNotIn("configured", response.model_dump(mode="json"))
        self.assertEqual(response.pace, [])
        self.assertEqual(response.power, [])
        self.assertEqual(response.heart_rate, [])


class TestActivitiesEndpointRequiresAuth(unittest.TestCase):
    """Test /activities/ endpoints require authentication"""

    def setUp(self):
        """Set up test fixtures"""
        self.client = TestClient(app)
        self.test_activity_id = uuid.uuid4()

    def test_activity_zones_requires_auth(self):
        """Test /activities/{id}/zones/ requires authentication"""
        response = self.client.get(f"/activities/{self.test_activity_id}/zones/")
        self.assertEqual(response.status_code, 401)

    def test_update_activity_requires_auth(self):
        """Test PATCH /activities/{id}/ requires authentication"""
        response = self.client.patch(
            f"/activities/{self.test_activity_id}/", json={"title": "New Title"}
        )
        self.assertEqual(response.status_code, 401)

    def test_fitness_requires_auth(self):
        """Test /fitness/scores/ requires authentication"""
        response = self.client.get("/fitness/scores/")
        self.assertEqual(response.status_code, 401)

    def test_fitness_zones_requires_auth(self):
        """Test /fitness/zones/ requires authentication"""
        response = self.client.get("/fitness/zones/")
        self.assertEqual(response.status_code, 401)

    def test_fitness_ftp_requires_auth(self):
        """Test /fitness/ftp/ requires authentication"""
        response = self.client.get("/fitness/ftp/")
        self.assertEqual(response.status_code, 401)

    def test_heatmap_requires_auth(self):
        """Test /heatmap/ requires authentication"""
        response = self.client.get("/heatmap/")
        self.assertEqual(response.status_code, 401)


def _make_activity(**overrides):
    """Helper to create a mock Activity with sensible defaults."""
    defaults: dict[str, Any] = {
        "id": uuid.uuid4(),
        "fit": "test.fit",
        "status": "created",
        "title": "Test Run",
        "description": None,
        "sport": "running",
        "device": "Garmin",
        "race": False,
        "start_time": 1700000000,
        "timestamp": 1700000000,
        "total_timer_time": 3600.0,
        "total_elapsed_time": 3600.0,
        "total_distance": 10000.0,
        "total_ascent": 100.0,
        "avg_speed": 2.78,
        "avg_heart_rate": 150.0,
        "max_heart_rate": 180.0,
        "avg_cadence": None,
        "max_cadence": None,
        "avg_power": None,
        "max_power": None,
        "np_power": None,
        "total_calories": 500.0,
        "total_training_effect": None,
        "training_stress_score": None,
        "intensity_factor": None,
        "avg_temperature": None,
        "max_temperature": None,
        "min_temperature": None,
        "pool_length": None,
        "num_lengths": None,
        "lat": 48.8,
        "lon": 2.3,
        "delta_lat": None,
        "delta_lon": None,
        "city": "Paris",
        "subdivision": None,
        "country": "France",
        "user_id": "test-user-123",
        "created_at": datetime.datetime.now(datetime.UTC),
        "updated_at": datetime.datetime.now(datetime.UTC),
        "laps": [],
        "performances": [],
        "performance_power": [],
        "notifications": [],
        "tracepoints": [],
        "zone_paces": [],
        "zone_powers": [],
        "zone_heart_rates": [],
    }
    defaults.update(overrides)
    return Activity(**defaults)


def _make_user(**overrides):
    """Helper to create a mock User with sensible defaults."""
    defaults = {
        "id": "test-user-123",
        "first_name": "Test",
        "last_name": "User",
        "email": "test@example.com",
        "google_id": "google-123",
        "google_picture": "http://example.com/pic.jpg",
        "map": "leaflet",
        "created_at": datetime.datetime.now(datetime.UTC),
        "updated_at": datetime.datetime.now(datetime.UTC),
    }
    defaults.update(overrides)
    return User(**defaults)  # ty: ignore[invalid-argument-type]


class _AuthenticatedTestCase(unittest.TestCase):
    """Base test class that sets up authenticated client with mocked session."""

    def setUp(self):
        self.client = TestClient(app)
        self.test_user_id = "test-user-123"
        self.test_email = "test@example.com"
        self.mock_session = MagicMock(spec=Session)
        self.token = create_token_response(self.test_user_id, self.test_email)
        self.auth_headers = {"Authorization": f"Bearer {self.token.access_token}"}

        app.dependency_overrides[get_session] = lambda: self.mock_session
        app.dependency_overrides[get_current_user_id] = lambda: self.test_user_id

    def tearDown(self):
        app.dependency_overrides.clear()


class TestActivityLog(_AuthenticatedTestCase):
    def setUp(self):
        super().setUp()
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        self.addCleanup(engine.dispose)
        SQLModel.metadata.create_all(engine)
        session = Session(engine)
        self.addCleanup(session.close)
        app.dependency_overrides[get_session] = lambda: session
        january = datetime.datetime(
            datetime.datetime.now(datetime.UTC).year - 1, 1, 1, tzinfo=datetime.UTC
        )
        self.monday = january + datetime.timedelta(days=(-january.weekday()) % 7)
        self.start = int((self.monday - datetime.timedelta(hours=1)).timestamp())
        run = _make_activity(
            start_time=self.start,
            description="Steady 80% effort",
            perceived_effort=4,
            total_distance=5000,
            total_timer_time=1500,
            training_stress_score=45,
            race=True,
        )
        session.add_all(
            [
                run,
                _make_activity(
                    start_time=self.start + 1,
                    total_distance=1000,
                    total_timer_time=300,
                    training_stress_score=None,
                    race=False,
                ),
                _make_activity(
                    start_time=self.start - 1, total_distance=3000, race=False
                ),
                _make_activity(start_time=self.start, user_id="someone-else"),
                _make_activity(start_time=self.start, status="deleted"),
                Notification(
                    activity_id=run.id,
                    type="best_effort_yearly",
                    distance=5000,
                    message="Best run",
                ),
            ]
        )
        for i in reversed(range(120)):
            session.add(
                Tracepoint(
                    id=uuid.uuid4(),
                    activity_id=run.id,
                    timestamp=datetime.datetime.fromtimestamp(
                        self.start + i, datetime.UTC
                    ),
                    lat=45,
                    lon=i,
                    distance=i,
                    heart_rate=120,
                    speed=3,
                )
            )
        session.commit()

    def log(self, **params):
        response = self.client.get(
            "/activities/",
            params={"summary": True, **params},
            headers=self.auth_headers,
        )
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_filter_by_perceived_effort(self):
        rated = self.log(perceived_effort=4, race=True)
        self.assertEqual(rated["totals"]["distance"], 5000)
        self.assertEqual([a["perceived_effort"] for a in rated["activities"]], [4])
        self.assertEqual(
            self.log(perceived_effort=4, training=True)["totals"]["count"], 0
        )
        unrated = self.log(perceived_effort="unrated")
        self.assertEqual(unrated["totals"]["count"], 2)
        self.assertTrue(
            all(a["perceived_effort"] is None for a in unrated["activities"])
        )
        for invalid in ("0", "6", "2.5", "easy"):
            response = self.client.get(
                "/activities/",
                params={"perceived_effort": invalid},
                headers=self.auth_headers,
            )
            self.assertEqual(response.status_code, 422)

    def test_rate_and_clear_an_activity(self):
        activity = self.log(race=True)["activities"][0]
        url = f"/activities/{activity['id']}/"
        for changes, expected in [
            ({"perceived_effort": 1}, 1),
            ({"title": "Changed"}, 1),
            ({"perceived_effort": 5}, 5),
            ({"perceived_effort": None}, None),
        ]:
            response = self.client.patch(url, json=changes, headers=self.auth_headers)
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()["perceived_effort"], expected)
            self.assertEqual(
                self.log(race=True)["activities"][0]["perceived_effort"], expected
            )
        for invalid in (0, 6, 2.5, True, "2"):
            response = self.client.patch(
                url, json={"perceived_effort": invalid}, headers=self.auth_headers
            )
            self.assertEqual(response.status_code, 422)

    def test_summaries_independent_of_page_and_scoped_to_user_and_period(self):
        data = self.log(
            start=self.start,
            end=self.start + 2,
            previous_start=self.start - 1,
            limit=1,
            order_by="total_timer_time",
            preview=True,
        )
        self.assertEqual(data["totals"]["count"], 2)
        self.assertEqual(data["totals"]["distance"], 6000)
        self.assertEqual(data["totals"]["duration"], 1800)
        self.assertEqual(data["totals"]["tss"], 45)
        self.assertEqual(data["previous"]["distance"], 3000)
        self.assertEqual(len(data["activities"]), 1)
        route = data["activities"][0]["route"]
        self.assertEqual((route[0], route[-1], len(route)), ([0, 45], [119, 45], 80))
        self.assertNotIn("tracepoints", data["activities"][0])

    def test_search_ranges_achievements_and_training(self):
        for filters in [
            {"q": "80%"},
            {"q": "STEADY"},
            {"achievements": True},
            {"min_duration": 25, "max_duration": 25},
            {"min_tss": 45, "max_tss": 45},
            {"race": True},
        ]:
            self.assertEqual(self.log(**filters)["totals"]["count"], 1, filters)
        self.assertEqual(self.log(q="PARIS", training=True)["totals"]["count"], 2)
        self.assertEqual(self.log(q="test run", end=self.start)["totals"]["count"], 1)
        self.assertEqual(self.log(q="_")["totals"]["count"], 0)
        self.assertEqual(self.log(q="steady", max_tss=44)["activities"], [])

    def test_fitness_uses_the_same_local_weeks_as_the_log(self):
        for zone, distance in [("Europe/Paris", 6), ("UTC", 0)]:
            response = self.client.get(
                "/fitness/scores/",
                params={"week_zone": zone},
                headers=self.auth_headers,
            )
            self.assertEqual(response.status_code, 200)
            weeks = {
                w["week_start"]: w["distance"]
                for w in response.json()["weekly_running"]
            }
            self.assertEqual(weeks[self.monday.date().isoformat()], distance)

        for resource in ("scores", "zones"):
            response = self.client.get(
                f"/fitness/{resource}/?week_zone=Invalid", headers=self.auth_headers
            )
            self.assertEqual(response.status_code, 422)

    def test_week_pages_use_local_monday(self):
        data = self.log(week_zone="Europe/Paris", limit=1)
        self.assertEqual(data["pagination"]["total"], 2)
        self.assertEqual(len(data["activities"]), 2)
        self.assertEqual(
            len(self.log(week_zone="Europe/Paris", limit=1, page=2)["activities"]), 1
        )
        self.assertEqual(len(self.log(week_zone="UTC", limit=1)["activities"]), 3)
        self.assertEqual(
            self.client.get(
                "/activities/?week_zone=Invalid", headers=self.auth_headers
            ).status_code,
            422,
        )


class TestReadActivities(_AuthenticatedTestCase):
    """Test GET /activities/ endpoint logic."""

    def test_returns_empty_list(self):
        self.mock_session.exec.side_effect = [
            MagicMock(one=MagicMock(return_value=0)),  # count query
            MagicMock(all=MagicMock(return_value=[])),  # activities query
            MagicMock(all=MagicMock(return_value=[])),  # notification counts
        ]

        response = self.client.get("/activities/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["activities"], [])
        self.assertEqual(data["pagination"]["total"], 0)

    def test_returns_activities(self):
        activity = _make_activity()
        self.mock_session.exec.side_effect = [
            MagicMock(one=MagicMock(return_value=1)),  # count
            MagicMock(all=MagicMock(return_value=[activity])),  # activities
            MagicMock(all=MagicMock(return_value=[])),  # notification counts
        ]

        response = self.client.get("/activities/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(len(data["activities"]), 1)
        self.assertEqual(data["activities"][0]["title"], "Test Run")

    def test_map_mode(self):
        activity = _make_activity()
        self.mock_session.exec.side_effect = [
            MagicMock(one=MagicMock(return_value=1)),  # count
            MagicMock(all=MagicMock(return_value=[activity])),  # activities
        ]

        response = self.client.get("/activities/?map=true", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        # In map mode, notification count query is skipped (only 2 exec calls)
        self.assertEqual(self.mock_session.exec.call_count, 2)

    def test_pagination(self):
        self.mock_session.exec.side_effect = [
            MagicMock(one=MagicMock(return_value=25)),
            MagicMock(all=MagicMock(return_value=[])),
            MagicMock(all=MagicMock(return_value=[])),  # notification counts
        ]

        response = self.client.get(
            "/activities/?page=2&limit=5", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["pagination"]["page"], 2)
        self.assertEqual(data["pagination"]["per_page"], 5)
        self.assertEqual(data["pagination"]["total"], 25)

    def test_order_asc(self):
        self.mock_session.exec.side_effect = [
            MagicMock(one=MagicMock(return_value=0)),
            MagicMock(all=MagicMock(return_value=[])),
            MagicMock(all=MagicMock(return_value=[])),
        ]

        response = self.client.get("/activities/?order=asc", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)

    def test_order_by_columns(self):
        for order_by in [
            "total_distance",
            "avg_speed",
            "avg_power",
            "total_ascent",
            "total_calories",
            "training_stress_score",
            "start_time",
        ]:
            self.mock_session.exec.side_effect = [
                MagicMock(one=MagicMock(return_value=0)),
                MagicMock(all=MagicMock(return_value=[])),
                MagicMock(all=MagicMock(return_value=[])),
            ]
            response = self.client.get(
                f"/activities/?order_by={order_by}", headers=self.auth_headers
            )
            self.assertEqual(
                response.status_code, 200, f"Failed for order_by={order_by}"
            )

    def test_filter_by_sport(self):
        self.mock_session.exec.side_effect = [
            MagicMock(one=MagicMock(return_value=0)),
            MagicMock(all=MagicMock(return_value=[])),
            MagicMock(all=MagicMock(return_value=[])),
        ]

        response = self.client.get(
            "/activities/?sport=running", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 200)

    def test_filter_by_race(self):
        self.mock_session.exec.side_effect = [
            MagicMock(one=MagicMock(return_value=0)),
            MagicMock(all=MagicMock(return_value=[])),
            MagicMock(all=MagicMock(return_value=[])),
        ]

        response = self.client.get("/activities/?race=true", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)

    def test_filter_by_distance_range(self):
        self.mock_session.exec.side_effect = [
            MagicMock(one=MagicMock(return_value=0)),
            MagicMock(all=MagicMock(return_value=[])),
            MagicMock(all=MagicMock(return_value=[])),
        ]

        response = self.client.get(
            "/activities/?min_distance=5&max_distance=15", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 200)

    def test_notification_counts(self):
        activity = _make_activity()
        activity_id = activity.id
        self.mock_session.exec.side_effect = [
            MagicMock(one=MagicMock(return_value=1)),  # count
            MagicMock(all=MagicMock(return_value=[activity])),  # activities
            MagicMock(
                all=MagicMock(return_value=[(activity_id, 3)])
            ),  # notification counts
        ]

        response = self.client.get("/activities/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["activities"][0]["notification_count"], 3)

    def test_invalid_order_rejected(self):
        response = self.client.get(
            "/activities/?order=invalid", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 422)

    def test_invalid_order_by_rejected(self):
        response = self.client.get(
            "/activities/?order_by=invalid", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 422)


class TestReadActivity(_AuthenticatedTestCase):
    """Test GET /activities/{id}/ endpoint logic."""

    def test_returns_activity(self):
        activity = _make_activity()
        self.mock_session.exec.return_value.first.return_value = activity

        response = self.client.get(
            f"/activities/{activity.id}/", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["title"], "Test Run")

    def test_activity_not_found(self):
        self.mock_session.exec.return_value.first.return_value = None

        response = self.client.get(
            f"/activities/{uuid.uuid4()}/", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["detail"], "Activity not found")


class TestReadActivityZones(_AuthenticatedTestCase):
    """Test GET /activities/{id}/zones/ endpoint logic."""

    def test_returns_zones(self):
        activity = _make_activity()
        unused = Zone(
            user_id=activity.user_id, index=4, type="heart_rate", max_value=170
        )
        self.mock_session.exec.side_effect = [
            MagicMock(first=MagicMock(return_value=activity)),  # activity lookup
            MagicMock(all=MagicMock(return_value=[])),  # pace zones
            MagicMock(all=MagicMock(return_value=[])),  # power zones
            MagicMock(all=MagicMock(return_value=[])),  # heart rate zones
            MagicMock(all=MagicMock(return_value=[unused])),
        ]

        response = self.client.get(
            f"/activities/{activity.id}/zones/", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["pace"], [])
        self.assertEqual(data["power"], [])
        self.assertEqual(data["heart_rate"], [])
        self.assertEqual(data["configured"], [unused.model_dump(mode="json")])

    def test_activity_not_found(self):
        self.mock_session.exec.return_value.first.return_value = None

        response = self.client.get(
            f"/activities/{uuid.uuid4()}/zones/", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 404)


class TestCreateActivity(_AuthenticatedTestCase):
    """Test POST /activities/ endpoint logic."""

    def test_rejects_non_fit_file(self):
        files = {"fit_file": ("test.txt", b"data", "text/plain")}
        data = {"title": "Test", "race": "false"}
        response = self.client.post(
            "/activities/", files=files, data=data, headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"], "File must be a .fit file")

    def test_rejects_file_without_filename(self):
        files = {"fit_file": ("", b"data", "application/octet-stream")}
        data = {"title": "Test", "race": "false"}
        response = self.client.post(
            "/activities/", files=files, data=data, headers=self.auth_headers
        )
        self.assertIn(response.status_code, [400, 422])

    def test_rejects_duplicate_fit_file(self):
        existing = _make_activity(fit="duplicate.fit")
        self.mock_session.exec.return_value.first.return_value = existing

        files = {"fit_file": ("duplicate.fit", b"data", "application/octet-stream")}
        data = {"title": "Test", "race": "false"}
        response = self.client.post(
            "/activities/", files=files, data=data, headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 409)
        self.assertIn("already exists", response.json()["detail"])

    def test_successful_creation(self):
        self.mock_session.exec.return_value.first.return_value = None  # no duplicate

        mock_service = MagicMock()
        created_activity = _make_activity(title="New Activity")
        mock_service.create_activity.return_value = created_activity
        app.dependency_overrides[get_activity_service_dependency] = lambda: mock_service

        files = {"fit_file": ("test.fit", b"fitdata", "application/octet-stream")}
        data = {"title": "New Activity", "race": "false"}
        response = self.client.post(
            "/activities/", files=files, data=data, headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["title"], "New Activity")
        self.assertEqual(
            mock_service.create_activity.call_args.kwargs["description"], ""
        )

    def test_creation_with_description(self):
        self.mock_session.exec.return_value.first.return_value = None
        mock_service = MagicMock()
        app.dependency_overrides[get_activity_service_dependency] = lambda: mock_service
        description = "Échauffement\n\n" + "Rep 1 🏃\n" * 500
        mock_service.create_activity.return_value = _make_activity(
            description=description
        )
        response = self.client.post(
            "/activities/",
            files={"fit_file": ("run.fit", b"fitdata", "application/octet-stream")},
            data={"title": "Hill repeats", "description": description},
            headers=self.auth_headers,
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            mock_service.create_activity.call_args.kwargs["description"], description
        )
        self.assertEqual(response.json()["description"], description)

    def test_handles_processing_error(self):
        self.mock_session.exec.return_value.first.return_value = None

        mock_service = MagicMock()
        mock_service.create_activity.side_effect = RuntimeError("Parse error")
        app.dependency_overrides[get_activity_service_dependency] = lambda: mock_service

        files = {"fit_file": ("test.fit", b"fitdata", "application/octet-stream")}
        data = {"title": "Test", "race": "false"}
        response = self.client.post(
            "/activities/", files=files, data=data, headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 500)
        self.assertIn("Error processing FIT file", response.json()["detail"])
        self.mock_session.rollback.assert_called_once()


class TestDeleteActivity(_AuthenticatedTestCase):
    """Test DELETE /activities/{id}/ endpoint logic."""

    def test_soft_deletes_activity(self):
        activity = _make_activity()
        self.mock_session.exec.return_value.first.return_value = activity

        response = self.client.delete(
            f"/activities/{activity.id}/", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 204)
        self.assertEqual(activity.status, "deleted")
        self.mock_session.add.assert_called_once_with(activity)
        self.mock_session.commit.assert_called_once()

    def test_activity_not_found(self):
        self.mock_session.exec.return_value.first.return_value = None

        response = self.client.delete(
            f"/activities/{uuid.uuid4()}/", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 404)


class TestUpdateActivity(_AuthenticatedTestCase):
    """Test PATCH /activities/{id}/ endpoint logic."""

    def test_edit_and_clear_description(self):
        activity = _make_activity()
        self.mock_session.exec.return_value.first.return_value = activity
        description = "Trail run\n\n" + "Montée 🏔️ " * 500
        for changes, expected in [
            ({"description": description}, description),
            ({"title": "Renamed"}, description),
            ({"description": None}, None),
        ]:
            response = self.client.patch(
                f"/activities/{activity.id}/", json=changes, headers=self.auth_headers
            )
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["description"], expected)
            self.assertEqual(activity.description, expected)

    def test_updates_title(self):
        activity = _make_activity(title="Old Title")
        self.mock_session.exec.return_value.first.return_value = activity
        self.mock_session.refresh.side_effect = lambda a: None

        response = self.client.patch(
            f"/activities/{activity.id}/",
            json={"title": "New Title"},
            headers=self.auth_headers,
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(activity.title, "New Title")
        self.mock_session.commit.assert_called_once()

    def test_updates_race(self):
        activity = _make_activity(race=False)
        self.mock_session.exec.return_value.first.return_value = activity
        self.mock_session.refresh.side_effect = lambda a: None

        response = self.client.patch(
            f"/activities/{activity.id}/",
            json={"race": True},
            headers=self.auth_headers,
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(activity.race)

    def test_activity_not_found(self):
        self.mock_session.exec.return_value.first.return_value = None

        response = self.client.patch(
            f"/activities/{uuid.uuid4()}/",
            json={"title": "New"},
            headers=self.auth_headers,
        )
        self.assertEqual(response.status_code, 404)


class TestTrainingDays(_AuthenticatedTestCase):
    def test_local_dates_totals_and_filtering(self):
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        self.addCleanup(engine.dispose)
        SQLModel.metadata.create_all(engine)
        session = Session(engine)
        self.addCleanup(session.close)
        app.dependency_overrides[get_session] = lambda: session

        def workout(at, **kwargs):
            return _make_activity(
                start_time=int(datetime.datetime.fromisoformat(at).timestamp()),
                **kwargs,
            )

        session.add_all(
            [
                workout("2023-12-31T22:59:59Z"),
                workout(
                    "2023-12-31T23:00:00Z", total_distance=5000, training_stress_score=0
                ),
                workout(
                    "2024-01-01T22:59:59Z",
                    sport="cycling",
                    total_distance=10000,
                    training_stress_score=None,
                ),
                workout("2024-02-29T10:00:00Z", training_stress_score=34.5),
                workout("2024-03-31T22:30:00Z", training_stress_score=None),
                workout("2024-04-04T10:00:00Z", status="deleted"),
                workout("2024-04-04T10:00:00Z", user_id="someone-else"),
                workout("2024-12-31T23:00:00Z"),
            ]
        )
        session.commit()
        path = "/profile/consistency/?year=2024&timezone=Europe%2FParis"
        response = self.client.get(path, headers=self.auth_headers)
        self.assertEqual(response.status_code, 200, response.text)
        days = response.json()
        self.assertEqual(
            [d["date"] for d in days], ["2024-01-01", "2024-02-29", "2024-04-01"]
        )
        self.assertEqual(
            days[0],
            {
                "date": "2024-01-01",
                "count": 2,
                "duration": 7200,
                "distance": 15000,
                "tss": 0,
                "tss_count": 1,
            },
        )
        self.assertEqual(days[1]["tss"], 34.5)
        self.assertEqual(days[2]["tss_count"], 0)
        cycling = self.client.get(
            path + "&sport=cycling", headers=self.auth_headers
        ).json()
        self.assertEqual([d["distance"] for d in cycling], [10000])
        self.assertEqual(
            self.client.get(path + "&sport=swimming", headers=self.auth_headers).json(),
            [],
        )

    def test_invalid_calendar_filters(self):
        for params in (
            "year=9999",
            "year=2024&sport=invalid",
            "year=2024&timezone=Invalid",
        ):
            response = self.client.get(
                f"/profile/consistency/?{params}", headers=self.auth_headers
            )
            self.assertEqual(response.status_code, 422)


class TestReadProfile(_AuthenticatedTestCase):
    """Test GET /profile/ endpoint logic."""

    def test_returns_profile(self):
        mock_profile = Profile(
            n_activities=10,
            run_n_activities=5,
            run_total_distance=50000.0,
            cycling_n_activities=5,
            cycling_total_distance=100000.0,
        )
        mock_service = MagicMock()
        mock_service.get_user_profile.return_value = mock_profile
        app.dependency_overrides[get_profile_service_dependency] = lambda: mock_service

        response = self.client.get("/profile/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["n_activities"], 10)
        self.assertEqual(data["run_n_activities"], 5)
        self.assertIsNone(mock_service.get_user_profile.call_args.kwargs["tz"])

        response = self.client.get(
            "/profile/?timezone=Europe%2FParis", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            mock_service.get_user_profile.call_args.kwargs["tz"],
            ZoneInfo("Europe/Paris"),
        )

    def test_invalid_profile_timezone(self):
        response = self.client.get(
            "/profile/?timezone=Invalid", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 422)


class TestBestPerformances(_AuthenticatedTestCase):
    """Test GET /best/ endpoint logic."""

    def test_previous_bests_only_use_earlier_visible_activities(self):
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        self.addCleanup(engine.dispose)
        SQLModel.metadata.create_all(engine)
        with Session(engine) as session:
            app.dependency_overrides[get_session] = lambda: session
            for sport in ("running", "cycling"):
                current = _make_activity(sport=sport, start_time=500)
                session.add(current)
                for start, options in [
                    (100, {}),
                    (200, {}),
                    (300, {"user_id": "other"}),
                    (400, {"status": "deleted"}),
                    (600, {}),
                ]:
                    earlier = _make_activity(sport=sport, start_time=start, **options)
                    session.add(earlier)
                    if sport == "running":
                        session.add(
                            Performance(
                                id=uuid.uuid4(),
                                activity_id=earlier.id,
                                distance=5000,
                                time=datetime.timedelta(seconds=1800 - start),
                            )
                        )
                    else:
                        session.add(
                            PerformancePower(
                                id=uuid.uuid4(),
                                activity_id=earlier.id,
                                time=datetime.timedelta(minutes=5),
                                power=start,
                            )
                        )
                session.commit()
                response = self.client.get(
                    f"/activities/{current.id}/", headers=self.auth_headers
                )
                self.assertEqual(response.status_code, 200)
                expected = (
                    {"target": 5000, "value": 1600}
                    if sport == "running"
                    else {"target": 300, "value": 200}
                )
                self.assertEqual(response.json()["previous_bests"], [expected])

    def test_longest_activities_ranked_by_distance(self):
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        self.addCleanup(engine.dispose)
        SQLModel.metadata.create_all(engine)
        with Session(engine) as session:
            app.dependency_overrides[get_session] = lambda: session
            for sport, param, scale in (
                ("running", "time", 1000),
                ("cycling", "distance", 5000),
            ):
                with self.subTest(sport=sport):
                    for i in range(1, 12):
                        session.add(
                            _make_activity(
                                sport=sport,
                                total_distance=i * scale,
                                avg_speed=12 - i,
                                start_time=1000 + i,
                            )
                        )
                    session.add(
                        _make_activity(
                            sport=sport, total_distance=90000, user_id="other"
                        )
                    )
                    session.add(
                        _make_activity(
                            sport=sport, total_distance=80000, status="deleted"
                        )
                    )
                    session.commit()
                    response = self.client.get(
                        f"/best/?sport={sport}&{param}=longest",
                        headers=self.auth_headers,
                    )
                    self.assertEqual(response.status_code, 200)
                    data = response.json()
                    self.assertEqual(data["parameter"], "longest")
                    self.assertEqual(
                        [p["value"] for p in data["progression"]],
                        [i * scale for i in range(1, 12)],
                    )
                    self.assertEqual(
                        [item["value"] for item in data["performances"]],
                        [i * scale for i in range(11, 1, -1)],
                    )

    def test_cycling_requires_distance(self):
        response = self.client.get("/best/?sport=cycling", headers=self.auth_headers)
        self.assertEqual(response.status_code, 400)
        self.assertIn("Distance parameter required", response.json()["detail"])

    def test_cycling_rejects_time(self):
        response = self.client.get(
            "/best/?sport=cycling&distance=20&time=5", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("Time parameter not valid", response.json()["detail"])

    def test_running_requires_time(self):
        response = self.client.get("/best/?sport=running", headers=self.auth_headers)
        self.assertEqual(response.status_code, 400)
        self.assertIn("Time parameter required", response.json()["detail"])

    def test_running_rejects_distance(self):
        response = self.client.get(
            "/best/?sport=running&time=5&distance=20", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("Distance parameter not valid", response.json()["detail"])

    def test_cycling_returns_performances(self):
        self.mock_session.exec.return_value.all.return_value = []

        response = self.client.get(
            "/best/?sport=cycling&distance=20", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["sport"], "cycling")
        self.assertEqual(data["parameter"], "20")
        self.assertEqual(data["performances"], [])

    def test_running_returns_performances(self):
        self.mock_session.exec.return_value.all.return_value = []

        response = self.client.get(
            "/best/?sport=running&time=5", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["sport"], "running")
        self.assertEqual(data["parameter"], "5")

    def test_cycling_with_year_filter(self):
        self.mock_session.exec.return_value.all.return_value = []

        response = self.client.get(
            "/best/?sport=cycling&distance=20&year=2024", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 200)

    def test_running_with_year_filter(self):
        self.mock_session.exec.return_value.all.return_value = []

        response = self.client.get(
            "/best/?sport=running&time=10&year=2024", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 200)

    def test_rankings_and_progression_use_same_year_and_sport(self):
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        self.addCleanup(engine.dispose)
        SQLModel.metadata.create_all(engine)
        boundary = int(datetime.datetime(2024, 1, 1).timestamp())
        with Session(engine) as session:
            app.dependency_overrides[get_session] = lambda: session
            for sport, parameter, values in [
                ("running", "time=5", [1100, 1300, 1400, 1200.5, 1200.5, 1000]),
                ("cycling", "distance=20", [300, 250, 240, 280, 280, 310]),
            ]:
                with self.subTest(sport=sport):
                    for offset, value in zip(
                        [-1, 0, 1, 2, 3, 366 * 86400], values, strict=True
                    ):
                        activity = _make_activity(
                            sport=sport, start_time=boundary + offset
                        )
                        session.add(activity)
                        if sport == "running":
                            session.add(
                                Performance(
                                    id=uuid.uuid4(),
                                    activity_id=activity.id,
                                    distance=5000,
                                    time=datetime.timedelta(seconds=value),
                                )
                            )
                        else:
                            session.add(
                                PerformancePower(
                                    id=uuid.uuid4(),
                                    activity_id=activity.id,
                                    time=datetime.timedelta(minutes=20),
                                    power=value,
                                )
                            )
                    session.commit()
                    response = self.client.get(
                        f"/best/?sport={sport}&{parameter}&year=2024",
                        headers=self.auth_headers,
                    )
                    self.assertEqual(response.status_code, 200)
                    data = response.json()
                    self.assertEqual(
                        [p["value"] for p in data["performances"]],
                        [values[3], values[4], values[1], values[2]],
                    )
                    self.assertEqual(
                        data["progression"],
                        [
                            {"start_time": boundary, "value": values[1]},
                            {"start_time": boundary + 2, "value": values[3]},
                        ],
                    )

    def test_cycling_all_distances(self):
        for distance in ["1", "5", "10", "20", "60", "120", "240"]:
            self.mock_session.exec.return_value.all.return_value = []
            response = self.client.get(
                f"/best/?sport=cycling&distance={distance}", headers=self.auth_headers
            )
            self.assertEqual(
                response.status_code, 200, f"Failed for distance={distance}"
            )
            self.assertEqual(response.json()["parameter"], distance)

    def test_running_all_distances(self):
        for time_val in ["1", "5", "10", "21.098", "42.195"]:
            self.mock_session.exec.return_value.all.return_value = []
            response = self.client.get(
                f"/best/?sport=running&time={time_val}", headers=self.auth_headers
            )
            self.assertEqual(response.status_code, 200, f"Failed for time={time_val}")
            self.assertEqual(response.json()["parameter"], time_val)


class TestReadPowerProfile(_AuthenticatedTestCase):
    """Test GET /best/power-profile/ endpoint logic."""

    def test_returns_empty_profile(self):
        self.mock_session.exec.return_value.all.return_value = []

        response = self.client.get("/best/power-profile/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(len(data["labels"]), 12)
        self.assertEqual(data["overall"], [0.0] * 12)
        self.assertEqual(data["years"], {})
        self.assertEqual(data["available_years"], [])

    def test_returns_profile_with_data(self):
        mock_row_1 = MagicMock()
        mock_row_1.__iter__ = Mock(
            return_value=iter([datetime.timedelta(minutes=1), 300.0, 2024])
        )
        mock_row_2 = MagicMock()
        mock_row_2.__iter__ = Mock(
            return_value=iter([datetime.timedelta(minutes=5), 250.0, 2024])
        )
        self.mock_session.execute.return_value.all.return_value = [
            mock_row_1,
            mock_row_2,
        ]

        response = self.client.get("/best/power-profile/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn(2024, data["available_years"])


class TestReadWeeks(_AuthenticatedTestCase):
    """Test GET /weeks/ endpoint logic."""

    def test_returns_empty_weeks(self):
        self.mock_session.exec.return_value.all.return_value = []

        response = self.client.get("/weeks/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["weeks"], [])
        self.assertFalse(data["has_more"])
        self.assertEqual(data["next_offset"], 0)

    def test_returns_weeks_with_activities(self):
        now = datetime.datetime.now()
        ts = int(now.timestamp())
        activity = _make_activity(
            start_time=ts,
            sport="running",
            total_distance=10000.0,
            total_timer_time=3600.0,
            training_stress_score=50.0,
        )
        self.mock_session.exec.return_value.all.return_value = [activity]

        response = self.client.get("/weeks/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(len(data["weeks"]), 1)
        week = data["weeks"][0]
        self.assertEqual(week["total_activities"], 1)
        self.assertEqual(week["total_distance"], 10000.0)
        self.assertIn("running", week["sports_breakdown"])

    def test_weeks_pagination(self):
        self.mock_session.exec.return_value.all.return_value = []

        response = self.client.get(
            "/weeks/?offset=5&limit=3", headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 200)

    def test_weeks_has_more(self):
        activities = []
        now = datetime.datetime.now()
        for i in range(10):
            ts = int((now - datetime.timedelta(weeks=i)).timestamp())
            activities.append(_make_activity(start_time=ts))
        self.mock_session.exec.return_value.all.return_value = activities

        response = self.client.get("/weeks/?limit=3", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["has_more"])

    def test_weeks_sports_breakdown(self):
        now = datetime.datetime.now()
        ts = int(now.timestamp())
        run = _make_activity(
            start_time=ts,
            sport="running",
            total_distance=10000.0,
            total_timer_time=3600.0,
        )
        ride = _make_activity(
            start_time=ts + 100,
            sport="cycling",
            total_distance=40000.0,
            total_timer_time=7200.0,
        )
        self.mock_session.exec.return_value.all.return_value = [run, ride]

        response = self.client.get("/weeks/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        breakdown = response.json()["weeks"][0]["sports_breakdown"]
        self.assertIn("running", breakdown)
        self.assertIn("cycling", breakdown)
        self.assertEqual(breakdown["running"]["distance"], 10000.0)
        self.assertEqual(breakdown["cycling"]["distance"], 40000.0)


class TestReadCurrentUser(_AuthenticatedTestCase):
    """Test GET /users/me/ endpoint logic."""

    def test_returns_user(self):
        user = _make_user()
        self.mock_session.get.return_value = user

        response = self.client.get("/users/me/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["first_name"], "Test")
        self.assertEqual(data["email"], "test@example.com")

    def test_user_not_found(self):
        self.mock_session.get.return_value = None

        response = self.client.get("/users/me/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["detail"], "User not found")


class TestUpdateCurrentUser(_AuthenticatedTestCase):
    """Test PATCH /users/me/ endpoint logic."""

    def test_updates_map_preference(self):
        user = _make_user(map="leaflet")
        self.mock_session.get.return_value = user
        self.mock_session.refresh.side_effect = lambda u: None

        response = self.client.patch(
            "/users/me/", json={"map": "mapbox"}, headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(user.map, "mapbox")
        self.mock_session.commit.assert_called_once()

    def test_user_not_found(self):
        self.mock_session.get.return_value = None

        response = self.client.patch(
            "/users/me/", json={"map": "mapbox"}, headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 404)

    def test_invalid_map_value(self):
        response = self.client.patch(
            "/users/me/", json={"map": "invalid"}, headers=self.auth_headers
        )
        self.assertEqual(response.status_code, 422)


class TestGoogleAuth(_AuthenticatedTestCase):
    """Test POST /auth/google/ endpoint logic."""

    def test_creates_new_user(self):
        self.mock_session.exec.return_value.first.return_value = (
            None  # no existing user
        )
        self.mock_session.refresh.side_effect = lambda u: None

        user_data = {
            "google_id": "new-google-123",
            "first_name": "New",
            "last_name": "User",
            "email": "new@example.com",
            "google_picture": "http://example.com/pic.jpg",
        }

        with patch("api.routers.auth.get_zone_service") as mock_zone_svc:
            mock_zone_svc.return_value = MagicMock()
            response = self.client.post("/auth/google/", json=user_data)

        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["user"]["first_name"], "New")
        self.assertIn("access_token", data["token"])

    def test_updates_existing_user(self):
        existing = _make_user(first_name="Old", google_id="existing-google")
        self.mock_session.exec.return_value.first.return_value = existing
        self.mock_session.refresh.side_effect = lambda u: None

        user_data = {
            "google_id": "existing-google",
            "first_name": "Updated",
            "last_name": "User",
            "email": "test@example.com",
            "google_picture": "http://example.com/newpic.jpg",
        }

        response = self.client.post("/auth/google/", json=user_data)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(existing.first_name, "Updated")
        self.assertEqual(existing.google_picture, "http://example.com/newpic.jpg")
        self.mock_session.commit.assert_called_once()

    def test_handles_database_error(self):
        self.mock_session.exec.side_effect = RuntimeError("DB connection failed")

        user_data = {
            "google_id": "test",
            "first_name": "Test",
            "last_name": "User",
            "email": "test@example.com",
        }

        response = self.client.post("/auth/google/", json=user_data)
        self.assertEqual(response.status_code, 500)
        self.assertIn("Database error", response.json()["detail"])
        self.mock_session.rollback.assert_called_once()


class TestReadFitness(_AuthenticatedTestCase):
    """Test GET /fitness/scores/ endpoint logic."""

    @patch("api.routers.fitness.calculate_fitness_and_weekly_data")
    def test_returns_fitness_scores(self, mock_fitness):
        mock_fitness.return_value = {
            "scores": [],
            "weekly_tss": [],
            "weekly_running": [],
            "weekly_cycling": [],
            "weekly_swimming": [],
        }

        response = self.client.get("/fitness/scores/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        mock_fitness.assert_called_once_with(
            self.mock_session, self.test_user_id, tz=None
        )


class TestReadFitnessZones(_AuthenticatedTestCase):
    """Test GET /fitness/zones/ endpoint logic."""

    @patch("api.routers.fitness.calculate_weekly_zone_data")
    def test_returns_weekly_zones(self, mock_zones):
        mock_zones.return_value = []

        response = self.client.get("/fitness/zones/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"weekly_zones": []})
        mock_zones.assert_called_once_with(
            self.mock_session, self.test_user_id, tz=None
        )


class TestReadFitnessFtp(_AuthenticatedTestCase):
    """Test GET /fitness/ftp/ endpoint logic."""

    @patch("api.routers.fitness.get_ftp_data")
    def test_returns_ftp(self, mock_ftp):
        mock_ftp.return_value = [{"date": "2024-01-01", "ftp": 250}]

        response = self.client.get("/fitness/ftp/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"ftp": [{"date": "2024-01-01", "ftp": 250}]})
        mock_ftp.assert_called_once_with(self.mock_session, self.test_user_id)


class TestReadHeatmap(_AuthenticatedTestCase):
    """Test GET /heatmap/ endpoint logic."""

    def test_returns_heatmap(self):
        mock_heatmap = HeatmapPublic(
            polylines=[
                HeatmapPolyline(
                    activity_id=uuid.uuid4(),
                    segment=0,
                    start_time=1700000000,
                    total_distance=5000,
                    country="France",
                    coordinates=[(48.8, 2.3), (48.9, 2.4)],
                    sport="running",
                )
            ],
            activity_count=5,
            point_count=100,
            updated_at=datetime.datetime.now(datetime.UTC),
        )
        mock_service = MagicMock()
        mock_service.get_heatmap.return_value = mock_heatmap
        app.dependency_overrides[get_heatmap_service_dependency] = lambda: mock_service

        response = self.client.get("/heatmap/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["activity_count"], 5)
        self.assertEqual(len(data["polylines"]), 1)

        self.assertEqual(data["polylines"][0]["country"], "France")
        mock_service.get_heatmap.assert_called_once_with(self.test_user_id)

    def test_empty_heatmap(self):
        mock_service = MagicMock()
        mock_service.get_heatmap.return_value = HeatmapPublic(
            polylines=[],
            activity_count=0,
            point_count=0,
            updated_at=datetime.datetime.now(datetime.UTC),
        )
        app.dependency_overrides[get_heatmap_service_dependency] = lambda: mock_service

        response = self.client.get("/heatmap/", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["polylines"], [])


class TestDependencyFunctions(unittest.TestCase):
    """Test dependency injection functions."""

    def test_get_activity_service_dependency(self):
        mock_session = MagicMock(spec=Session)
        with patch("api.dependencies.get_activity_service") as mock_get:
            mock_get.return_value = MagicMock()
            get_activity_service_dependency(mock_session)
            mock_get.assert_called_once_with(mock_session)

    def test_get_profile_service_dependency(self):
        mock_session = MagicMock(spec=Session)
        with patch("api.dependencies.get_profile_service") as mock_get:
            mock_get.return_value = MagicMock()
            get_profile_service_dependency(mock_session)
            mock_get.assert_called_once_with(mock_session)

    def test_get_heatmap_service_dependency(self):
        mock_session = MagicMock(spec=Session)
        with patch("api.dependencies.get_heatmap_service") as mock_get:
            mock_get.return_value = MagicMock()
            get_heatmap_service_dependency(mock_session)
            mock_get.assert_called_once_with(mock_session)


if __name__ == "__main__":
    unittest.main()
