"""Conexión a SQL Server mediante pyodbc.

- pyodbc se importa de forma diferida: el modo demostración funciona aunque el
  driver no esté instalado.
- Todas las consultas son parametrizadas (marcadores ``?``).
- Los errores se registran en el log sin la cadena de conexión ni contraseñas y
  se re-lanzan como ``DataSourceError`` con un mensaje apto para el usuario.
"""
from __future__ import annotations

import datetime as dt
import logging
import re
from decimal import Decimal
from typing import Any, Iterable

from config import DatabaseConfig

log = logging.getLogger("asado.db")


class DataSourceError(Exception):
    """Error de acceso a datos con mensaje amigable (sin detalles técnicos)."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


_SENSITIVE = re.compile(r"(PWD|UID|Password|User Id)\s*=\s*[^;]*", re.IGNORECASE)


def _scrub(text: str) -> str:
    return _SENSITIVE.sub(r"\1=***", text)


def build_connection_string(cfg: DatabaseConfig, *, write: bool = False) -> str:
    """Arma la cadena ODBC. Nunca se loguea ni se devuelve al cliente."""
    server = cfg.server
    if cfg.port and "\\" not in server and "," not in server:
        server = f"{server},{cfg.port}"
    parts = [
        f"DRIVER={{{cfg.driver}}}",
        f"SERVER={server}",
        f"DATABASE={cfg.database}",
        f"Encrypt={cfg.encrypt}",
        f"TrustServerCertificate={cfg.trust_server_certificate}",
        "APP=AsadoDashboard",
    ]
    if cfg.auth_mode == "windows":
        parts.append("Trusted_Connection=yes")
    else:
        user, pwd = cfg.user, cfg.password
        if write and cfg.write_user:
            user, pwd = cfg.write_user, cfg.write_password
        # Las llaves protegen caracteres especiales (; = }) en la contraseña.
        pwd_escaped = "{" + pwd.replace("}", "}}") + "}"
        parts.append(f"UID={user}")
        parts.append(f"PWD={pwd_escaped}")
    return ";".join(parts) + ";"


def to_json_value(value: Any) -> Any:
    """Convierte tipos de SQL Server a valores serializables en JSON."""
    if value is None:
        return None
    if isinstance(value, Decimal):
        # Cantidades y montos: se redondea a 4 decimales para evitar ruido.
        if value == value.to_integral_value():
            return int(value)
        return float(round(value, 4))
    if isinstance(value, dt.datetime):
        return value.isoformat(timespec="seconds")
    if isinstance(value, dt.date):
        return value.isoformat()
    if isinstance(value, dt.time):
        return value.strftime("%H:%M")
    if isinstance(value, (bytes, bytearray)):
        return None  # binarios no se exponen
    if isinstance(value, str):
        return value.strip()
    return value


class SqlServer:
    """Pequeño ayudante de acceso a SQL Server (una conexión por operación).

    Waitress atiende requests en varios hilos; abrir una conexión por operación
    es simple y seguro. El driver ODBC de Windows aplica pooling de conexiones.
    """

    def __init__(self, cfg: DatabaseConfig):
        self.cfg = cfg

    def _connect(self, write: bool = False):
        if not self.cfg.configured:
            raise DataSourceError(
                "DB_NO_CONFIGURADA",
                "El origen de datos todavía no está configurado. "
                "Completá DB_SERVER y DB_DATABASE en el archivo .env.",
            )
        try:
            import pyodbc  # noqa: WPS433 (import diferido intencional)
        except ImportError as exc:
            log.error("pyodbc no disponible: %s", exc)
            raise DataSourceError(
                "DRIVER_NO_DISPONIBLE",
                "No está disponible el componente de conexión a SQL Server "
                "(pyodbc / ODBC Driver 18). Ejecutá diagnostico.bat.",
            ) from None
        try:
            conn = pyodbc.connect(
                build_connection_string(self.cfg, write=write),
                timeout=self.cfg.timeout,
                autocommit=not write,
            )
            conn.timeout = max(self.cfg.timeout * 2, 15)  # timeout de consulta
            return conn
        except pyodbc.Error as exc:
            log.error("Fallo de conexión a SQL Server: %s", _scrub(str(exc)))
            raise DataSourceError(
                "DB_NO_DISPONIBLE",
                "No se pudo conectar con la base de datos. Los datos mostrados "
                "no están actualizados. Avisá al organizador o reintentá en unos minutos.",
            ) from None

    def query(self, sql: str, params: Iterable[Any] = ()) -> list[dict[str, Any]]:
        conn = self._connect()
        try:
            cur = conn.cursor()
            cur.execute(sql, tuple(params))
            columns = [c[0] for c in cur.description] if cur.description else []
            rows = [
                {col: to_json_value(val) for col, val in zip(columns, row)}
                for row in cur.fetchall()
            ]
            return rows
        except DataSourceError:
            raise
        except Exception as exc:  # pyodbc.Error y otros
            log.error("Error ejecutando consulta: %s", _scrub(str(exc)))
            raise DataSourceError(
                "CONSULTA_FALLIDA",
                "La consulta a la base de datos no se pudo completar. "
                "Puede faltar una vista o permiso de lectura (ver diagnostico.bat).",
            ) from None
        finally:
            conn.close()

    def execute_write(self, statements: list[tuple[str, tuple]]) -> int:
        """Ejecuta sentencias de escritura en una sola transacción."""
        conn = self._connect(write=True)
        try:
            cur = conn.cursor()
            affected = 0
            for sql, params in statements:
                cur.execute(sql, params)
                affected += max(cur.rowcount, 0)
            conn.commit()
            return affected
        except Exception as exc:
            conn.rollback()
            log.error("Error en escritura (rollback): %s", _scrub(str(exc)))
            raise DataSourceError(
                "ESCRITURA_FALLIDA",
                "No se pudo guardar el registro. No se realizaron cambios.",
            ) from None
        finally:
            conn.close()

    def ping(self) -> bool:
        self.query("SELECT 1 AS ok")
        return True
