"""Registro de auditoría (logs/auditoria.log, una línea JSON por evento).

Se registra quién hizo qué y cuándo. No se registran contraseñas, cadenas de
conexión ni datos que no hagan falta para reconstruir la operación.
"""
from __future__ import annotations

import json
import logging
from logging.handlers import RotatingFileHandler
from typing import Any

from config import BASE_DIR
from services.common import now

_logger = logging.getLogger("asado.audit")


def setup(log_dir=None) -> None:
    if _logger.handlers:
        return
    log_dir = log_dir or BASE_DIR / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    handler = RotatingFileHandler(log_dir / "auditoria.log", maxBytes=2_000_000, backupCount=10, encoding="utf-8")
    handler.setFormatter(logging.Formatter("%(message)s"))
    _logger.addHandler(handler)
    _logger.setLevel(logging.INFO)
    _logger.propagate = False


def record(accion: str, usuario: str | None, rol: str | None, ip: str | None, resultado: str = "ok", **detalle: Any) -> None:
    entry = {
        "ts": now().isoformat(timespec="seconds"),
        "accion": accion,
        "usuario": usuario,
        "rol": rol,
        "ip": ip,
        "resultado": resultado,
    }
    if detalle:
        entry["detalle"] = detalle
    _logger.info(json.dumps(entry, ensure_ascii=False, default=str))
