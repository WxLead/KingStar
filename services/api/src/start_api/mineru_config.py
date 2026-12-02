"""Persistent MinerU endpoint settings used by parse tasks and health checks.

Precedence (highest first):
1. Runtime override file (written by Settings UI)
2. ``MINERU_API_URL`` environment variable
3. Local default (http://127.0.0.1:8000)
"""

from __future__ import annotations

import json
import os
import time
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, field_validator


DEFAULT_SCHEME = "http"
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8000


class MinerUSettings(BaseModel):
    scheme: Literal["http", "https"] = DEFAULT_SCHEME
    host: str = DEFAULT_HOST
    port: int = Field(default=DEFAULT_PORT, ge=1, le=65535)

    @field_validator("host")
    @classmethod
    def validate_host(cls, value: str) -> str:
        host = value.strip()
        if not host:
            raise ValueError("MinerU 主机不能为空")
        if "://" in host or "/" in host or any(ch.isspace() for ch in host):
            raise ValueError("MinerU 主机只填写 IP 或域名，不要包含协议、端口或路径")
        return host

    @property
    def base_url(self) -> str:
        host = self.host
        if ":" in host and not host.startswith("["):
            host = f"[{host}]"
        return f"{self.scheme}://{host}:{self.port}"


class MinerUSettingsPublic(BaseModel):
    scheme: Literal["http", "https"]
    host: str
    port: int
    base_url: str
    source: Literal["settings", "env", "default"]


class MinerUSettingsUpdate(BaseModel):
    scheme: Literal["http", "https"] | None = None
    host: str | None = Field(default=None, max_length=253)
    port: int | None = Field(default=None, ge=1, le=65535)


class MinerUProbeRequest(BaseModel):
    """Probe supplied values; omitted fields fall back to saved settings."""

    scheme: Literal["http", "https"] | None = None
    host: str | None = Field(default=None, max_length=253)
    port: int | None = Field(default=None, ge=1, le=65535)


class MinerUProbeResult(BaseModel):
    ok: bool
    base_url: str
    detail: str = ""
    latency_ms: int | None = None
    service: dict[str, Any] | None = None


def _api_root() -> Path:
    return Path(__file__).resolve().parents[2]


def settings_file_path() -> Path:
    override = os.getenv("START_MINERU_SETTINGS", "").strip()
    if override:
        return Path(override)
    data_dir = os.getenv("START_DATA_DIR", "").strip()
    if data_dir:
        return Path(data_dir) / "mineru_settings.json"
    return _api_root() / ".data" / "mineru_settings.json"


def _settings_from_url(raw: str) -> MinerUSettings:
    value = raw.strip()
    if not value:
        return MinerUSettings()
    if "://" not in value:
        value = f"http://{value}"
    parsed = urlsplit(value)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError("MinerU 地址只支持 http 或 https")
    if not parsed.hostname:
        raise ValueError("MinerU 地址缺少主机")
    try:
        port = parsed.port or (443 if parsed.scheme == "https" else DEFAULT_PORT)
    except ValueError as exc:
        raise ValueError("MinerU 端口无效") from exc
    return MinerUSettings(scheme=parsed.scheme, host=parsed.hostname, port=port)


def _env_settings() -> tuple[MinerUSettings, bool]:
    raw = os.getenv("MINERU_API_URL", "").strip()
    if not raw:
        return MinerUSettings(), False
    try:
        return _settings_from_url(raw), True
    except ValueError:
        # Keep the product usable if a stale environment value is malformed.
        return MinerUSettings(), False


def _read_override_file() -> dict[str, Any] | None:
    path = settings_file_path()
    if not path.is_file():
        return None
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return raw if isinstance(raw, dict) else None


@lru_cache(maxsize=1)
def get_mineru_settings() -> tuple[
    MinerUSettings, Literal["settings", "env", "default"]
]:
    env, has_env = _env_settings()
    override = _read_override_file()
    if override is None:
        source: Literal["settings", "env", "default"] = "env" if has_env else "default"
        return env, source
    try:
        settings = MinerUSettings(
            scheme=override.get("scheme") or env.scheme,
            host=override.get("host") or env.host,
            port=override.get("port") or env.port,
        )
    except (TypeError, ValueError):
        source = "env" if has_env else "default"
        return env, source
    return settings, "settings"


def clear_mineru_settings_cache() -> None:
    get_mineru_settings.cache_clear()


def load_mineru_base_url() -> str:
    settings, _ = get_mineru_settings()
    return settings.base_url


def public_mineru_settings() -> MinerUSettingsPublic:
    settings, source = get_mineru_settings()
    return MinerUSettingsPublic(
        scheme=settings.scheme,
        host=settings.host,
        port=settings.port,
        base_url=settings.base_url,
        source=source,
    )


def _resolved_update(update: MinerUSettingsUpdate | MinerUProbeRequest) -> MinerUSettings:
    current, _ = get_mineru_settings()
    return MinerUSettings(
        scheme=update.scheme or current.scheme,
        host=update.host.strip() if update.host is not None else current.host,
        port=update.port if update.port is not None else current.port,
    )


def save_mineru_settings(update: MinerUSettingsUpdate) -> MinerUSettingsPublic:
    settings = _resolved_update(update)
    payload = {
        "scheme": settings.scheme,
        "host": settings.host,
        "port": settings.port,
    }
    path = settings_file_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    clear_mineru_settings_cache()
    return public_mineru_settings()


def probe_mineru(update: MinerUProbeRequest | None = None) -> MinerUProbeResult:
    settings = _resolved_update(update or MinerUProbeRequest())
    started = time.perf_counter()
    try:
        from start_parse import MinerUClient

        service = MinerUClient(settings.base_url).health()
        latency_ms = max(0, round((time.perf_counter() - started) * 1000))
        return MinerUProbeResult(
            ok=True,
            base_url=settings.base_url,
            detail="连接成功",
            latency_ms=latency_ms,
            service=service if isinstance(service, dict) else None,
        )
    except Exception as exc:  # noqa: BLE001
        message = str(exc).strip() or exc.__class__.__name__
        return MinerUProbeResult(
            ok=False,
            base_url=settings.base_url,
            detail=f"无法连接 MinerU：{message[:240]}",
        )
