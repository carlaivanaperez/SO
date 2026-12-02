"""Datos de DEMOSTRACIÓN (ficticios).

Solo se usan con APP_DEMO_MODE=true y la interfaz lo indica con una franja
visible. Respetan las columnas del contrato de datos para que el diseño se vea
igual que con SQL Server. Los nombres de quienes figuran como responsables
iniciales provienen del pedido; el resto de las personas, montos y fechas son
inventados.
"""
from __future__ import annotations

import copy
from typing import Any

AREAS = [
    "Infraestructura",
    "Mesa de Ayuda",
    "Desarrollo Core",
    "Canales Digitales",
    "Seguridad Informática",
    "Base de Datos",
    "Producción y Operaciones",
    "Redes y Comunicaciones",
    "Arquitectura",
    "Calidad y Testing",
    "Gestión de Proyectos",
    "Soporte a Sucursales",
    "Datos y BI",
    "Jefatura de Tecnología",
]

# (empleado_id, apellido, nombre, area_idx, estado, acompañantes, preferencia, fecha_respuesta, comentario)
_PERSONAS = [
    (1, "Pérez", "Carla", 6, "Confirmado", 0, "Común", "2026-11-10", "Llevo la criollita"),
    (2, "Branchi", "Debra", 2, "Confirmado", 0, "Vegetariana", "2026-11-11", ""),
    (3, "Bay", "Cinthya", 1, "Confirmado", 0, "Común", "2026-11-11", ""),
    (4, "Gómez", "Soledad", 6, "Confirmado", 0, "Común", "2026-11-12", ""),
    (5, "Fleitas", "Mireya", 11, "Confirmado", 0, "Sin TACC", "2026-11-12", "Celíaca"),
    (6, "Bogarín", "Marta", 13, "Confirmado", 0, "Común", "2026-11-13", "Compro el postre"),
    (7, "Acosta", "Julián", 0, "Confirmado", 1, "Común", "2026-11-14", "Voy con mi pareja"),
    (8, "Benítez", "Lucía", 3, "Confirmado", 0, "Común", "2026-11-14", ""),
    (9, "Cabrera", "Martín", 4, "Confirmado", 0, "Común", "2026-11-15", ""),
    (10, "Duarte", "Paula", 5, "Confirmado", 0, "Vegetariana", "2026-11-15", ""),
    (11, "Escobar", "Diego", 7, "Confirmado", 0, "Común", "2026-11-16", "Puedo ayudar en la parrilla"),
    (12, "Ferreyra", "Natalia", 8, "Confirmado", 0, "Común", "2026-11-16", ""),
    (13, "Giménez", "Hernán", 9, "Confirmado", 0, "Sin cerdo", "2026-11-17", ""),
    (14, "Herrera", "Valeria", 10, "Confirmado", 0, "Común", None, "Confirmó por chat"),
    (15, "Ibarra", "Sebastián", 12, "Confirmado", 0, "Común", "2026-11-18", ""),
    (16, "Juárez", "Romina", 0, "Confirmado", 0, "Común", "2026-11-18", ""),
    (17, "Ledesma", "Gustavo", 2, "Confirmado", 0, "Común", "2026-11-19", "Asador"),
    (18, "Medina", "Florencia", 3, "Confirmado", 0, "Común", "2026-11-19", ""),
    (19, "Núñez", "Ezequiel", 4, "Confirmado", 0, "Común", "2026-11-20", ""),
    (20, "Ortiz", "Agustina", 5, "Confirmado", 0, "Vegetariana", "2026-11-20", ""),
    (21, "Paz", "Federico", 7, "Confirmado", 0, "Común", None, ""),
    (22, "Quiroga", "Daniela", 1, "Confirmado", 0, "Común", "2026-11-21", ""),
    (23, "Ríos", "Matías", 8, "Confirmado", 0, "Común", "2026-11-22", ""),
    (24, "Sosa", "Camila", 9, "Confirmado", 0, "Común", "2026-11-23", ""),
    (25, "Torres", "Ignacio", 12, "Confirmado", 0, "Común", "2026-11-24", ""),
    (26, "Vera", "Andrea", 13, "Confirmado", 0, "Común", "2026-11-25", ""),
    (27, "Aguirre", "Pablo", 10, "No asiste", 0, None, "2026-11-20", "Viaje familiar"),
    (28, "Castro", "Mariela", 11, "No asiste", 0, None, "2026-11-22", ""),
    (29, "Domínguez", "Ramiro", 0, "No asiste", 0, None, "2026-11-26", "Guardia"),
    (30, "Luna", "Graciela", 6, "Pendiente", 0, None, None, ""),
    (31, "Molina", "Tomás", 2, "Pendiente", 0, None, None, ""),
    (32, "Rojas", "Silvina", 3, "Pendiente", 0, None, None, "Confirma la semana próxima"),
    (33, "Suárez", "Leandro", 7, "Pendiente", 0, None, None, ""),
]


