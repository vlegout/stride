import datetime
import math
import os
import uuid
from unittest.mock import Mock, patch

import pytest
from api.model import Location, Tracepoint
from api.services.storage import create_s3_client
from api.utils import (
    generate_random_string,
    get_activity_location,
    get_delta_lat_lon,
    get_lat_lon,
    get_uuid,
)
from hypothesis import assume, given
from hypothesis import strategies as st
from hypothesis.strategies import composite


@composite
def tracepoint_strategy(draw):
    return Tracepoint(
        id=draw(st.uuids()),
        activity_id=draw(st.uuids()),
        lat=draw(
            st.floats(
                min_value=-90.0,
                max_value=90.0,
                allow_nan=False,
                allow_infinity=False,
            )
        ),
        lon=draw(
            st.floats(
                min_value=-179.9,
                max_value=179.9,
                allow_nan=False,
                allow_infinity=False,
            )
        ),
        timestamp=datetime.datetime.fromtimestamp(
            draw(st.integers(min_value=0, max_value=36000))
        ),
        distance=draw(
            st.floats(
                min_value=0.0,
                max_value=100000.0,
                allow_nan=False,
                allow_infinity=False,
            )
        ),
        heart_rate=draw(st.integers(min_value=0, max_value=300)),
        speed=draw(
            st.floats(
                min_value=0.0, max_value=50.0, allow_nan=False, allow_infinity=False
            )
        ),
    )


class TestGetLatLon:
    def test_empty_points(self):
        lat, lon = get_lat_lon([])
        assert lat == 0.0
        assert lon == 0.0

    @given(st.lists(st.nothing(), min_size=0, max_size=0))
    def test_empty_points_property(self, empty_list):
        lat, lon = get_lat_lon(empty_list)
        assert lat == 0.0
        assert lon == 0.0

    def test_single_point(self):
        tracepoint = Tracepoint(
            id=uuid.uuid4(),
            activity_id=uuid.uuid4(),
            lat=47.2183,
            lon=-1.5536,
            timestamp=datetime.datetime.fromtimestamp(0),
            distance=0.0,
            heart_rate=150,
            speed=5.0,
        )
        lat, lon = get_lat_lon([tracepoint])
        assert lat == pytest.approx(47.2183, abs=0.001)
        assert lon == pytest.approx(-1.5536, abs=0.001)

    @given(st.lists(tracepoint_strategy(), min_size=0, max_size=0))  # type: ignore[call-arg]
    def test_empty_property(self, empty_tracepoints):
        lat, lon = get_lat_lon(empty_tracepoints)
        assert lat == 0.0
        assert lon == 0.0

    def test_multiple_points(self):
        points = [
            Tracepoint(
                id=uuid.uuid4(),
                activity_id=uuid.uuid4(),
                lat=47.2183,
                lon=-1.5536,
                timestamp=datetime.datetime.fromtimestamp(0),
                distance=0.0,
                heart_rate=150,
                speed=5.0,
            ),
            Tracepoint(
                id=uuid.uuid4(),
                activity_id=uuid.uuid4(),
                lat=47.2200,
                lon=-1.5500,
                timestamp=datetime.datetime.fromtimestamp(100),
                distance=100.0,
                heart_rate=155,
                speed=5.2,
            ),
        ]
        lat, lon = get_lat_lon(points)
        assert 47.21 < lat < 47.23
        assert -1.56 < lon < -1.54

    @given(st.lists(tracepoint_strategy(), min_size=2, max_size=5))  # type: ignore[call-arg]
    def test_multiple_points_property(self, tracepoints):
        lat, lon = get_lat_lon(tracepoints)
        assert math.isfinite(lat)
        assert math.isfinite(lon)
        assert isinstance(lat, float)
        assert isinstance(lon, float)


class TestGetDeltaLatLon:
    def test_calculates_correct_deltas(self):
        lat = 47.2183
        max_distance = 1000.0

        delta_lat, delta_lon = get_delta_lat_lon(lat, max_distance)

        assert delta_lat > 0
        assert delta_lon > 0
        assert delta_lat == pytest.approx(0.009, abs=0.001)
        assert delta_lon > delta_lat

    @given(
        st.floats(
            min_value=-89.9, max_value=89.9, allow_nan=False, allow_infinity=False
        ),
        st.floats(
            min_value=1.0, max_value=100000.0, allow_nan=False, allow_infinity=False
        ),
    )
    def test_property_returns_positive_deltas(self, lat, max_distance):
        delta_lat, delta_lon = get_delta_lat_lon(lat, max_distance)
        assert delta_lat > 0
        assert delta_lon > 0


class TestGetUuid:
    def test_deterministic(self):
        filename = "test_activity.fit"
        uuid1 = get_uuid(filename)
        uuid2 = get_uuid(filename)

        assert uuid1 == uuid2
        assert isinstance(uuid1, uuid.UUID)

    @given(st.text(min_size=1, max_size=100))
    def test_deterministic_property(self, filename):
        uuid1 = get_uuid(filename)
        uuid2 = get_uuid(filename)
        assert uuid1 == uuid2
        assert isinstance(uuid1, uuid.UUID)

    def test_different_filenames(self):
        uuid1 = get_uuid("file1.fit")
        uuid2 = get_uuid("file2.fit")
        assert uuid1 != uuid2

    @given(st.text(min_size=1, max_size=100), st.text(min_size=1, max_size=100))
    def test_different_filenames_property(self, filename1, filename2):
        assume(os.path.basename(filename1) != os.path.basename(filename2))
        uuid1 = get_uuid(filename1)
        uuid2 = get_uuid(filename2)
        assert uuid1 != uuid2


class TestGetActivityLocation:
    def test_no_location_found(self):
        mock_session = Mock()
        mock_result = Mock()
        mock_result.first.return_value = None
        mock_session.exec.return_value = mock_result

        city, subdivision, country = get_activity_location(
            mock_session, 47.2183, -1.5536
        )

        mock_session.exec.assert_called_once()
        assert city is None
        assert subdivision is None
        assert country is None

    def test_location_found(self):
        location = Location(
            id=uuid.uuid4(),
            lat=47.2180,
            lon=-1.5540,
            city="Nantes",
            subdivision="Loire-Atlantique",
            country="France",
        )

        mock_session = Mock()
        mock_result = Mock()
        mock_result.first.return_value = location
        mock_session.exec.return_value = mock_result

        city, subdivision, country = get_activity_location(
            mock_session, 47.2183, -1.5536
        )

        mock_session.exec.assert_called_once()
        assert city == "Nantes"
        assert subdivision == "Loire-Atlantique"
        assert country == "France"


class TestGenerateRandomString:
    def test_default_length(self):
        result = generate_random_string()
        assert len(result) == 8
        assert result.isalnum()

    def test_custom_length(self):
        result = generate_random_string(16)
        assert len(result) == 16
        assert result.isalnum()

    def test_randomness(self):
        result1 = generate_random_string()
        result2 = generate_random_string()
        assert result1 != result2


class TestCreateS3Client:
    @patch("api.services.storage.boto3.client")
    def test_returns_s3_client(self, mock_boto_client):
        mock_client = Mock()
        mock_boto_client.return_value = mock_client

        result = create_s3_client()

        assert mock_boto_client.called
        assert result == mock_client
