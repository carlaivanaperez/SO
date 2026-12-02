"""Menú, compras, consumo por momento y valores de la calculadora."""
from __future__ import annotations

from typing import Any

from database import mappings
from services.common import money, num, pct
from services.datasource import DataSource

MOMENTOS = ["Entrada", "Plato principal", "Acompañamientos", "Bebidas", "Postre"]
MOMENTO_ICONO = {
    "entrada": "bi-fire",
    "plato principal": "bi-egg-fried",
    "acompanamientos": "bi-basket2",
    "bebidas": "bi-cup-straw",
    "postre": "bi-cake2",
}


def _momento_orden(m: str | None) -> int:
    key = mappings.normalize(m)
    for i, name in enumerate(MOMENTOS):
        if mappings.normalize(name) == key:
            return i
    return len(MOMENTOS)


def consumo(ds: DataSource) -> list[dict[str, Any]]:
    out = []
    for r in ds.get("consumo").rows:
        out.append(
            {
                "momento": r.get("momento"),
                "productos": int(num(r.get("productos"))),
                "kg": r.get("kg"),
                "litros": r.get("litros"),
                "g_x_persona": r.get("g_x_persona"),
                "costo_estimado": r.get("costo_estimado"),
                "icono": MOMENTO_ICONO.get(mappings.normalize(r.get("momento")), "bi-circle"),
            }
        )
    return out


def compras(ds: DataSource) -> dict[str, Any]:
    base = ds.get("compras").rows
    lista = ds.get("lista_compras")
    precios: dict[str, dict[str, Any]] = {}
    if lista.available:
        for r in lista.rows:
            precios[mappings.normalize(r.get("producto"))] = r

    filas = []
    for r in base:
        extra = precios.get(mappings.normalize(r.get("producto")), {})
        clave = mappings.classify(r.get("estado"), mappings.ESTADOS_COMPRA) or "otro"
        precio = extra.get("precio_unitario")
        costo = extra.get("costo_estimado")
        if costo is None and precio is not None and r.get("cantidad") is not None:
            costo = money(num(precio) * num(r.get("cantidad")))
        filas.append(
            {
                "momento": r.get("momento"),
                "categoria": r.get("categoria"),
                "producto": r.get("producto"),
                "presentacion": r.get("presentacion"),
                "cantidad": r.get("cantidad"),
                "unidad": r.get("unidad"),
                "responsable": r.get("responsable"),
                "estado": r.get("estado") or "Sin estado",
                "estado_clave": clave,
                "precio_unitario": precio,
                "costo_estimado": costo,
                "cantidad_comprada": extra.get("cantidad_comprada"),
            }
        )
    con_costo = [f for f in filas if f["costo_estimado"] is not None]
    totales = {
        "productos": len(filas),
        "comprados": sum(1 for f in filas if f["estado_clave"] == "comprado"),
        "en_curso": sum(1 for f in filas if f["estado_clave"] == "en_curso"),
        "pendientes": sum(1 for f in filas if f["estado_clave"] in ("pendiente", "otro")),
        "sin_responsable": sum(1 for f in filas if not f["responsable"]),
        "costo_estimado": money(sum(num(f["costo_estimado"]) for f in con_costo)) if con_costo else None,
        "productos_con_precio": len(con_costo),
    }
    totales["pct_comprado"] = pct(totales["comprados"], totales["productos"])
    return {
        "filas": filas,
        "totales": totales,
        "precios_disponibles": lista.available,
        "aviso_precios": None if lista.available else (
            "Precio unitario, costo por producto y cantidad comprada: dato no disponible. "
            + (lista.missing or "")
        ),
    }


