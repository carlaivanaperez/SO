"""Origen de datos: SQL Server (productivo) o demostración.

El modo se decide por configuración (APP_DEMO_MODE). Si falla SQL Server en
modo productivo se propaga un ``DataSourceError``: nunca se sustituyen los
datos reales por datos de demostración.

Incluye una caché breve (APP_CACHE_SECONDS) para que muchos usuarios con
actualización automática no multipliquen las consultas a la base.
"""
from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass, field
from typing import Any

from config import AppConfig
from database import demo_data, mappings
from database.connection import DataSourceError, SqlServer, to_json_value
from database.queries import CONTRACT_QUERIES

log = logging.getLogger("asado.data")

MAPPED = set(mappings.VIEW_MAPPINGS)


@dataclass
class DataResult:
    rows: list[dict[str, Any]] = field(default_factory=list)
    available: bool = True
    missing: str | None = None
    source: str = ""


class _Cache:
    def __init__(self, ttl: int):
        self.ttl = ttl
        self._data: dict[str, tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get(self, key: str):
        if self.ttl <= 0:
            return None
        with self._lock:
            item = self._data.get(key)
            if item and time.monotonic() - item[0] < self.ttl:
                return item[1]
        return None

    def set(self, key: str, value: Any) -> None:
        if self.ttl <= 0:
            return
        with self._lock:
            self._data[key] = (time.monotonic(), value)

    def clear(self) -> None:
        with self._lock:
            self._data.clear()


class DataSource:
    def __init__(self, cfg: AppConfig):
        self.cfg = cfg
        self.mode = "demo" if cfg.demo_mode else "sql"
        self.sql = SqlServer(cfg.db)
        self.cache = _Cache(cfg.cache_seconds)
        self._last_failure: tuple[float, DataSourceError] | None = None

    # -- lectura ---------------------------------------------------------
    def get(self, name: str, *, fresh: bool = False) -> DataResult:
        key = f"{self.cfg.event_id}:{name}"
        if not fresh:
            cached = self.cache.get(key)
            if cached is not None:
                return cached
        # Si la conexión acaba de fallar, se responde rápido con el mismo error
        # en lugar de esperar el timeout en cada una de las consultas agrupadas.
        failed = self._last_failure
        if failed and time.monotonic() - failed[0] < 15:
            raise failed[1]
        try:
            result = self._load(name)
        except DataSourceError as exc:
            if exc.code in {"DB_NO_DISPONIBLE", "DRIVER_NO_DISPONIBLE", "DB_NO_CONFIGURADA"}:
                self._last_failure = (time.monotonic(), exc)
            raise
        self._last_failure = None
        self.cache.set(key, result)
        return result

    def get_many(self, names: list[str], *, fresh: bool = False) -> dict[str, DataResult]:
        return {n: self.get(n, fresh=fresh) for n in names}

    def _load(self, name: str) -> DataResult:
        if self.mode == "demo":
            return DataResult(rows=demo_data.get(name), source="demo")

        if name in CONTRACT_QUERIES:
            rows = self.sql.query(CONTRACT_QUERIES[name], (self.cfg.event_id,))
            return DataResult(rows=rows, source="sql")

        if name in MAPPED:
            status = mappings.mapping_status(name)
            if not status["listo"]:
                return DataResult(
                    available=False,
                    missing=f"{status['vista']}: falta mapear {status['falta']} en database/mappings.py",
                    source="sql",
                )
            try:
                sql, uses_param = mappings.build_select(name)
            except mappings.MappingError as exc:
                log.error("Mapeo inválido para %s: %s", name, exc)
                return DataResult(available=False, missing=f"Mapeo inválido: {exc}", source="sql")
            params = (self.cfg.event_id,) if uses_param else ()
            return DataResult(rows=self.sql.query(sql, params), source="sql")

        raise KeyError(name)

    # -- escritura -------------------------------------------------------
    def write_status(self, op: str) -> tuple[bool, str | None]:
        if self.cfg.read_only:
            return False, "La aplicación está en modo solo lectura (APP_READ_ONLY=true)."
        if self.mode == "demo":
            return True, None
        if not mappings.write_ready(op):
            return False, (
                "La escritura no está habilitada: falta validar la estructura de tablas "
                "y configurar WRITE_OPERATIONS en database/mappings.py."
            )
        return True, None

    def write(self, op: str, values: dict[str, Any]) -> None:
        ok, reason = self.write_status(op)
        if not ok:
            raise DataSourceError("ESCRITURA_DESHABILITADA", reason or "Escritura deshabilitada.")
        if self.mode == "demo":
            target = "gastos" if op == "gasto" else "pagos"
            row = {k: to_json_value(v) for k, v in values.items()}
            if op == "gasto":
                row["gasto_id"] = 1000 + len(demo_data.DEMO_EXTRA["gastos"])
                row.setdefault("comprobante", None)
                row.setdefault("medio_pago", None)
                row.setdefault("proveedor", None)
                row.setdefault("observaciones", None)
            demo_data.DEMO_EXTRA[target].append(row)
        else:
            spec = mappings.WRITE_OPERATIONS[op]
            params = tuple(values.get(p) for p in spec["params"])
            self.sql.execute_write([(spec["sql"], params)])
        self.cache.clear()

    def health(self) -> dict[str, Any]:
        if self.mode == "demo":
            return {"db": "demo", "mensaje": "Modo demostración: no se consulta SQL Server."}
        if not self.cfg.db.configured:
            return {"db": "no_configurada", "mensaje": "Falta completar: " + ", ".join(self.cfg.db.missing())}
        try:
            self.sql.ping()
            return {"db": "ok", "mensaje": "Conexión con SQL Server correcta."}
        except DataSourceError as exc:
            return {"db": "error", "codigo": exc.code, "mensaje": exc.message}
