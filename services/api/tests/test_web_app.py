from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from urllib.parse import urlsplit
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.responses import FileResponse
from starlette.routing import Match

from start_api.agent.harness_gateway import _mcp_url
from start_api.web_app import mount_bundled_web


class BundledWebTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.web_dir = Path(self.temp_dir.name)
        (self.web_dir / "index.html").write_text("<main>KingStar</main>", encoding="utf-8")
        (self.web_dir / "logo.svg").write_text("<svg></svg>", encoding="utf-8")

    def tearDown(self) -> None:
        self.temp_dir.cleanup()

    def test_spa_fallback_keeps_api_routes_first(self) -> None:
        app = FastAPI()

        @app.get("/api/ping")
        def ping() -> dict[str, bool]:
            return {"ok": True}

        with patch.dict(
            os.environ,
            {"START_SERVE_WEB": "1", "START_WEB_DIST": str(self.web_dir)},
        ):
            mounted = mount_bundled_web(app)

        self.assertEqual(mounted, self.web_dir.resolve())
        self.assertEqual(app.routes[-1].name, "web")
        self.assertTrue(any(getattr(route, "path", "") == "/api/ping" for route in app.routes[:-1]))

        static_app = app.routes[-1].app
        self.assertEqual(Path(static_app.directory), self.web_dir.resolve())
        self.assertTrue((Path(static_app.directory) / "index.html").is_file())

    def test_pdf_worker_module_uses_javascript_mime_type(self) -> None:
        worker = self.web_dir / "pdf.worker.min.mjs"
        worker.write_text("export {};", encoding="utf-8")
        response = FileResponse(worker)
        self.assertIn(response.media_type, {"text/javascript", "application/javascript"})

    def test_desktop_research_mcp_url_reaches_mcp_mount(self) -> None:
        app = FastAPI()
        mcp_app = FastAPI()

        @mcp_app.post("/")
        def initialize() -> dict[str, bool]:
            return {"ok": True}

        app.mount("/mcp", mcp_app)
        with patch.dict(os.environ, {"START_SERVE_WEB": "1", "START_WEB_DIST": str(self.web_dir), "START_MCP_URL": "http://127.0.0.1:43127/mcp"}):
            mount_bundled_web(app)
            endpoint = urlsplit(_mcp_url()).path

        scope = {"type": "http", "method": "POST", "path": endpoint, "root_path": "", "headers": []}
        matched = next(route for route in app.routes if route.matches(scope)[0] == Match.FULL)
        self.assertEqual(endpoint, "/mcp/")
        self.assertEqual(matched.path, "/mcp")

    def test_desktop_preferences_restore_on_another_port(self) -> None:
        (self.web_dir / "index.html").write_text("<html><head></head><main>KingStar</main></html>", encoding="utf-8")
        preferences = self.web_dir / "data" / "workspace.json"

        def launch(port: int) -> TestClient:
            app = FastAPI()
            with patch.dict(os.environ, {"START_SERVE_WEB": "1", "START_WEB_DIST": str(self.web_dir)}):
                mount_bundled_web(app, workspace_path=preferences)
            return TestClient(app, base_url=f"http://127.0.0.1:{port}")

        layout = {"kingstar:workbench:v1": '{"orientation":"vertical"}'}
        sidebar = {"kingstar:sidebar:v1": '{"width":248}'}
        with launch(41001) as first:
            for url in ("/", "/read/example", "/note/paper/example"):
                index = first.get(url)
                self.assertEqual(index.status_code, 200)
                self.assertIn('name="kingstar-desktop"', index.text)
            self.assertEqual(first.get("/assets/missing.js").status_code, 404)
            self.assertEqual(first.put("/__kingstar/workspace", json=layout).status_code, 204)
            self.assertEqual(first.put("/__kingstar/workspace", json=sidebar).status_code, 204)

        with launch(41002) as second:
            self.assertEqual(second.get("/__kingstar/workspace").json(), layout | sidebar)
            refused = second.put("/__kingstar/workspace", json=layout, headers={"Origin": "https://example.test"})
            self.assertEqual(refused.status_code, 403)


if __name__ == "__main__":
    unittest.main()
