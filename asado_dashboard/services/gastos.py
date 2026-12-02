"""Gastos, división del dinero y cierre del evento.

Reglas de conciliación (para no contar dos veces el mismo dinero):

* **Adelanto para compras**: dinero que una persona puso para pagar un gasto
  (``gastos.pagado_por`` / ``division.adelanto_compras``). Es un crédito a su
  favor, NO es recaudación.
* **Pago de cuota**: dinero entregado a la caja común para cubrir la cuota
  individual (``division.pagado_cuota``). Es la recaudación.
* **Reintegro**: dinero devuelto desde la caja a quien adelantó
  (``division.reintegrado``).

Por persona:  cubierto = pagado_cuota + adelanto_compras − reintegrado
              neto     = cubierto − cuota   (>0 se le debe reintegrar, <0 debe)

Caja común:   saldo = recaudado − (gastos − adelantos) − reintegrados
Balance:      saldo de caja + deuda pendiente − reintegros pendientes
              (debería ser 0 cuando la suma de cuotas iguala los gastos).
"""
from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from database import mappings
from services.common import dec, fmt_ars, money, num, pct
from services.datasource import DataSource

TOLERANCIA = Decimal("1.00")  # diferencias menores a $1 se consideran saldadas


def gastos(ds: DataSource, *, detalle: bool) -> dict[str, Any]:
    res = ds.get("gastos")
    if not res.available:
        return {"disponible": False, "motivo": res.missing, "filas": [], "total": None, "por_categoria": []}
    filas = []
    por_cat: dict[str, Decimal] = {}
    total = Decimal("0")
    for r in res.rows:
        imp = dec(r.get("importe"))
        total += imp
        cat = r.get("categoria") or "Sin categoría"
        por_cat[cat] = por_cat.get(cat, Decimal("0")) + imp
        if detalle:
            filas.append({**r, "importe": money(imp), "es_adelanto": bool(r.get("pagado_por"))})
    adelantos = sum((dec(r.get("importe")) for r in res.rows if r.get("pagado_por")), Decimal("0"))
    return {
        "disponible": True,
        "motivo": None,
        "filas": filas,
        "total": money(total),
        "adelantos_en_gastos": money(adelantos) if "pagado_por" in _cols(ds, "gastos") else None,
        "cantidad": len(res.rows),
        "por_categoria": [
            {"categoria": k, "importe": money(v)} for k, v in sorted(por_cat.items(), key=lambda kv: -kv[1])
        ],
    }


def _cols(ds: DataSource, key: str) -> set[str]:
    m = mappings.VIEW_MAPPINGS[key]["columns"]
    if ds.mode == "demo":
        return set(m)
    return {k for k, v in m.items() if v}


def presupuesto(ds: DataSource, consumo: list[dict[str, Any]] | None = None) -> float | None:
    if consumo is None:
        consumo = ds.get("consumo").rows
    vals = [c.get("costo_estimado") for c in consumo if c.get("costo_estimado") is not None]
    return money(sum(num(v) for v in vals)) if vals else None


