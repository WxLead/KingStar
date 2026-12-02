"""Serve the built React application when KingStar runs as a desktop app."""

from __future__ import annotations

import json
import mimetypes
import os
import sys
from pathlib import Path
from threading import Lock

from fastapi import FastAPI, HTTPException, Request
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import FileResponse, HTMLResponse, JSONResponse, Response
from starlette.staticfiles import StaticFiles


# Windows often has no registry mapping for ES-module workers.  Without an
# explicit MIME type, Chromium refuses to import PDF.js' bundled `.mjs` file.
mimetypes.add_type("text/javascript", ".mjs")

WORKSPACE_KEYS = {
    "kingstar:workbench:v1",
    "kingstar:sidebar:v1",
    "start:reading-recent",
    "start:keyboard-shortcuts",
}


class SpaStaticFiles(StaticFiles):
    """StaticFiles with an index.html fallback for React Router paths."""

    desktop_index: str | None = None

    async def get_response(self, path: str, scope: dict) -> Response:
        if self.desktop_index is not None and path in {".", "index.html"}:
            return self.index_response()
        try:
            response = await super().get_response(path, scope)
            if response.status_code != 404:
                return response
        except StarletteHTTPException as exc:
            if exc.status_code != 404:
                raise
        if "." in Path(path).name:
            return Response(status_code=404)
        if self.desktop_index is not None:
            return self.index_response()
        index_path = Path(self.directory) / "index.html"
        if index_path.is_file():
            return FileResponse(index_path)
        return response

    def index_response(self) -> Response:
        return HTMLResponse(self.desktop_index, headers={"Cache-Control": "no-store"})


def mount_workspace_preferences(app: FastAPI, path: Path) -> None:
    lock = Lock()

    def read_preferences() -> dict[str, str]:
        try:
            saved = json.loads(path.read_text(encoding="utf-8"))
            return {key: value for key, value in saved.items() if key in WORKSPACE_KEYS and isinstance(value, str)}
        except (OSError, ValueError, AttributeError):
            return {}

    def check_origin(request: Request) -> None:
        origin = request.headers.get("origin")
        if origin and origin != f"{request.url.scheme}://{request.url.netloc}":
            raise HTTPException(status_code=403)

    @app.get("/__kingstar/workspace", include_in_schema=False)
    def get_preferences(request: Request) -> Response:
        check_origin(request)
        with lock:
            return JSONResponse(read_preferences(), headers={"Cache-Control": "no-store"})

    @app.put("/__kingstar/workspace", include_in_schema=False)
    def put_preferences(request: Request, changes: dict[str, str]) -> Response:
        check_origin(request)
        if any(key not in WORKSPACE_KEYS for key in changes):
            raise HTTPException(status_code=400, detail="Unknown workspace preference")
        if any(len(value) > 512_000 for value in changes.values()):
            raise HTTPException(status_code=413, detail="Workspace preference is too large")
        with lock:
            preferences = read_preferences()
            preferences.update(changes)
            path.parent.mkdir(parents=True, exist_ok=True)
            temporary = path.with_suffix(".tmp")
            temporary.write_text(json.dumps(preferences, ensure_ascii=False), encoding="utf-8")
            temporary.replace(path)
        return Response(status_code=204)


def bundled_web_dir() -> Path | None:
    configured = os.getenv("START_WEB_DIST", "").strip()
    if configured:
        return Path(configured).resolve()

    bundle_root = getattr(sys, "_MEIPASS", None)
    if bundle_root:
        return Path(bundle_root) / "web"

    # .../services/api/src/start_api/web_app.py -> repository root
    return Path(__file__).resolve().parents[4] / "apps" / "web" / "dist"


def mount_bundled_web(app: FastAPI, *, workspace_path: Path | None = None) -> Path | None:
    """Mount the SPA last so API and MCP routes keep precedence."""

    enabled = os.getenv("START_SERVE_WEB", "").strip().lower() in {"1", "true", "yes", "on"}
    if not enabled:
        return None
    web_dir = bundled_web_dir()
    if web_dir is None or not (web_dir / "index.html").is_file():
        raise RuntimeError(
            f"KingStar web build not found: {web_dir}. Run `npm run build` in apps/web first."
        )
    web = SpaStaticFiles(directory=str(web_dir), html=True)
    if workspace_path is not None:
        mount_workspace_preferences(app, workspace_path)
        index = (web_dir / "index.html").read_text(encoding="utf-8")
        web.desktop_index = index.replace("</head>", '<meta name="kingstar-desktop" content="1" /></head>', 1)
    app.mount("/", web, name="web")
    return web_dir
