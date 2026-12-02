from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from start_api.mineru_config import (
    MinerUProbeRequest,
    MinerUSettingsUpdate,
    clear_mineru_settings_cache,
    get_mineru_settings,
    probe_mineru,
    public_mineru_settings,
    save_mineru_settings,
)


class MinerUConfigTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.settings_path = Path(self.temp_dir.name) / "mineru_settings.json"
        self.env = patch.dict(
            os.environ,
            {"START_MINERU_SETTINGS": str(self.settings_path)},
            clear=False,
        )
        self.env.start()
        self.old_mineru_url = os.environ.pop("MINERU_API_URL", None)
        clear_mineru_settings_cache()

    def tearDown(self) -> None:
        clear_mineru_settings_cache()
        if self.old_mineru_url is not None:
            os.environ["MINERU_API_URL"] = self.old_mineru_url
        else:
            os.environ.pop("MINERU_API_URL", None)
        self.env.stop()
        self.temp_dir.cleanup()

    def test_default_endpoint(self) -> None:
        public = public_mineru_settings()
        self.assertEqual(public.base_url, "http://127.0.0.1:8000")
        self.assertEqual(public.source, "default")

    def test_environment_endpoint_is_compatible(self) -> None:
        os.environ["MINERU_API_URL"] = "http://192.168.1.20:9000"
        clear_mineru_settings_cache()
        settings, source = get_mineru_settings()
        self.assertEqual(settings.host, "192.168.1.20")
        self.assertEqual(settings.port, 9000)
        self.assertEqual(source, "env")

    def test_saved_endpoint_overrides_environment_and_persists(self) -> None:
        os.environ["MINERU_API_URL"] = "http://192.168.1.20:9000"
        clear_mineru_settings_cache()
        saved = save_mineru_settings(
            MinerUSettingsUpdate(scheme="https", host="mineru.local", port=8443)
        )
        self.assertEqual(saved.base_url, "https://mineru.local:8443")
        self.assertEqual(saved.source, "settings")

        clear_mineru_settings_cache()
        reloaded = public_mineru_settings()
        self.assertEqual(reloaded.base_url, "https://mineru.local:8443")
        self.assertTrue(self.settings_path.is_file())

    def test_rejects_host_with_embedded_scheme(self) -> None:
        with self.assertRaises(ValueError):
            save_mineru_settings(
                MinerUSettingsUpdate(host="http://127.0.0.1", port=8000)
            )

    @patch("start_parse.MinerUClient")
    def test_probe_uses_unsaved_values(self, client_type) -> None:
        client_type.return_value.health.return_value = {"status": "ok"}
        result = probe_mineru(
            MinerUProbeRequest(scheme="http", host="10.0.0.2", port=8123)
        )
        self.assertTrue(result.ok)
        self.assertEqual(result.base_url, "http://10.0.0.2:8123")
        client_type.assert_called_once_with("http://10.0.0.2:8123")


if __name__ == "__main__":
    unittest.main()
