"""Convierte la planilla exportada de la base del asado (tablas del esquema
`asado`: Empleado, Asistencia, Evento, Tarea, TareaResponsable, Item,
CategoriaItem, Momento, Gasto, Pago) al formato de seed-data.json.

Uso (desde la carpeta asado-2026):
    python3 -I tools/xlsx_to_seed.py base_asado.xlsx packages/db/prisma/seed-data.json
    pnpm db:seed

Requiere openpyxl (pip install openpyxl). El JSON resultante tiene datos
personales: está en .gitignore y no se commitea.
"""
from __future__ import annotations

import json
import re
import sys
from datetime import date, datetime, time

import openpyxl

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MOMENTS = {
    "picada": "APPETIZER",
    "entrada de parrilla": "STARTER",
    "entrada": "STARTER",
    "plato principal": "MAIN",
    "acompañamientos": "SIDES",
    "bebidas": "DRINKS",
    "postre y sobremesa": "DESSERT",
    "postre": "DESSERT",
    "insumos y logística": "OTHER",
}
ATTENDANCE = {"confirmado": "CONFIRMED", "pendiente": "PENDING", "no asiste": "DECLINED"}
TASK = {"pendiente": "TODO", "en curso": "IN_PROGRESS", "hecha": "DONE"}
ITEM = {"pendiente": "PENDING", "en curso": "IN_PROGRESS", "comprado": "BOUGHT"}


def rows(wb, name):
    """Filas de una hoja como dicts (ignora filas vacías)."""
    if name not in wb.sheetnames:
        return []
    it = wb[name].iter_rows(values_only=True)
    header = [str(h).strip() for h in next(it)]
    return [dict(zip(header, r)) for r in it if any(v is not None for v in r)]


def ymd(v):
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y-%m-%d")
    return str(v)[:10] if v else None


def hhmm(v):
    if isinstance(v, (time, datetime)):
        return v.strftime("%H:%M")
    return str(v)[:5] if v else None


def clean(v):
    if v is None:
        return None
    s = str(v).strip()
    return s or None


def num(v):
    return float(v) if v not in (None, "") else 0.0


def key(emp_id):
    return f"e{int(emp_id)}"


