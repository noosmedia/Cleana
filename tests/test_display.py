"""Regressionstests für die gespeicherte Ansicht ohne Zugriff auf Benutzerdaten."""
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from cleana_app import server, settings, util


class DisplayTests(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(util, "DATA_DIR", Path(folder)))
        self.enterContext(patch.object(settings, "_cache", None))

    def test_existing_profile(self):
        util.save_json("settings.json", {"theme": "light", "notify": {"cpuTemp": 79}})
        self.assertEqual(settings.get()["zoomPercent"], 100)
        self.assertEqual(settings.get()["world"], "polar")
        settings.update({"zoomPercent": 105})
        settings._cache = None
        actual = settings.get()
        self.assertEqual(actual["zoomPercent"], 105)
        self.assertEqual(actual["theme"], "light")
        self.assertEqual(actual["notify"]["cpuTemp"], 79)

    def test_world_survives_mode_and_zoom_changes(self):
        server.api_post("/api/settings", {"theme": "dark", "world": "forest"})
        settings.update({"theme": "light"})
        settings.update({"zoomPercent": 110})
        settings._cache = None
        actual = settings.get()
        self.assertEqual(actual["world"], "forest")
        self.assertEqual(actual["theme"], "light")
        self.assertEqual(actual["zoomPercent"], 110)

    def test_limits(self):
        for value in (70, 85, 100, 105, 150):
            self.assertEqual(settings.zoom_percent(value), value)
        for value in (0, 69, 151, None, "100%", True, [], {}):
            self.assertEqual(settings.zoom_percent(value), 100)

    def test_independent_changes(self):
        with patch.object(server, "_apply_autostart") as autostart:
            changes = [{"zoomPercent": 120}, {"theme": "light"}, {"tray": {"enabled": False}}]
            with ThreadPoolExecutor(max_workers=3) as pool:
                list(pool.map(lambda change: server.api_post("/api/settings", change), changes))
            autostart.assert_not_called()
            actual = util.load_json("settings.json", {})
            self.assertEqual(actual["zoomPercent"], 120)
            self.assertEqual(actual["theme"], "light")
            self.assertFalse(actual["tray"]["enabled"])
            server.api_post("/api/settings", {"tray": {"autostart": True}})
            autostart.assert_called_once()

    def test_failed_write_preserves_cache(self):
        with patch.object(settings, "save_json", side_effect=OSError):
            with self.assertRaises(OSError):
                settings.update({"zoomPercent": 150})
        self.assertEqual(settings.get()["zoomPercent"], 100)