def _persona(pid: int) -> tuple:
    return next(p for p in _PERSONAS if p[0] == pid)


def _full(pid: int) -> str:
    p = _persona(pid)
    return f"{p[1]}, {p[2]}"


# tarea, cupo, asignados(ids)
_TAREAS = [
    ("Ensalada criolla", 1, [1]),
    ("Ensalada de rúcula y parmesano", 1, [2]),
    ("Ensalada de lechuga y tomate", 1, [3]),
    ("Ensalada de papa, zanahoria y huevo", 2, [4, 5]),
    ("Compra del postre", 1, [6]),
    ("Ensalada de repollo y zanahoria", 1, []),
    ("Asador", 2, [17, 11]),
    ("Compra de carne", 1, [7]),
    ("Compra de bebidas", 2, [9, 31]),
    ("Pan y hielo", 1, []),
    ("Carbón y leña", 1, [29]),
    ("Armado de mesas", 3, [12, 19]),
    ("Cobranza de cuotas", 1, [26]),
]

# momento, orden, categoria, producto, presentacion, cantidad, unidad, responsable_id, estado, precio_unitario
_COMPRAS = [
    ("Entrada", 1, "Carne", "Chorizos", "Kg", 2.6, "kg", 7, "Pendiente", 9800),
    ("Entrada", 1, "Carne", "Matambrito de cerdo", "Kg", 2.0, "kg", 7, "Pendiente", 12500),
    ("Plato principal", 2, "Carne", "Asado de tira", "Kg", 5.5, "kg", 7, "Pendiente", 14200),
    ("Plato principal", 2, "Carne", "Vacío", "Kg", 3.5, "kg", 7, "Pendiente", 16900),
    ("Acompañamientos", 3, "Ensaladas", "Lechuga y tomate", "Kg", 1.8, "kg", 3, "Comprado", 4200),
    ("Acompañamientos", 3, "Ensaladas", "Rúcula y parmesano", "Kg", 1.0, "kg", 2, "Comprado", 11800),
    ("Acompañamientos", 3, "Ensaladas", "Papa, zanahoria y huevo", "Kg", 2.0, "kg", 4, "En curso", 3600),
    ("Acompañamientos", 3, "Ensaladas", "Criollita de morrones, cebolla y ajo", "Kg", 0.8, "kg", 1, "Comprado", 5400),
    ("Acompañamientos", 3, "Ensaladas", "Repollo y zanahoria", "Kg", 1.2, "kg", None, "Pendiente", 2900),
    ("Acompañamientos", 3, "Panificados", "Pan", "Kg", 3.0, "kg", None, "Pendiente", 3200),
    ("Bebidas", 4, "Bebidas", "Gaseosas", "Botella 2,25 L", 12, "un", 9, "Pendiente", 2900),
    ("Bebidas", 4, "Bebidas", "Agua mineral", "Botella 2 L", 8, "un", 9, "Pendiente", 1500),
    ("Bebidas", 4, "Bebidas", "Vino tinto", "Botella 750 ml", 10, "un", 9, "Pendiente", 6500),
    ("Bebidas", 4, "Bebidas", "Cerveza", "Lata 473 ml", 24, "un", 9, "Pendiente", 1900),
    ("Bebidas", 4, "Insumos", "Hielo", "Bolsa 2 kg", 4, "un", None, "Pendiente", 2200),
    ("Postre", 5, "Postre", "Postre (a definir)", "Porción", 29, "porción", 6, "En curso", 2800),
]

