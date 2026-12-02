"""Windows desktop launcher for the bundled KingStar web application."""

from __future__ import annotations

import ctypes
import logging
import os
import socket
import subprocess
import shutil
import sys
import threading
import time
from logging.handlers import RotatingFileHandler
from pathlib import Path


APP_NAME = "KingStar"
MUTEX_NAME = "Local\\KingStarDesktop"
_mutex_handle: int | None = None


class DesktopBridge:
    def __init__(self) -> None:
        # pywebview recursively scans public attributes of js_api objects.
        # Keep the Window reference private to avoid scanning the entire UI tree.
        self._window = None

    def select_project_directory(self) -> str | None:
        if self._window is None:
            return None
        import webview

        chosen = self._window.create_file_dialog(webview.FileDialog.FOLDER)
        return str(chosen[0]) if chosen else None


def _is_frozen() -> bool:
    return bool(getattr(sys, "frozen", False) and getattr(sys, "_MEIPASS", None))


def _repo_root() -> Path:
    return Path(__file__).resolve().parents[2]


def _resource_root() -> Path:
    bundle_root = getattr(sys, "_MEIPASS", None)
    return Path(bundle_root) if bundle_root else _repo_root()


def _prepare_source_imports() -> None:
    if _is_frozen():
        return
    root = _repo_root()
    for source in (
        root / "services" / "api" / "src",
        root / "services" / "parse" / "src",
        root / "services" / "translate" / "src",
    ):
        value = str(source)
        if value not in sys.path:
            sys.path.insert(0, value)


def _app_data_dir() -> Path:
    configured = os.getenv("KINGSTAR_DATA_DIR", "").strip()
    if configured:
        return Path(configured).expanduser().resolve()
    if os.name == "nt":
        local = os.getenv("LOCALAPPDATA", "").strip()
        if local:
            return Path(local) / APP_NAME
    return Path.home() / ".kingstar"


def _configure_environment(data_dir: Path) -> Path:
    resources = _resource_root()
    web_dir = resources / "web" if _is_frozen() else resources / "apps" / "web" / "dist"
    translate_root = resources / "translate" if _is_frozen() else resources / "services" / "translate"

    os.environ.setdefault("START_DATA_DIR", str(data_dir / "data"))
    os.environ["START_SERVE_WEB"] = "1"
    os.environ["START_WEB_DIST"] = str(web_dir)
    os.environ["START_TRANSLATE_CONFIG"] = str(translate_root / "config.yaml")
    os.environ["START_TRANSLATE_ASSETS"] = str(translate_root / "assets")
    os.environ.setdefault("START_TRANSLATE_DATA_DIR", str(data_dir / "translate"))
    return web_dir


def _window_icon() -> Path:
    resources = _resource_root()
    if _is_frozen():
        return resources / "branding" / "KingStar.ico"
    return resources / "apps" / "desktop" / "KingStar.ico"


def _configure_logging(data_dir: Path) -> logging.Logger:
    log_dir = data_dir / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger("kingstar.desktop")
    logger.setLevel(logging.INFO)
    if not logger.handlers:
        handler = RotatingFileHandler(
            log_dir / "desktop.log",
            maxBytes=2 * 1024 * 1024,
            backupCount=3,
            encoding="utf-8",
        )
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
        logger.addHandler(handler)
    return logger


def _show_error(title: str, message: str) -> None:
    if os.name == "nt":
        ctypes.windll.user32.MessageBoxW(None, message, title, 0x10)
    else:
        print(f"{title}: {message}", file=sys.stderr)


def _acquire_single_instance() -> bool:
    global _mutex_handle
    if os.name != "nt":
        return True
    kernel32 = ctypes.windll.kernel32
    handle = kernel32.CreateMutexW(None, False, MUTEX_NAME)
    if not handle:
        return False
    _mutex_handle = handle
    return kernel32.GetLastError() != 183  # ERROR_ALREADY_EXISTS


def _free_loopback_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _start_server(port: int, logger: logging.Logger):
    import uvicorn
    from start_api.main import app

    config = uvicorn.Config(
        app,
        host="127.0.0.1",
        port=port,
        log_level="warning",
        access_log=False,
        log_config=None,
    )
    server = uvicorn.Server(config)

    def run() -> None:
        try:
            server.run()
        except Exception:  # noqa: BLE001
            logger.exception("Embedded API stopped unexpectedly")

    thread = threading.Thread(target=run, name="kingstar-api", daemon=True)
    thread.start()
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        if server.started:
            return server, thread
        if not thread.is_alive():
            break
        time.sleep(0.05)
    server.should_exit = True
    raise RuntimeError("内置服务启动失败，请查看 logs/desktop.log")


