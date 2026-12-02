"""API REST (JSON). Todas las rutas exigen sesión, salvo /api/health.

Formato de respuesta:
  éxito: {"ok": true,  "data": {...}, "meta": {"generado": ISO, "modo": "sql|demo", "evento_id": N}}
  error: {"ok": false, "error": {"codigo": "...", "mensaje": "..."}}
"""
from __future__ import annotations

import datetime as dt
import re
from decimal import Decimal, InvalidOperation
from typing import Any

from flask import Blueprint, current_app, jsonify, request

from database import mappings
from database.connection import DataSourceError
from security import audit
from security.auth import current_user, has_perm, login_required, requires
from services import compras as compras_svc
from services import eventos as eventos_svc
from services import gastos as gastos_svc
from services.common import now
from services.datasource import DataSource

bp = Blueprint("api", __name__, url_prefix="/api")


def _ds() -> DataSource:
    return current_app.extensions["asado_ds"]


def _fresh() -> bool:
    return request.args.get("fresh") == "1"


def ok(data: Any, **extra: Any):
    ds = _ds()
    meta = {
        "generado": now().isoformat(timespec="seconds"),
        "modo": ds.mode,
        "evento_id": ds.cfg.event_id,
    }
    meta.update(extra)
    resp = jsonify({"ok": True, "data": data, "meta": meta})
    return resp


def fail(status: int, code: str, message: str, **extra: Any):
    body = {"ok": False, "error": {"codigo": code, "mensaje": message, **extra}}
    return jsonify(body), status


@bp.before_request
def _bypass_cache():
    # "Actualizar" en la interfaz pide datos frescos (?fresh=1).
    if _fresh():
        _ds().cache.clear()


# ---------------------------------------------------------------------------
# Meta / salud
# ---------------------------------------------------------------------------

@bp.get("/health")
def health():
    ds = _ds()
    info: dict[str, Any] = {"status": "ok", "app": "ok", "modo": ds.mode}
    user = current_user()
    if user and has_perm("admin"):
        info.update(ds.health())
        info["solo_lectura"] = ds.cfg.read_only
        info["mapeos"] = {k: mappings.mapping_status(k) for k in mappings.VIEW_MAPPINGS}
        info["escritura"] = {op: ds.write_status(op)[0] for op in mappings.WRITE_OPERATIONS}
    return jsonify(info)


@bp.get("/meta")
@login_required
def meta():
    ds = _ds()
    user = current_user()
    return ok(
        {
            "usuario": {k: user[k] for k in ("usuario", "nombre", "rol", "rol_nombre", "permisos", "demo")},
            "app": ds.cfg.app_name,
            "refresco_segundos": ds.cfg.refresh_seconds,
            "demo": ds.mode == "demo",
            "solo_lectura": ds.cfg.read_only,
            "escritura": {op: ds.write_status(op)[0] for op in mappings.WRITE_OPERATIONS},
            "escritura_motivo": {op: ds.write_status(op)[1] for op in mappings.WRITE_OPERATIONS},
            "zona_horaria": "America/Argentina/Buenos_Aires",
        }
    )


@bp.get("/evento")
@login_required
def evento():
    return ok(eventos_svc.evento(_ds()))


# ---------------------------------------------------------------------------
# Lectura
# ---------------------------------------------------------------------------

@bp.get("/resumen")
@login_required
def resumen():
    return ok(eventos_svc.resumen(_ds()))


@bp.get("/asistentes")
@login_required
def asistentes():
    data = eventos_svc.asistentes(_ds())
    return ok(data)


@bp.get("/confirmados")
@login_required
def confirmados():
    return ok(_ds().get("confirmados").rows)


@bp.get("/areas")
@login_required
def areas():
    return ok(_ds().get("confirmados_por_area").rows)


@bp.get("/responsabilidades")
@login_required
def responsabilidades():
    return ok(eventos_svc.responsabilidades(_ds()))


@bp.get("/tareas")
@login_required
def tareas():
    lista = eventos_svc.tareas(_ds())
    return ok({"tareas": lista, "kanban": eventos_svc.kanban(lista)})


@bp.get("/alertas")
@login_required
def alertas():
    return ok(_ds().get("alertas").rows)


@bp.get("/sin-tareas")
@login_required
def sin_tareas():
    return ok(_ds().get("sin_tareas").rows)


@bp.get("/menu")
@login_required
def menu():
    ds = _ds()
    ev = eventos_svc.evento(ds)
    return ok(compras_svc.menu(ds, ev["total_personas"] if ev else 0))


@bp.get("/compras")
@login_required
def compras():
    ds = _ds()
    ev = eventos_svc.evento(ds)
    return ok(
        {
            **compras_svc.compras(ds),
            "calculadora": compras_svc.calculadora(ds, ev["total_personas"] if ev else None),
        }
    )


@bp.get("/calculadora")
@login_required
def calculadora():
    """Valores de la calculadora. Funciona aunque SQL Server no esté disponible."""
    ds = _ds()
    try:
        ev = eventos_svc.evento(ds)
        personas = ev["total_personas"] if ev else None
    except DataSourceError:
        personas = None
    return ok(compras_svc.calculadora(ds, personas))


@bp.get("/consumo")
@login_required
def consumo():
    return ok(compras_svc.consumo(_ds()))