_GASTOS = [
    (1, "2026-11-28", "Alquiler / lugar", "Seña Campito El Castillito", "Campito El Castillito", 60000, 26, "Transferencia"),
    (2, "2026-12-01", "Verdulería", "Verduras para ensaladas", "Verdulería del barrio", 28650, 3, "Efectivo"),
    (3, "2026-12-01", "Verdulería", "Rúcula y parmesano", "Almacén", 11800, 2, "Débito"),
    (4, "2026-12-02", "Descartables", "Platos, vasos y servilletas", "Mayorista", 18400, None, "Efectivo"),
    (5, "2026-12-02", "Carbón y leña", "Carbón 3 bolsas + leña", "Corralón", 21500, 11, "Efectivo"),
    (6, "2026-12-02", "Postre", "Seña de postres", "Pastelería", 30000, 6, "Transferencia"),
    (7, "2026-12-02", "Carne", "Seña carnicería (asado, vacío, achuras)", "Carnicería", 150000, 7, "Transferencia"),
    (8, "2026-12-02", "Bebidas", "Gaseosas y agua", "Mayorista", 49800, None, "Efectivo"),
]


def _asistencia() -> list[dict[str, Any]]:
    rows = []
    for pid, ape, nom, ai, estado, acomp, pref, fecha, com in _PERSONAS:
        rows.append(
            {
                "empleado_id": pid,
                "apellido": ape,
                "nombre": nom,
                "area": AREAS[ai],
                "estado": estado,
                "acompanantes": acomp,
                "personas": (1 + acomp) if estado == "Confirmado" else 0,
                "preferencia_comida": pref,
                "fecha_respuesta": fecha,
                "comentarios": com or None,
                "asistio": None,
            }
        )
    return rows


def _confirmados() -> list[dict[str, Any]]:
    out = [
        {
            "apellido": r["apellido"],
            "nombre": r["nombre"],
            "area": r["area"],
            "acompanantes": r["acompanantes"],
            "preferencia_comida": r["preferencia_comida"],
        }
        for r in _asistencia()
        if r["estado"] == "Confirmado"
    ]
    return sorted(out, key=lambda r: (r["apellido"], r["nombre"]))


def _por_area() -> list[dict[str, Any]]:
    agg: dict[str, dict[str, Any]] = {}
    for r in _asistencia():
        if r["estado"] != "Confirmado":
            continue
        a = agg.setdefault(r["area"], {"area": r["area"], "confirmados": 0, "personas": 0})
        a["confirmados"] += 1
        a["personas"] += r["personas"]
    return sorted(agg.values(), key=lambda a: -a["confirmados"])


def _resumen() -> list[dict[str, Any]]:
    asis = _asistencia()
    conf = [r for r in asis if r["estado"] == "Confirmado"]
    return [
        {
            "evento": "Asado de fin de año 2026",
            "fecha_evento": "2026-12-03",
            "hora_inicio": "21:00",
            "hora_fin": "02:00",
            "lugar": "Campito El Castillito",
            "direccion": "Dirección a confirmar (demo)",
            "confirmados": len(conf),
            "total_personas": sum(r["personas"] for r in conf),
            "no_asisten": sum(1 for r in asis if r["estado"] == "No asiste"),
            "pendientes": sum(1 for r in asis if r["estado"] == "Pendiente"),
        }
    ]