def division(ds: DataSource) -> dict[str, Any]:
    res = ds.get("division")
    g = gastos(ds, detalle=False)
    if not res.available:
        return {"disponible": False, "motivo": res.missing, "filas": [], "totales": None}

    cols = _cols(ds, "division")
    filas_raw = res.rows
    aportantes = [r for r in filas_raw if ("aporta" not in cols) or _truthy(r.get("aporta"))]
    total_gastos = dec(g["total"]) if g["disponible"] else None

    cuota_calc = None
    cuota_origen = "vista"
    if not any(r.get("cuota") is not None for r in filas_raw):
        cuota_origen = "calculada"
        if total_gastos is not None and aportantes:
            cuota_calc = (total_gastos / len(aportantes)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    filas = []
    for r in filas_raw:
        aporta = ("aporta" not in cols) or _truthy(r.get("aporta"))
        if cuota_origen == "vista":
            cuota = dec(r.get("cuota")) if aporta else Decimal("0")
        else:
            cuota = (cuota_calc or Decimal("0")) if aporta else Decimal("0")
        pagado = dec(r.get("pagado_cuota"))
        adel = dec(r.get("adelanto_compras"))
        reint = dec(r.get("reintegrado"))
        cubierto = pagado + adel - reint
        neto = cubierto - cuota
        if cuota <= 0:
            estado, clave = "Sin cuota", "sin_cuota"
        elif neto >= -TOLERANCIA:
            estado, clave = "Pagó", "pagado"
        elif cubierto > 0:
            estado, clave = "Pago parcial", "parcial"
        else:
            estado, clave = "No pagó", "no_pago"
        filas.append(
            {
                "persona": r.get("persona"),
                "area": r.get("area"),
                "aporta": aporta,
                "cuota": money(cuota),
                "pagado_cuota": money(pagado),
                "adelanto_compras": money(adel),
                "reintegrado": money(reint),
                "cubierto": money(cubierto),
                "saldo": money(neto),
                "deuda": money(-neto) if neto < -TOLERANCIA else 0.0,
                "reintegro_pendiente": money(neto) if neto > TOLERANCIA else 0.0,
                "estado_pago": estado,
                "estado_clave": clave,
            }
        )

    recaudado = sum((dec(f["pagado_cuota"]) for f in filas), Decimal("0"))
    adelantos = sum((dec(f["adelanto_compras"]) for f in filas), Decimal("0"))
    reintegrados = sum((dec(f["reintegrado"]) for f in filas), Decimal("0"))
    deuda = sum((dec(f["deuda"]) for f in filas), Decimal("0"))
    reint_pend = sum((dec(f["reintegro_pendiente"]) for f in filas), Decimal("0"))
    suma_cuotas = sum((dec(f["cuota"]) for f in filas), Decimal("0"))
    cubierto_util = sum((min(dec(f["cubierto"]), dec(f["cuota"])) for f in filas if f["cuota"] > 0), Decimal("0"))

    avisos = []
    caja = None
    balance = None
    if total_gastos is not None:
        caja = recaudado - (total_gastos - adelantos) - reintegrados
        balance = caja + deuda - reint_pend
        if abs(suma_cuotas - total_gastos) > Decimal(len(filas) or 1):
            avisos.append(
                f"La suma de cuotas ({money(suma_cuotas)}) difiere del total de gastos ({money(total_gastos)})."
            )
        if g.get("adelantos_en_gastos") is not None and abs(dec(g["adelantos_en_gastos"]) - adelantos) > TOLERANCIA:
            avisos.append(
                "Los adelantos registrados en la división no coinciden con los gastos marcados como "
                "'pagado por' una persona. Revisar para evitar duplicaciones."
            )
    else:
        avisos.append("Sin gastos reales disponibles: no se puede calcular el saldo de caja.")

    return {
        "disponible": True,
        "motivo": None,
        "cuota_origen": cuota_origen,
        "filas": filas,
        "totales": {
            "participantes": len(filas),
            "aportantes": sum(1 for f in filas if f["aporta"]),
            "cuota": money(cuota_calc) if cuota_calc is not None else _moda([f["cuota"] for f in filas if f["aporta"]]),
            "suma_cuotas": money(suma_cuotas),
            "gastos": money(total_gastos) if total_gastos is not None else None,
            "recaudado": money(recaudado),
            "adelantos": money(adelantos),
            "reintegrados": money(reintegrados),
            "deuda_pendiente": money(deuda),
            "reintegros_pendientes": money(reint_pend),
            "saldo_caja": money(caja) if caja is not None else None,
            "balance": money(balance) if balance is not None else None,
            "pct_recaudacion": pct(float(cubierto_util), float(suma_cuotas)),
            "pagaron": sum(1 for f in filas if f["estado_clave"] == "pagado"),
            "parcial": sum(1 for f in filas if f["estado_clave"] == "parcial"),
            "no_pagaron": sum(1 for f in filas if f["estado_clave"] == "no_pago"),
            "con_adelantos": sum(1 for f in filas if f["adelanto_compras"] > 0),
        },
        "avisos": avisos,
    }


def _truthy(v: Any) -> bool:
    if isinstance(v, str):
        return mappings.normalize(v) in {"1", "si", "true", "s", "yes", "x"}
    return bool(v)


def _moda(values: list[float]) -> float | None:
    if not values:
        return None
    return max(set(values), key=values.count)


def resumen_economico(ds: DataSource, personas: int, consumo: list[dict[str, Any]]) -> dict[str, Any]:
    """Indicadores económicos agregados (sin datos individuales)."""
    faltantes = []
    pres = presupuesto(ds, consumo)
    if pres is None:
        faltantes.append("Presupuesto estimado: vw_ConsumoPorMomento no informa costo_estimado.")
    g = gastos(ds, detalle=False)
    gasto_real = g["total"] if g["disponible"] else None
    if not g["disponible"]:
        faltantes.append("Gastos reales: " + (g["motivo"] or "vw_Gastos sin mapear"))
    base = gasto_real if gasto_real else pres
    costo_pp = money(dec(base) / personas) if base and personas else None
    div = division(ds)
    recaudado = div["totales"]["recaudado"] if div["disponible"] else None
    return {
        "kpis": {
            "presupuesto": pres,
            "gasto_real": gasto_real,
            "costo_por_persona": costo_pp,
            "costo_por_persona_base": "gasto real" if gasto_real else ("presupuesto" if pres else None),
        },
        "detalle": {
            "presupuesto": pres,
            "gasto_real": gasto_real,
            "diferencia": money(dec(pres) - dec(gasto_real)) if pres is not None and gasto_real is not None else None,
            "pct_ejecutado": pct(gasto_real, pres) if pres and gasto_real is not None else None,
            "recaudado": recaudado,
            "pct_recaudacion": div["totales"]["pct_recaudacion"] if div["disponible"] else None,
            "por_categoria": g["por_categoria"],
        },
        "faltantes": faltantes,
    }


def cierre(ds: DataSource, asistentes: dict[str, Any], ev: dict[str, Any] | None) -> dict[str, Any]:
    faltantes: list[dict[str, str]] = []
    g = gastos(ds, detalle=False)
    div = division(ds)
    pres = presupuesto(ds)

    # Asistencia efectiva
    efectiva = None
    filas = asistentes["filas"]
    tiene_asistio = "asistio" in asistentes["columnas_disponibles"] and asistentes["completo"]
    if tiene_asistio and any(f["asistio"] is not None for f in filas):
        efectiva = sum(1 for f in filas if _truthy(f["asistio"]))
    else:
        faltantes.append({"dato": "Asistencia efectiva", "como": "Agregar/mapear la columna 'asistio' en vw_Asistencia (mappings.py) y registrarla después del evento."})
    if not g["disponible"]:
        faltantes.append({"dato": "Gastos definitivos", "como": g["motivo"] or "Mapear vw_Gastos."})
    if not div["disponible"]:
        faltantes.append({"dato": "División por persona (cuota, recaudación, deudas, reintegros)", "como": div["motivo"] or "Mapear vw_DivisionPlata."})
    faltantes.append({"dato": "Observaciones manuales del cierre", "como": "No existe tabla para observaciones. Requiere definir una tabla (p. ej. asado.ObservacionCierre) con aprobación del responsable de la base."})

    t = div["totales"] if div["disponible"] else {}
    observaciones = []
    if div["disponible"]:
        observaciones.extend(div["avisos"])
        if t.get("no_pagaron"):
            observaciones.append(f"{t['no_pagaron']} persona(s) todavía no pagaron su cuota.")
        if t.get("reintegros_pendientes"):
            observaciones.append("Hay reintegros pendientes para quienes adelantaron dinero en compras.")
    if g["disponible"] and pres:
        dif = g["total"] - pres
        observaciones.append(
            f"El gasto real {'superó' if dif > 0 else 'quedó por debajo de'} el presupuesto estimado en {fmt_ars(abs(dif))}."
        )
    if efectiva is not None and ev:
        observaciones.append(f"Asistieron {efectiva} de {ev['confirmados']} confirmados.")

    balance = t.get("balance")
    if not div["disponible"] or balance is None:
        estado = "Sin datos suficientes"
    elif abs(balance) <= 1 and not t.get("deuda_pendiente") and not t.get("reintegros_pendientes"):
        estado = "Cerrado"
    else:
        estado = "Abierto"

    deudores = [f for f in div["filas"] if f["deuda"] > 0] if div["disponible"] else []
    a_reintegrar = [f for f in div["filas"] if f["reintegro_pendiente"] > 0] if div["disponible"] else []
    return {
        "estado": estado,
        "asistencia": {
            "confirmados": ev["confirmados"] if ev else None,
            "personas": ev["total_personas"] if ev else None,
            "efectiva": efectiva,
            "pct": pct(efectiva, ev["confirmados"]) if (efectiva is not None and ev) else None,
        },
        "presupuesto": pres,
        "gastos_definitivos": g["total"] if g["disponible"] else None,
        "por_categoria": g["por_categoria"],
        "aportantes": t.get("aportantes"),
        "cuota": t.get("cuota"),
        "recaudado": t.get("recaudado"),
        "adelantos": t.get("adelantos"),
        "deuda_pendiente": t.get("deuda_pendiente"),
        "reintegros_pendientes": t.get("reintegros_pendientes"),
        "reintegrados": t.get("reintegrados"),
        "saldo_caja": t.get("saldo_caja"),
        "balance": balance,
        "deudores": deudores,
        "a_reintegrar": a_reintegrar,
        "observaciones": observaciones,
        "faltantes": faltantes,
    }
