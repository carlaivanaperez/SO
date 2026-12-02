"""Lógica de negocio: evento, asistentes, responsabilidades y resumen general."""
from __future__ import annotations

from typing import Any

from database import mappings
from services import compras as compras_svc
from services import gastos as gastos_svc
from services.common import full_name, num, pct, unique_sorted
from services.datasource import DataSource

ESTADO_LABEL = {"confirmado": "Confirmado", "no_asiste": "No asiste", "pendiente": "Pendiente"}


# ---------------------------------------------------------------------------
# Evento
# ---------------------------------------------------------------------------

def evento(ds: DataSource) -> dict[str, Any] | None:
    rows = ds.get("resumen_evento").rows
    if not rows:
        return None
    r = rows[0]
    return {
        "nombre": r.get("evento"),
        "fecha": r.get("fecha_evento"),
        "hora_inicio": _hhmm(r.get("hora_inicio")),
        "hora_fin": _hhmm(r.get("hora_fin")),
        "lugar": r.get("lugar"),
        "direccion": r.get("direccion"),
        "cena": ds.cfg.dinner_time or None,
        "confirmados": int(num(r.get("confirmados"))),
        "total_personas": int(num(r.get("total_personas"))),
        "no_asisten": int(num(r.get("no_asisten"))),
        "pendientes": int(num(r.get("pendientes"))),
    }


def _hhmm(value: Any) -> str | None:
    if not value:
        return None
    s = str(value)
    if "T" in s:  # datetime ISO
        s = s.split("T", 1)[1]
    return s[:5]


# ---------------------------------------------------------------------------
# Asistentes
# ---------------------------------------------------------------------------

def asistentes(ds: DataSource) -> dict[str, Any]:
    res = ds.get("asistencia")
    completo = res.available
    aviso = None
    if res.available:
        filas = [_norm_asistente(r) for r in res.rows]
        fuente = mappings.VIEW_MAPPINGS["asistencia"]["view"]
        cols = set(mappings.VIEW_MAPPINGS["asistencia"]["columns"]) if ds.mode == "demo" else set(
            k for k, v in mappings.VIEW_MAPPINGS["asistencia"]["columns"].items() if v
        )
    else:
        filas = []
        for r in ds.get("confirmados").rows:
            acomp = int(num(r.get("acompanantes")))
            filas.append(
                _norm_asistente(
                    {**r, "estado": "Confirmado", "personas": 1 + acomp, "fecha_respuesta": None, "comentarios": None}
                )
            )
        fuente = "asado.vw_Confirmados"
        cols = {"apellido", "nombre", "area", "acompanantes", "preferencia_comida", "estado", "personas"}
        aviso = (
            "Se muestran solo los confirmados (vw_Confirmados). Para ver pendientes, "
            "no asisten, fechas y comentarios falta mapear " + (res.missing or "vw_Asistencia")
        )

    inconsistencias = _inconsistencias(filas, cols)
    ev = evento(ds)
    if ev and completo:
        conf = sum(1 for f in filas if f["estado_clave"] == "confirmado")
        if conf != ev["confirmados"]:
            inconsistencias.append(
                {
                    "persona": "—",
                    "tipo": "Totales distintos",
                    "detalle": f"vw_Asistencia tiene {conf} confirmados y vw_ResumenEvento informa {ev['confirmados']}.",
                    "severidad": "media",
                }
            )
    return {
        "filas": filas,
        "fuente": fuente,
        "completo": completo,
        "aviso": aviso,
        "columnas_disponibles": sorted(cols),
        "inconsistencias": inconsistencias,
        "opciones": {
            "areas": unique_sorted(f["area"] for f in filas),
            "estados": unique_sorted(f["estado"] for f in filas),
            "preferencias": unique_sorted(f["preferencia_comida"] for f in filas),
        },
    }