def main(src: str, dst: str) -> None:
    wb = openpyxl.load_workbook(src, data_only=True, read_only=True)
    out: dict = {}

    # Evento (el primero de la tabla)
    ev = (rows(wb, "asado Evento") or [None])[0]
    resumen = (rows(wb, "asado vw_ResumenEvento") or [{}])[0]
    if ev:
        notes = [clean(ev.get("observaciones"))]
        if hhmm(ev.get("hora_fin")):
            notes.append(f"Hasta las {hhmm(ev.get('hora_fin'))} h.")
        venue = clean(ev.get("lugar")) or ""
        out["event"] = {
            "name": clean(ev.get("nombre")),
            "date": ymd(ev.get("fecha_evento")),
            "arrivalTime": hhmm(ev.get("hora_inicio")),
            "venue": venue[:1].upper() + venue[1:] if venue else None,
            "address": clean(ev.get("direccion")),
            "publicNotes": " ".join(n for n in notes if n) or None,
        }
        if resumen.get("total_personas"):
            out["event"]["calcBasePeople"] = int(resumen["total_personas"])
        out["event"] = {k: v for k, v in out["event"].items() if v is not None}
    treasurer = ev.get("tesorero_id") if ev else None

    # Personas y áreas
    emps = rows(wb, "asado Empleado")
    diet = {}
    areas: list[str] = []
    out["people"] = []
    for e in emps:
        area = clean(e.get("area"))
        if area and area not in areas:
            areas.append(area)
        email = clean(e.get("email"))
        person = {
            "key": key(e["empleado_id"]),
            "firstName": clean(e.get("nombre")),
            "lastName": clean(e.get("apellido")),
            "area": area,
            "email": email.lower() if email and EMAIL_RE.match(email) else None,
            "phone": clean(e.get("telefono")),
            "active": bool(e.get("activo", True)),
        }
        out["people"].append({k: v for k, v in person.items() if v is not None})
        diet[e["empleado_id"]] = clean(e.get("preferencia_comida"))
    out["areas"] = areas
    known = {e["empleado_id"] for e in emps}

    # Asistencia
    out["attendance"] = []
    for a in rows(wb, "asado Asistencia"):
        if a["empleado_id"] not in known:
            continue
        row = {
            "person": key(a["empleado_id"]),
            "status": ATTENDANCE.get(str(a.get("estado", "")).strip().lower(), "PENDING"),
            "companions": int(a.get("acompanantes") or 0),
            "diet": diet.get(a["empleado_id"]),
            "respondedAt": ymd(a.get("fecha_respuesta")),
            "comment": clean(a.get("comentario")),
        }
        out["attendance"].append({k: v for k, v in row.items() if v is not None})

    # Tareas activas con responsables
    resp: dict = {}
    for r in rows(wb, "asado TareaResponsable"):
        if r.get("empleado_id") in known:
            resp.setdefault(r["tarea_id"], []).append(key(r["empleado_id"]))
    out["tasks"] = []
    for t in rows(wb, "asado Tarea"):
        if t.get("activo") is False:
            continue
        out["tasks"].append(
            {
                "title": clean(t.get("descripcion")),
                "slots": int(t.get("cupo") or 1),
                "status": TASK.get(str(t.get("estado", "")).strip().lower(), "TODO"),
                "people": resp.get(t["tarea_id"], []),
            }
        )

    # Ítems (categoría → momento)
    moments = {m["momento_id"]: MOMENTS.get(str(m["nombre"]).strip().lower(), "OTHER") for m in rows(wb, "asado Momento")}
    cats = {c["categoria_id"]: (clean(c["nombre"]), moments.get(c.get("momento_id"), "OTHER")) for c in rows(wb, "asado CategoriaItem")}
    # modo_calculo del producto: "fijo" no escala con la cantidad de personas.
    mode = {pr["producto_id"]: str(pr.get("modo_calculo") or "") for pr in rows(wb, "asado Producto")}
    presentation = {c["item_id"]: clean(c.get("presentacion")) for c in rows(wb, "asado vw_Compras")}
    items_by_id = {}
    out["items"] = []
    for it in rows(wb, "asado Item"):
        cat, moment = cats.get(it.get("categoria_id"), ("Otros", "OTHER"))
        qty = num(it.get("cantidad"))
        cost = num(it.get("costo_estimado"))
        row = {
            "moment": moment,
            "category": cat,
            "name": clean(it.get("descripcion")),
            "quantity": qty,
            "unit": clean(it.get("unidad")) or "un",
            "presentation": presentation.get(it.get("item_id"))
            if presentation.get(it.get("item_id")) not in (None, clean(it.get("unidad")))
            else None,
            "unitPrice": round(cost / qty, 2) if cost > 0 and qty > 0 else None,
            "status": ITEM.get(str(it.get("estado", "")).strip().lower(), "PENDING"),
            "responsible": key(it["responsable_id"]) if it.get("responsable_id") in known else None,
            "inCalculator": moment != "OTHER" and mode.get(it.get("producto_id")) != "fijo",
        }
        out["items"].append({k: v for k, v in row.items() if v is not None})
        items_by_id[it.get("item_id")] = cat

    # Gastos
    out["expenses"] = []
    for g in rows(wb, "asado Gasto"):
        if not g.get("monto"):
            continue
        row = {
            "date": ymd(g.get("fecha")),
            "category": items_by_id.get(g.get("item_id")) or "Otros",
            "description": clean(g.get("descripcion")) or "Gasto",
            "amount": num(g.get("monto")),
            "paidBy": key(g["pagado_por_id"]) if g.get("pagado_por_id") in known else None,
        }
        out["expenses"].append({k: v for k, v in row.items() if v is not None})

    # Pagos: hacia la organización (tesorería) = cuota; desde ella = reintegro.
    out["payments"] = []
    for pg in rows(wb, "asado Pago"):
        if not pg.get("monto"):
            continue
        origin, dest = pg.get("origen_id"), pg.get("destino_id")
        if treasurer and origin == treasurer and dest in known:
            person, kind = dest, "REIMBURSEMENT"
        elif origin in known:
            person, kind = origin, "QUOTA"
        else:
            continue
        row = {
            "person": key(person),
            "type": kind,
            "amount": num(pg.get("monto")),
            "date": ymd(pg.get("fecha")),
            "method": clean(pg.get("medio_pago")),
        }
        out["payments"].append({k: v for k, v in row.items() if v is not None})

    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    conf = [a for a in out["attendance"] if a["status"] == "CONFIRMED"]
    print(
        f"{dst}: {len(out['people'])} personas, {len(out['areas'])} áreas, "
        f"{len(out['attendance'])} en la lista ({len(conf)} confirmados, "
        f"{sum(1 + a.get('companions', 0) for a in conf)} con acompañantes), "
        f"{len(out['tasks'])} tareas, {len(out['items'])} ítems, "
        f"{len(out['expenses'])} gastos, {len(out['payments'])} pagos."
    )


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Uso: python3 -I tools/xlsx_to_seed.py <planilla.xlsx> <seed-data.json>")
    main(sys.argv[1], sys.argv[2])