def menu(ds: DataSource, personas: int) -> dict[str, Any]:
    data = compras(ds)
    cons = {mappings.normalize(c["momento"]): c for c in consumo(ds)}
    grupos: dict[str, dict[str, Any]] = {}
    for f in data["filas"]:
        m = f["momento"] or "Otros"
        g = grupos.setdefault(
            m,
            {
                "momento": m,
                "orden": _momento_orden(m),
                "icono": MOMENTO_ICONO.get(mappings.normalize(m), "bi-circle"),
                "productos": [],
                "consumo": cons.get(mappings.normalize(m)),
            },
        )
        por_persona = None
        cant = f["cantidad"]
        if cant is not None and personas:
            unidad = mappings.normalize(f["unidad"])
            if unidad in ("kg", "kilo", "kilos", "kilogramos"):
                por_persona = {"valor": round(num(cant) * 1000 / personas), "unidad": "g"}
            elif unidad in ("l", "lt", "litro", "litros"):
                por_persona = {"valor": round(num(cant) * 1000 / personas), "unidad": "ml"}
            else:
                por_persona = {"valor": round(num(cant) / personas, 2), "unidad": f["unidad"] or ""}
        g["productos"].append({**f, "por_persona": por_persona})

    # Momentos definidos sin productos (por ejemplo, postre "a definir").
    for name in MOMENTOS:
        grupos.setdefault(
            name,
            {"momento": name, "orden": _momento_orden(name), "icono": MOMENTO_ICONO.get(mappings.normalize(name), "bi-circle"), "productos": [], "consumo": cons.get(mappings.normalize(name))},
        )

    menu_extra = ds.get("menu")
    return {
        "personas": personas,
        "momentos": sorted(grupos.values(), key=lambda g: g["orden"]),
        "totales": data["totales"],
        "menu_descriptivo": menu_extra.rows if menu_extra.available else None,
        "aviso_menu": None if menu_extra.available else menu_extra.missing,
    }


# ---------------------------------------------------------------------------
# Calculadora (valores orientativos; NO son indicadores productivos)
# ---------------------------------------------------------------------------
# Distribución orientativa para 26 asistentes, provista por la organización.
CALC_BASE_PERSONAS = 26
CALC_ITEMS = [
    {"grupo": "Carne", "momento": "Entrada", "producto": "Chorizos", "cantidad": 2.6, "unidad": "kg"},
    {"grupo": "Carne", "momento": "Entrada", "producto": "Matambrito de cerdo", "cantidad": 2.0, "unidad": "kg"},
    {"grupo": "Carne", "momento": "Plato principal", "producto": "Asado de tira", "cantidad": 5.5, "unidad": "kg"},
    {"grupo": "Carne", "momento": "Plato principal", "producto": "Vacío", "cantidad": 3.5, "unidad": "kg"},
    {"grupo": "Ensaladas", "momento": "Acompañamientos", "producto": "Lechuga y tomate", "cantidad": 1.8, "unidad": "kg"},
    {"grupo": "Ensaladas", "momento": "Acompañamientos", "producto": "Rúcula y parmesano", "cantidad": 1.0, "unidad": "kg"},
    {"grupo": "Ensaladas", "momento": "Acompañamientos", "producto": "Papa, zanahoria y huevo", "cantidad": 2.0, "unidad": "kg"},
    {"grupo": "Ensaladas", "momento": "Acompañamientos", "producto": "Criollita", "cantidad": 0.8, "unidad": "kg"},
    {"grupo": "Ensaladas", "momento": "Acompañamientos", "producto": "Repollo y zanahoria", "cantidad": 1.2, "unidad": "kg"},
    {"grupo": "Pan", "momento": "Acompañamientos", "producto": "Pan", "cantidad": 3.0, "unidad": "kg"},
    {"grupo": "Postre", "momento": "Postre", "producto": "Postre", "cantidad": 29, "unidad": "porción"},
]
CALC_GUIAS = {
    "Carne": {"min": 500, "max": 550, "unidad": "g crudos por persona", "nota": "Incluye hueso y entradas."},
    "Ensaladas": {"min": 200, "max": 260, "unidad": "g por persona", "nota": ""},
    "Pan": {"min": 110, "max": 120, "unidad": "g por persona", "nota": "Aprox. 115 g."},
    "Postre": {"min": 1, "max": 1.15, "unidad": "porción por persona", "nota": "Una porción por persona más un margen."},
}


def calculadora(ds: DataSource, personas: int | None) -> dict[str, Any]:
    """Valores iniciales de la calculadora. Los precios se toman de la base si
    están disponibles; nunca se guardan cambios en SQL Server."""
    precios: dict[str, Any] = {}
    try:
        data = compras(ds)
        for f in data["filas"]:
            if f["precio_unitario"] is not None:
                precios[mappings.normalize(f["producto"])] = f["precio_unitario"]
    except Exception:  # la calculadora funciona aunque falle la base
        data = None
    items = []
    for it in CALC_ITEMS:
        key = mappings.normalize(it["producto"])
        precio = precios.get(key)
        if precio is None:
            # coincidencia parcial (p. ej. "Criollita" vs "Criollita de morrones...")
            precio = next((v for k, v in precios.items() if k.startswith(key) or key.startswith(k)), None)
        items.append({**it, "precio": precio})
    return {
        "base_personas": CALC_BASE_PERSONAS,
        "personas_actuales": personas,
        "items": items,
        "guias": CALC_GUIAS,
        "precios_desde_base": bool(precios),
    }
