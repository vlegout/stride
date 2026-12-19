import json
import unittest
import uuid
from pathlib import Path
from unittest.mock import Mock, patch

from api.api import get_fit
from api.model import Location
from api.services.fit_file import FitFileService

DATA_DIR = Path(__file__).parent / "data"


class TestFit(unittest.TestCase):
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