def _start_web_dev_server(api_port: int, logger: logging.Logger) -> tuple[subprocess.Popen, str]:
    web_port = _free_loopback_port()
    root = _repo_root()
    node = shutil.which("node")
    vite = root / "apps" / "web" / "node_modules" / "vite" / "bin" / "vite.js"
    if not node or not vite.is_file():
        raise RuntimeError("缺少 Node.js 或前端依赖，请先在 apps/web 安装依赖。")
    environment = os.environ.copy()
    environment["KINGSTAR_DESKTOP_WATCH"] = "1"
    environment["KINGSTAR_DESKTOP_API_PORT"] = str(api_port)
    environment["KINGSTAR_DESKTOP_WEB_PORT"] = str(web_port)
    process = subprocess.Popen(
        [node, str(vite)],
        cwd=root / "apps" / "web",
        env=environment,
        creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.STDOUT,
    )
    deadline = time.monotonic() + 25
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError("Vite 开发服务启动失败，请检查 apps/web 的依赖。")
        try:
            with socket.create_connection(("127.0.0.1", web_port), timeout=0.2):
                url = f"http://127.0.0.1:{web_port}"
                logger.info("Vite hot reload available at %s", url)
                return process, url
        except OSError:
            time.sleep(0.1)
    process.terminate()
    raise RuntimeError("Vite 开发服务启动超时。")


def main() -> int:
    if not _acquire_single_instance():
        _show_error(APP_NAME, "KingStar 已经在运行。")
        return 2

    _prepare_source_imports()
    data_dir = _app_data_dir()
    data_dir.mkdir(parents=True, exist_ok=True)
    logger = _configure_logging(data_dir)

    server = None
    server_thread = None
    web_process = None
    try:
        web_dir = _configure_environment(data_dir)
        watch = not _is_frozen() and os.getenv("KINGSTAR_DESKTOP_WATCH") == "1"
        if not watch and not (web_dir / "index.html").is_file():
            raise FileNotFoundError(f"前端构建不存在：{web_dir}")

        port = _free_loopback_port()
        # The embedded API uses a free port rather than the standalone default
        # (:8080). Point the research assistant's MCP client at this instance.
        os.environ["START_API_PORT"] = str(port)
        os.environ["START_MCP_URL"] = f"http://127.0.0.1:{port}/mcp/"
        server, server_thread = _start_server(port, logger)
        if watch:
            web_process, url = _start_web_dev_server(port, logger)
        else:
            url = f"http://127.0.0.1:{port}"
        logger.info("Desktop started at %s; data=%s", url, data_dir)

        try:
            import webview
        except ImportError as exc:
            raise RuntimeError("缺少 pywebview，请安装桌面依赖后重试。") from exc

        # Open at a comfortable reading size.
        width, height = 1100, 720
        try:
            screens = webview.screens
            if screens:
                screen = next((entry for entry in screens if entry.x == 0 and entry.y == 0), screens[0])
                frame = getattr(screen, "frame", None)
                work_width = int(getattr(frame, "Width", screen.width))
                work_height = int(getattr(frame, "Height", screen.height))
                width = min(width, max(320, work_width - 24))
                height = min(height, max(320, work_height - 24))
        except Exception:  # noqa: BLE001
            logger.warning("Could not determine desktop work area", exc_info=True)

        bridge = DesktopBridge()
        window = webview.create_window(
            APP_NAME,
            url,
            width=width,
            height=height,
            min_size=(min(600, width), min(420, height)),
            resizable=True,
            maximized=False,
            text_select=True,
            js_api=bridge,
        )
        bridge._window = window

        icon = _window_icon()
        webview.start(
            debug=os.getenv("KINGSTAR_DESKTOP_DEBUG", "") == "1",
            icon=str(icon) if icon.is_file() else None,
        )
        logger.info("Desktop stopped")
        return 0
    except Exception as exc:  # noqa: BLE001
        logger.exception("Desktop startup failed")
        _show_error(APP_NAME, str(exc))
        return 1
    finally:
        if web_process is not None:
            web_process.terminate()
            try:
                web_process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                web_process.kill()
                web_process.wait(timeout=5)
        if server is not None and server_thread is not None:
            server.should_exit = True
            server_thread.join(timeout=8)


if __name__ == "__main__":
    raise SystemExit(main())