def _norm_asistente(r: dict[str, Any]) -> dict[str, Any]:
    clave = mappings.classify(r.get("estado"), mappings.ESTADOS_ASISTENCIA)
    acomp_raw = r.get("acompanantes")
    acomp = int(num(acomp_raw)) if acomp_raw is not None else None
    personas = r.get("personas")
    if personas is None and clave == "confirmado":
        personas = 1 + (acomp or 0)
    fecha = r.get("fecha_respuesta")
    if clave == "pendiente":
        situacion = "Sin respuesta"
    elif fecha:
        situacion = "Respondió"
    elif clave is None:
        situacion = "Estado no reconocido"
    else:
        situacion = "Respondió sin fecha registrada"
    return {
        "persona": full_name(r),
        "apellido": r.get("apellido"),
        "nombre": r.get("nombre"),
        "area": r.get("area") or None,
        "estado": r.get("estado") or "Sin estado",
        "estado_clave": clave or "otro",
        "acompanantes": acomp,
        "personas": int(num(personas)) if personas is not None else None,
        "preferencia_comida": r.get("preferencia_comida") or None,
        "fecha_respuesta": fecha,
        "situacion": situacion,
        "comentarios": r.get("comentarios"),
        "asistio": r.get("asistio"),
    }


def _inconsistencias(filas: list[dict[str, Any]], cols: set[str]) -> list[dict[str, Any]]:
    out = []
    vistos: dict[str, int] = {}
    for f in filas:
        key = f"{(f['apellido'] or '').lower()}|{(f['nombre'] or '').lower()}"
        vistos[key] = vistos.get(key, 0) + 1
        p = f["persona"]
        if "fecha_respuesta" in cols and f["estado_clave"] == "confirmado" and not f["fecha_respuesta"]:
            out.append({"persona": p, "tipo": "Confirmado sin fecha de respuesta", "detalle": "Registrar la fecha en que confirmó.", "severidad": "baja"})
        if "fecha_respuesta" in cols and f["estado_clave"] == "pendiente" and f["fecha_respuesta"]:
            out.append({"persona": p, "tipo": "Pendiente con fecha de respuesta", "detalle": "Tiene fecha de respuesta pero sigue pendiente.", "severidad": "media"})
        if f["estado_clave"] in ("no_asiste", "pendiente") and (f["acompanantes"] or 0) > 0:
            out.append({"persona": p, "tipo": "Acompañantes sin confirmar", "detalle": "Declara acompañantes pero no confirmó asistencia.", "severidad": "media"})
        if f["acompanantes"] is not None and f["acompanantes"] < 0:
            out.append({"persona": p, "tipo": "Acompañantes negativos", "detalle": "Valor inválido de acompañantes.", "severidad": "alta"})
        if "area" in cols and not f["area"]:
            out.append({"persona": p, "tipo": "Sin área", "detalle": "La persona no tiene área asignada.", "severidad": "baja"})
        if f["estado_clave"] == "otro":
            out.append({"persona": p, "tipo": "Estado no reconocido", "detalle": f"Valor '{f['estado']}': agregarlo en ESTADOS_ASISTENCIA (mappings.py).", "severidad": "media"})
    for f in filas:
        key = f"{(f['apellido'] or '').lower()}|{(f['nombre'] or '').lower()}"
        if vistos.get(key, 0) > 1:
            out.append({"persona": f["persona"], "tipo": "Posible duplicado", "detalle": "Aparece más de una vez en el listado.", "severidad": "media"})
            vistos[key] = 0
    return out


# ---------------------------------------------------------------------------
# Responsabilidades y tareas
# ---------------------------------------------------------------------------

def tareas(ds: DataSource) -> list[dict[str, Any]]:
    out = []
    for r in ds.get("tareas").rows:
        cupo = int(num(r.get("cupo")))
        asign = int(num(r.get("asignados")))
        faltan = int(num(r.get("faltan")))
        cobertura = "cubierta" if faltan <= 0 else ("sin_cubrir" if asign == 0 else "parcial")
        out.append(
            {
                "tarea": r.get("tarea"),
                "cupo": cupo,
                "asignados": asign,
                "faltan": faltan,
                "responsables": r.get("responsables"),
                "estado": r.get("estado"),
                "cobertura": cobertura,
                "pct": pct(min(asign, cupo), cupo) if cupo else None,
            }
        )
    return out


