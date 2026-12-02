"""Configuración centralizada de la aplicación.

Todas las opciones se leen de variables de entorno (archivo .env en la raíz del
proyecto). Ningún valor sensible tiene default real: servidor, base, usuario y
contraseña quedan vacíos hasta que se completen en .env.
"""
from __future__ import annotations

import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env", override=False)

TIMEZONE = "America/Argentina/Buenos_Aires"


def _bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "si", "sí", "on"}


def _int(name: str, default: int, minimum: int | None = None, maximum: int | None = None) -> int:
    raw = os.getenv(name, "").strip()
    try:
        value = int(raw) if raw else default
    except ValueError:
        value = default
    if minimum is not None:
        value = max(minimum, value)
    if maximum is not None:
        value = min(maximum, value)
    return value


def _str(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def _list(name: str) -> list[str]:
    return [p.strip() for p in os.getenv(name, "").split(",") if p.strip()]


class ConfigError(Exception):
    """Configuración inválida o incompleta (se informa sin datos sensibles)."""


@dataclass(frozen=True)
class DatabaseConfig:
    server: str
    port: int
    database: str
    driver: str
    auth_mode: str  # "windows" | "sql"
    user: str
    password: str = field(repr=False)
    encrypt: str
    trust_server_certificate: str
    timeout: int
    write_user: str
    write_password: str = field(repr=False)

    @property
    def configured(self) -> bool:
        if not self.server or not self.database:
            return False
        if self.auth_mode == "sql" and (not self.user or not self.password):
            return False
        return True

    def missing(self) -> list[str]:
        faltan = []
        if not self.server:
            faltan.append("DB_SERVER")
        if not self.database:
            faltan.append("DB_DATABASE")
        if self.auth_mode == "sql":
            if not self.user:
                faltan.append("DB_USER")
            if not self.password:
                faltan.append("DB_PASSWORD")
        return faltan


@dataclass(frozen=True)
class AppConfig:
    app_name: str
    host: str
    port: int
    debug: bool
    event_id: int
    secret_key: str = field(repr=False)
    secret_key_ephemeral: bool
    read_only: bool
    demo_mode: bool
    refresh_seconds: int
    cache_seconds: int
    dinner_time: str
    auth_mode: str  # "local" | "proxy"
    proxy_header: str
    trusted_proxies: list[str]
    session_cookie_secure: bool
    session_minutes: int
    threads: int
    db: DatabaseConfig

    @property
    def write_enabled(self) -> bool:
        return not self.read_only


def load_config() -> AppConfig:
    demo_mode = _bool("APP_DEMO_MODE", False)
    secret = _str("APP_SECRET_KEY")
    ephemeral = False
    if not secret:
        if not demo_mode:
            raise ConfigError(
                "Falta APP_SECRET_KEY en .env. Generá una clave con: "
                "python -c \"import secrets; print(secrets.token_hex(32))\""
            )
        secret = secrets.token_hex(32)
        ephemeral = True
    elif len(secret) < 32:
        raise ConfigError("APP_SECRET_KEY debe tener al menos 32 caracteres.")

    auth_mode_db = _str("DB_AUTH_MODE", "windows").lower()
    if auth_mode_db not in {"windows", "sql"}:
        raise ConfigError("DB_AUTH_MODE debe ser 'windows' o 'sql'.")

    auth_mode = _str("AUTH_MODE", "local").lower()
    if auth_mode not in {"local", "proxy"}:
        raise ConfigError("AUTH_MODE debe ser 'local' o 'proxy'.")

    db = DatabaseConfig(
        server=_str("DB_SERVER"),
        port=_int("DB_PORT", 1433, 1, 65535),
        database=_str("DB_DATABASE"),
        driver=_str("DB_DRIVER", "ODBC Driver 18 for SQL Server"),
        auth_mode=auth_mode_db,
        user=_str("DB_USER"),
        password=os.getenv("DB_PASSWORD", ""),
        encrypt=_str("DB_ENCRYPT", "yes").lower(),
        trust_server_certificate=_str("DB_TRUST_SERVER_CERTIFICATE", "no").lower(),
        timeout=_int("DB_TIMEOUT", 8, 1, 60),
        write_user=_str("DB_WRITE_USER"),
        write_password=os.getenv("DB_WRITE_PASSWORD", ""),
    )

    return AppConfig(
        app_name=_str("APP_NAME", "Asado Tecnologia y Produccion 2026"),
        host=_str("APP_HOST", "0.0.0.0"),
        port=_int("APP_PORT", 8080, 1, 65535),
        debug=_bool("APP_DEBUG", False),
        event_id=_int("EVENT_ID", 1, 1),
        secret_key=secret,
        secret_key_ephemeral=ephemeral,
        read_only=_bool("APP_READ_ONLY", True),
        demo_mode=demo_mode,
        refresh_seconds=_int("APP_REFRESH_SECONDS", 60, 15, 3600),
        cache_seconds=_int("APP_CACHE_SECONDS", 20, 0, 600),
        dinner_time=_str("EVENT_DINNER_TIME", "22:30"),
        auth_mode=auth_mode,
        proxy_header=_str("AUTH_PROXY_HEADER", "X-Remote-User"),
        trusted_proxies=_list("AUTH_TRUSTED_PROXIES"),
        session_cookie_secure=_bool("SESSION_COOKIE_SECURE", False),
        session_minutes=_int("SESSION_MINUTES", 480, 10, 1440),
        threads=_int("APP_THREADS", 8, 2, 64),
        db=db,
    )
