import json
import unittest
import uuid
from pathlib import Path
from unittest.mock import Mock, patch

from api.api import get_fit
from api.model import ActivityPublic, Location, Zone
from api.services.fit_file import FitFileService
from api.services.performance import effort_details
from api.services.zone import ZoneService

DATA_DIR = Path(__file__).parent / "data"


class TestFit(unittest.TestCase):
    def test_missing_sensor_data_on_import_and_legacy_rows(self):
        fit = get_fit(str(DATA_DIR / "run.fit"))
        fit["activity"].update(avg_heart_rate=255, max_heart_rate=0)
        fit["laps"][0].update(avg_heart_rate=0, max_heart_rate=255)
        fit["data_points"] = fit["data_points"][:5]
        for point, hr, height in zip(
            fit["data_points"],
            [0, 130, 255, 150, None],
            [0, 2495, 65535, 2500, None],
            strict=True,
        ):
            point.update(heart_rate=hr, altitude=height, lat=None, lon=None)

        with patch("api.api.get_fit", return_value=fit):
            activity, laps, points = FitFileService(Mock()).read_fit_file("sensors.fit")
        self.assertIsNone(activity.avg_heart_rate)
        self.assertIsNone(activity.max_heart_rate)
        self.assertIsNone(laps[0].avg_heart_rate)
        self.assertIsNone(laps[0].max_heart_rate)
        self.assertEqual([p.heart_rate for p in points], [None, 130, None, 150, None])
        self.assertEqual([p.altitude for p in points], [None, -1, None, 0, None])

        # Simulate previously stored values read directly from the database.
        activity.avg_heart_rate = 255
        laps[0].max_heart_rate = 255
        points[0].heart_rate = 0
        points[2].heart_rate = 255
        points[2].altitude = -500
        activity.laps = laps
        activity.tracepoints = points
        data = ActivityPublic.model_validate(activity).model_dump(mode="json")
        self.assertIsNone(data["avg_heart_rate"])
        self.assertIsNone(data["laps"][0]["max_heart_rate"])
        self.assertEqual(
            [p["heart_rate"] for p in data["tracepoints"]], [None, 130, None, 150, None]
        )
        self.assertEqual(
            [p["altitude"] for p in data["tracepoints"]], [None, -1, None, 0, None]
        )

        effort = effort_details(points, 0, 4)
        self.assertEqual(effort["heart_rate"], 140)
        self.assertEqual(effort["ascent"], 1)
        zone = Zone(
            id=uuid.uuid4(), user_id="test", type="heart_rate", index=1, max_value=255
        )
        times = ZoneService(Mock()).calculate_heart_rate_zones([zone], points)
        measured = sum(
            (points[i + 1].timestamp - points[i].timestamp).total_seconds()
            for i in [1, 3]
        )
        self.assertEqual(times, {zone.id: measured})

    def test_pool_swim_preserves_heart_rate_without_gps(self):
        session = Mock()
        activity, _, points = FitFileService(session).read_fit_file(
            str(DATA_DIR / "swim.fit")
        )

        self.assertEqual(len(points), 1567)
        self.assertEqual(points[0].heart_rate, 88)
        self.assertEqual(points[-1].heart_rate, 146)
        self.assertTrue(all(p.lat is None and p.lon is None for p in points))
        self.assertIsNone(activity.lat)
        self.assertIsNone(activity.lon)
        session.exec.assert_not_called()

    def test_partial_gps_uses_only_located_samples_for_the_map(self):
        fit = get_fit(str(DATA_DIR / "run.fit"))
        points = fit["data_points"][:3]
        points[0].update(lat=None, lon=None)
        points[1].update(lat=0.0, lon=15.0)
        points[2].update(lat=0.0, lon=15.002)
        fit["data_points"] = points
        session = Mock()
        with (
            patch("api.api.get_fit", return_value=fit),
            patch(
                "api.fit.get_activity_location", return_value=(None, None, None)
            ) as locate,
        ):
            activity, _, samples = FitFileService(session).read_fit_file("mixed.fit")

        self.assertEqual(len(samples), 3)
        locate.assert_called_once_with(session, 0.0, 15.0)
        self.assertEqual(activity.lat, 0.0)
        assert activity.lon is not None
        assert activity.delta_lon is not None
        self.assertAlmostEqual(activity.lon, 15.001)
        self.assertLess(activity.delta_lon, 0.01)

    def test_fit(self):
        mock_session = Mock()

        mock_location = Location(
            id=uuid.uuid4(),
            lat=47.21133481711149,
            lon=-1.541355550289154,
            city="Nantes",
            subdivision=None,
            country="France",
        )

        mock_session.exec.return_value.first.return_value = mock_location

        fit_service = FitFileService(mock_session)
        for fit_path in DATA_DIR.glob("*.fit"):
            with self.subTest(file=fit_path.name):
                activity, _, _ = fit_service.read_fit_file(str(fit_path))
                data = json.loads(fit_path.with_suffix(".json").read_text())
                activity_data = activity.model_dump(mode="json")
                activity_data.pop("created_at", None)
                activity_data.pop("updated_at", None)
                self.assertEqual(activity_data, data)


if __name__ == "__main__":
    unittest.main()