@bp.get("/gastos")
@login_required
def gastos():
    ds = _ds()
    detalle = has_perm("ver_finanzas")
    data = gastos_svc.gastos(ds, detalle=detalle)
    data["presupuesto"] = gastos_svc.presupuesto(ds)
    data["detalle_restringido"] = not detalle
    data["categorias"] = mappings.GASTO_CATEGORIAS
    data["tipos_pago"] = mappings.PAGO_TIPOS
    return ok(data)


@bp.get("/division")
@requires("ver_finanzas")
def division():
    return ok(gastos_svc.division(_ds()))


@bp.get("/cierre")
@requires("ver_finanzas")
def cierre():
    ds = _ds()
    asis = eventos_svc.asistentes(ds)
    return ok(gastos_svc.cierre(ds, asis, eventos_svc.evento(ds)))


# ---------------------------------------------------------------------------
# Escritura (deshabilitada por defecto)
# ---------------------------------------------------------------------------

_MAX_IMPORTE = Decimal("100000000")


def _validate_common(body: dict[str, Any]) -> tuple[dict[str, Any], dict[str, str]]:
    errors: dict[str, str] = {}
    out: dict[str, Any] = {}
    raw_imp = str(body.get("importe", "")).strip().replace(" ", "")
    # Acepta "12.345,67" (es-AR) o "12345.67".
    if re.fullmatch(r"\d{1,3}(\.\d{3})+(,\d{1,2})?|\d+(,\d{1,2})?", raw_imp):
        raw_imp = raw_imp.replace(".", "").replace(",", ".")
    try:
        imp = Decimal(raw_imp)
        if imp <= 0 or imp > _MAX_IMPORTE or imp.as_tuple().exponent < -2:
            raise InvalidOperation
        out["importe"] = imp
    except (InvalidOperation, ValueError):
        errors["importe"] = "Ingresá un importe positivo con hasta 2 decimales."
    raw_fecha = str(body.get("fecha", "")).strip()
    try:
        fecha = dt.date.fromisoformat(raw_fecha)
        if not (dt.date(2026, 1, 1) <= fecha <= dt.date(2027, 12, 31)):
            raise ValueError
        out["fecha"] = fecha
    except ValueError:
        errors["fecha"] = "Fecha inválida."
    return out, errors


def _text(body: dict[str, Any], key: str, max_len: int, required: bool, errors: dict[str, str]) -> str | None:
    val = str(body.get(key) or "").strip()
    val = re.sub(r"[\x00-\x1f\x7f]", "", val)
    if required and not val:
        errors[key] = "Campo obligatorio."
    if len(val) > max_len:
        errors[key] = f"Máximo {max_len} caracteres."
    return val or None


def _write(op: str, values: dict[str, Any], resumen_audit: dict[str, Any]):
    ds = _ds()
    user = current_user()
    allowed, reason = ds.write_status(op)
    if not allowed:
        audit.record(f"alta_{op}", user["usuario"], user["rol"], request.remote_addr, "rechazado", motivo="escritura deshabilitada")
        return fail(403, "ESCRITURA_DESHABILITADA", reason or "Escritura deshabilitada.")
    values["evento_id"] = ds.cfg.event_id
    try:
        ds.write(op, values)
    except DataSourceError as exc:
        audit.record(f"alta_{op}", user["usuario"], user["rol"], request.remote_addr, "error", codigo=exc.code)
        raise
    audit.record(f"alta_{op}", user["usuario"], user["rol"], request.remote_addr, "ok", modo=ds.mode, **resumen_audit)
    return ok({"guardado": True}), 201


@bp.post("/gastos")
@requires("escribir")
def crear_gasto():
    body = request.get_json(silent=True) or {}
    out, errors = _validate_common(body)
    cat = _text(body, "categoria", 60, True, errors)
    if cat and cat not in mappings.GASTO_CATEGORIAS:
        errors["categoria"] = "Categoría inválida."
    concepto = _text(body, "concepto", 200, True, errors)
    pagado_por = _text(body, "pagado_por", 120, False, errors)
    if errors:
        return fail(422, "VALIDACION", "Revisá los datos ingresados.", campos=errors)
    values = {**out, "categoria": cat, "concepto": concepto, "pagado_por": pagado_por}
    return _write("gasto", values, {"categoria": cat, "importe": str(out["importe"]), "adelanto": bool(pagado_por)})


@bp.post("/pagos")
@requires("escribir")
def crear_pago():
    body = request.get_json(silent=True) or {}
    out, errors = _validate_common(body)
    persona = _text(body, "persona", 120, True, errors)
    tipo = _text(body, "tipo", 20, True, errors)
    if tipo and tipo not in mappings.PAGO_TIPOS:
        errors["tipo"] = "Tipo de pago inválido."
    obs = _text(body, "observaciones", 300, False, errors)
    if errors:
        return fail(422, "VALIDACION", "Revisá los datos ingresados.", campos=errors)
    values = {**out, "persona": persona, "tipo": tipo, "observaciones": obs}
    return _write("pago", values, {"tipo": tipo, "importe": str(out["importe"]), "persona": persona})


@bp.post("/auditoria/exportacion")
@requires("exportar")
def auditar_exportacion():
    body = request.get_json(silent=True) or {}
    user = current_user()
    dataset = re.sub(r"[^a-z_]", "", str(body.get("dataset", ""))[:40])
    filas = body.get("filas")
    audit.record("exportacion", user["usuario"], user["rol"], request.remote_addr, "ok", dataset=dataset, filas=filas if isinstance(filas, int) else None)
    return ok({"registrado": True})