def _tareas() -> list[dict[str, Any]]:
    rows = []
    for tarea, cupo, ids in _TAREAS:
        asign = len(ids)
        faltan = max(cupo - asign, 0)
        estado = "Cubierta" if faltan == 0 else ("Sin cubrir" if asign == 0 else "Parcial")
        rows.append(
            {
                "tarea": tarea,
                "cupo": cupo,
                "asignados": asign,
                "faltan": faltan,
                "responsables": ", ".join(f"{_persona(i)[2]} {_persona(i)[1]}" for i in ids) or None,
                "estado": estado,
            }
        )
    return sorted(rows, key=lambda r: (-r["faltan"], r["tarea"]))


def _cruce() -> list[dict[str, Any]]:
    rows = []
    for tid, (tarea, _cupo, ids) in enumerate(_TAREAS, start=1):
        for i in ids:
            p = _persona(i)
            situ = {"Confirmado": "OK", "Pendiente": "Asignado sin confirmar asistencia", "No asiste": "Asignado pero no asiste"}[p[4]]
            rows.append({"tarea_id": tid, "empleado_id": i, "tarea": tarea, "apellido": p[1], "nombre": p[2], "situacion": situ})
    return rows


def _alertas() -> list[dict[str, Any]]:
    return sorted([r for r in _cruce() if r["situacion"] != "OK"], key=lambda r: r["tarea"])


def _sin_tareas() -> list[dict[str, Any]]:
    con = {r["empleado_id"] for r in _cruce()}
    return [
        {"apellido": r["apellido"], "nombre": r["nombre"], "area": r["area"]}
        for r in sorted(_asistencia(), key=lambda r: (r["apellido"], r["nombre"]))
        if r["estado"] == "Confirmado" and r["empleado_id"] not in con
    ]


def _responsabilidades() -> list[dict[str, Any]]:
    rows = []
    for tarea, _cupo, ids in _TAREAS:
        for i in ids:
            p = _persona(i)
            tipo = "Ensalada" if tarea.startswith("Ensalada") else ("Compra" if tarea.startswith("Compra") else "Tarea")
            rows.append(
                {"persona": _full(i), "area": AREAS[p[3]], "tipo": tipo, "que": tarea, "cantidad": None, "unidad": None, "rol": "Responsable"}
            )
    for c in _COMPRAS:
        if c[7]:
            p = _persona(c[7])
            rows.append(
                {"persona": _full(c[7]), "area": AREAS[p[3]], "tipo": "Producto", "que": c[3], "cantidad": c[5], "unidad": c[6], "rol": "Compra / prepara"}
            )
    return sorted(rows, key=lambda r: (r["persona"], r["tipo"], r["que"]))


def _compras() -> list[dict[str, Any]]:
    return [
        {
            "momento": c[0],
            "categoria": c[2],
            "producto": c[3],
            "presentacion": c[4],
            "cantidad": c[5],
            "unidad": c[6],
            "responsable": _full(c[7]) if c[7] else None,
            "estado": c[8],
        }
        for c in _COMPRAS
    ]


def _lista_compras() -> list[dict[str, Any]]:
    return [
        {
            "producto": c[3],
            "precio_unitario": c[9],
            "costo_estimado": round(c[5] * c[9], 2),
            "cantidad_comprada": c[5] if c[8] == "Comprado" else None,
        }
        for c in _COMPRAS
    ]


