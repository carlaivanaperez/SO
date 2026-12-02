"""Utilidades compartidas por los servicios."""
from __future__ import annotations

import datetime as dt
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any, Iterable
from zoneinfo import ZoneInfo

from config import TIMEZONE

TZ = ZoneInfo(TIMEZONE)


def now() -> dt.datetime:
    return dt.datetime.now(TZ)


def num(value: Any) -> float:
    """Número seguro (None/vacío -> 0)."""
    if value is None or value == "":
        return 0.0
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def dec(value: Any) -> Decimal:
    if value is None or value == "":
        return Decimal("0")
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return Decimal("0")


def money(value: Decimal | float | int) -> float:
    return float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def pct(part: float, total: float) -> float | None:
    if not total:
        return None
    return round(part * 100.0 / total, 1)


def full_name(row: dict[str, Any]) -> str:
    ape = (row.get("apellido") or "").strip()
    nom = (row.get("nombre") or "").strip()
    if ape and nom:
        return f"{ape}, {nom}"
    return ape or nom or "(sin nombre)"


def unique_sorted(values: Iterable[Any]) -> list[Any]:
    return sorted({v for v in values if v not in (None, "")}, key=lambda v: str(v).lower())


def no_disponible(motivo: str) -> dict[str, Any]:
    return {"disponible": False, "motivo": motivo}


def fmt_ars(value: float | int | Decimal) -> str:
    """$ 1.234,56 (formato argentino) para textos generados en el servidor."""
    s = f"{float(value):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"$ {s}"