def kanban(lista: list[dict[str, Any]]) -> dict[str, Any]:
    cols: dict[str, list] = {"pendiente": [], "en_curso": [], "completada": []}
    por_estado = 0
    for t in lista:
        clave = mappings.classify(t.get("estado"), mappings.ESTADOS_TAREA_KANBAN)
        por = "estado"
        if clave:
            por_estado += 1
        else:
            clave = {"sin_cubrir": "pendiente", "parcial": "en_curso", "cubierta": "completada"}[t["cobertura"]]
            por = "cobertura"
        cols[clave].append({**t, "kanban_por": por})
    if por_estado == len(lista):
        criterio = "Según el estado informado por vw_Tareas."
    elif por_estado == 0:
        criterio = "Según cobertura de cupos (vw_Tareas no informa un estado de avance reconocible)."
    else:
        criterio = "Mixto: estado de vw_Tareas cuando es reconocible; si no, cobertura de cupos."
    return {"columnas": cols, "criterio": criterio}


def responsabilidades(ds: DataSource) -> dict[str, Any]:
    resp = ds.get("responsabilidades").rows
    por_persona: dict[str, dict[str, Any]] = {}
    for r in resp:
        p = por_persona.setdefault(r.get("persona") or "(sin nombre)", {"persona": r.get("persona"), "area": r.get("area"), "items": []})
        p["items"].append({k: r.get(k) for k in ("tipo", "que", "cantidad", "unidad", "rol")})
    lista = tareas(ds)
    alertas = ds.get("alertas").rows
    sin = ds.get("sin_tareas").rows
    return {
        "por_persona": sorted(por_persona.values(), key=lambda p: (p["persona"] or "").lower()),
        "tareas": lista,
        "sin_cubrir": [t for t in lista if t["faltan"] > 0],
        "sin_tareas": [{**r, "persona": full_name(r)} for r in sin],
        "alertas": [{**a, "persona": full_name(a)} for a in alertas],
        "kanban": kanban(lista),
        "totales": {
            "tareas": len(lista),
            "cubiertas": sum(1 for t in lista if t["faltan"] <= 0),
            "cupos": sum(t["cupo"] for t in lista),
            "asignados": sum(min(t["asignados"], t["cupo"]) for t in lista),
            "faltan": sum(max(t["faltan"], 0) for t in lista),
            "personas_con_tareas": len(por_persona),
        },
    }


# ---------------------------------------------------------------------------
# Resumen general (una sola respuesta agrupada)
# ---------------------------------------------------------------------------