def _consumo() -> list[dict[str, Any]]:
    personas = _resumen()[0]["total_personas"]
    out: dict[str, dict[str, Any]] = {}
    for c in _COMPRAS:
        m = out.setdefault(c[0], {"momento": c[0], "orden": c[1], "productos": 0, "kg": 0.0, "litros": 0.0, "g_x_persona": 0, "costo_estimado": 0.0})
        m["productos"] += 1
        if c[6] == "kg":
            m["kg"] += c[5]
        if c[3] in ("Gaseosas",):
            m["litros"] += c[5] * 2.25
        elif c[3] == "Agua mineral":
            m["litros"] += c[5] * 2
        elif c[3] == "Vino tinto":
            m["litros"] += c[5] * 0.75
        elif c[3] == "Cerveza":
            m["litros"] += c[5] * 0.473
        m["costo_estimado"] += c[5] * c[9]
    rows = []
    for m in sorted(out.values(), key=lambda m: m["orden"]):
        m["kg"] = round(m["kg"], 2)
        m["litros"] = round(m["litros"], 2)
        m["g_x_persona"] = round(m["kg"] * 1000 / personas) if personas else None
        m["costo_estimado"] = round(m["costo_estimado"], 2)
        m.pop("orden")
        rows.append(m)
    return rows


def _gastos() -> list[dict[str, Any]]:
    return [
        {
            "gasto_id": g[0],
            "fecha": g[1],
            "categoria": g[2],
            "concepto": g[3],
            "proveedor": g[4],
            "importe": g[5],
            "pagado_por": _full(g[6]) if g[6] else None,
            "medio_pago": g[7],
            "comprobante": f"DEMO-{g[0]:04d}",
            "observaciones": None,
        }
        for g in _GASTOS
    ]


# Pagos de cuota individuales ficticios (id -> importe)
_PAGOS_CUOTA = {1: 14000, 2: 14000, 3: 7000, 4: 14000, 5: 14000, 8: 14000, 9: 5000, 10: 14000, 12: 14000, 13: 14000, 15: 10000, 16: 14000, 18: 14000, 20: 14000, 22: 14000, 24: 7000, 25: 14000}


def _division() -> list[dict[str, Any]]:
    adelantos: dict[str, float] = {}
    for g in _gastos():
        if g["pagado_por"]:
            adelantos[g["pagado_por"]] = adelantos.get(g["pagado_por"], 0) + g["importe"]
    rows = []
    for r in _asistencia():
        if r["estado"] != "Confirmado":
            continue
        name = f"{r['apellido']}, {r['nombre']}"
        rows.append(
            {
                "empleado_id": r["empleado_id"],
                "persona": name,
                "area": r["area"],
                "aporta": 1,
                "cuota": None,  # se calcula en la aplicación
                "pagado_cuota": _PAGOS_CUOTA.get(r["empleado_id"], 0),
                "adelanto_compras": adelantos.get(name, 0),
                "reintegrado": 0,
            }
        )
    return sorted(rows, key=lambda r: r["persona"])


def _menu() -> list[dict[str, Any]]:
    return []  # la página de menú se arma desde vw_Compras


_BUILDERS = {
    "resumen_evento": _resumen,
    "confirmados": _confirmados,
    "confirmados_por_area": _por_area,
    "responsabilidades": _responsabilidades,
    "tareas": _tareas,
    "alertas": _alertas,
    "sin_tareas": _sin_tareas,
    "consumo": _consumo,
    "compras": _compras,
    "asistencia": _asistencia,
    "gastos": _gastos,
    "division": _division,
    "lista_compras": _lista_compras,
    "menu": _menu,
}

# Registros agregados en modo demo + escritura (solo en memoria).
DEMO_EXTRA: dict[str, list[dict[str, Any]]] = {"gastos": [], "pagos": []}


def get(name: str) -> list[dict[str, Any]]:
    rows = copy.deepcopy(_BUILDERS[name]())
    if name == "gastos":
        rows.extend(copy.deepcopy(DEMO_EXTRA["gastos"]))
    if name == "division" and DEMO_EXTRA["pagos"]:
        by_name = {r["persona"]: r for r in rows}
        for p in DEMO_EXTRA["pagos"]:
            row = by_name.get(p["persona"])
            if not row:
                continue
            if p["tipo"] == "cuota":
                row["pagado_cuota"] += p["importe"]
            elif p["tipo"] == "reintegro":
                row["reintegrado"] += p["importe"]
    return rows


def names() -> list[str]:
    return list(_BUILDERS)