def resumen(ds: DataSource) -> dict[str, Any]:
    ev = evento(ds)
    faltantes: list[str] = []
    if ev is None:
        faltantes.append("vw_ResumenEvento no devolvió filas para el evento configurado (EVENT_ID).")
        ev = {"confirmados": 0, "total_personas": 0, "no_asisten": 0, "pendientes": 0}

    areas = ds.get("confirmados_por_area").rows
    lista_tareas = tareas(ds)
    compras = compras_svc.compras(ds)
    consumo = compras_svc.consumo(ds)
    econ = gastos_svc.resumen_economico(ds, ev["total_personas"], consumo)
    faltantes.extend(econ.pop("faltantes"))
    alertas_cruce = ds.get("alertas").rows
    resp = ds.get("responsabilidades").rows

    invitados = ev["confirmados"] + ev["no_asisten"] + ev["pendientes"]
    respondieron = ev["confirmados"] + ev["no_asisten"]
    cupos = sum(t["cupo"] for t in lista_tareas)
    cubiertos = sum(min(t["asignados"], t["cupo"]) for t in lista_tareas)
    c_tot = compras["totales"]

    componentes = [
        {"nombre": "Respuestas de invitados", "pct": pct(respondieron, invitados), "detalle": f"{respondieron} de {invitados} respondieron"},
        {"nombre": "Cupos de tareas cubiertos", "pct": pct(cubiertos, cupos), "detalle": f"{cubiertos} de {cupos} cupos"},
        {"nombre": "Compras realizadas", "pct": pct(c_tot["comprados"], c_tot["productos"]), "detalle": f"{c_tot['comprados']} de {c_tot['productos']} productos"},
    ]
    validos = [c["pct"] for c in componentes if c["pct"] is not None]
    general = round(sum(validos) / len(validos), 1) if validos else None

    por_persona: dict[str, list[str]] = {}
    for r in resp:
        por_persona.setdefault(r.get("persona") or "(sin nombre)", []).append(r.get("que"))
    resp_resumen = [
        {"persona": k, "cantidad": len(v), "items": v} for k, v in sorted(por_persona.items(), key=lambda kv: kv[0].lower())
    ]

    alertas = []
    for t in lista_tareas:
        if t["asignados"] == 0 and t["cupo"] > 0:
            alertas.append({"nivel": "critica", "titulo": f"Tarea sin responsable: {t['tarea']}", "detalle": f"Faltan {t['faltan']} persona(s)."})
    for a in alertas_cruce:
        alertas.append({"nivel": "alta", "titulo": f"{a.get('tarea')}: {full_name(a)}", "detalle": a.get("situacion")})
    for t in lista_tareas:
        if 0 < t["asignados"] < t["cupo"]:
            alertas.append({"nivel": "media", "titulo": f"Cupos incompletos: {t['tarea']}", "detalle": f"Asignados {t['asignados']} de {t['cupo']}."})
    sin_resp = [c for c in compras["filas"] if not c["responsable"] and c["estado_clave"] != "comprado"]
    if sin_resp:
        alertas.append({"nivel": "alta", "titulo": f"{len(sin_resp)} producto(s) sin responsable de compra", "detalle": ", ".join(c["producto"] for c in sin_resp[:6])})
    if ev["pendientes"]:
        alertas.append({"nivel": "media", "titulo": f"{ev['pendientes']} invitado(s) sin confirmar", "detalle": "Pedir confirmación para cerrar cantidades."})

    return {
        "evento": ev,
        "kpis": {
            "invitados": invitados,
            "confirmados": ev["confirmados"],
            "personas": ev["total_personas"],
            "no_asisten": ev["no_asisten"],
            "pendientes": ev["pendientes"],
            "pct_confirmacion": pct(ev["confirmados"], invitados),
            "areas": len([a for a in areas if num(a.get("confirmados")) > 0]),
            "tareas_total": len(lista_tareas),
            "tareas_cubiertas": sum(1 for t in lista_tareas if t["faltan"] <= 0),
            "tareas_pendientes": sum(1 for t in lista_tareas if t["faltan"] > 0),
            "compras_total": c_tot["productos"],
            "compras_pendientes": c_tot["productos"] - c_tot["comprados"],
            **econ["kpis"],
        },
        "areas": [{"area": a.get("area") or "(sin área)", "confirmados": int(num(a.get("confirmados"))), "personas": int(num(a.get("personas")))} for a in areas],
        "estados": [
            {"clave": "confirmado", "estado": "Confirmados", "cantidad": ev["confirmados"]},
            {"clave": "pendiente", "estado": "Pendientes", "cantidad": ev["pendientes"]},
            {"clave": "no_asiste", "estado": "No asisten", "cantidad": ev["no_asisten"]},
        ],
        "progreso": {"general": general, "componentes": componentes},
        "responsabilidades": resp_resumen,
        "proximas_tareas": [t for t in lista_tareas if t["faltan"] > 0][:8],
        "alertas": alertas,
        "economia": econ["detalle"],
        "faltantes": faltantes,
    }
