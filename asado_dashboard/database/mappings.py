"""Mapeos configurables de vistas cuyo esquema todavía no se conoce.

>>> ESTE ES EL ÚNICO ARCHIVO QUE HAY QUE EDITAR AL CONOCER EL ESQUEMA DEFINITIVO <<<

Cómo completarlo:
  1. Ejecutar ``sql/relevamiento_esquema.sql`` (o ``diagnostico.bat``, que además
     sugiere mapeos cuando un nombre de columna coincide exactamente).
  2. Para cada vista, poner en ``columns`` el nombre REAL de la columna que
     corresponde a cada campo lógico. Dejar ``None`` lo que no exista.
  3. Indicar en ``event_column`` la columna que filtra por evento (por ejemplo
     ``"evento_id"``). Si la vista no tiene esa columna, dejar ``None``: la
     vista no se consultará (para no mezclar eventos) salvo que se marque
     ``"allow_without_event_filter": True`` conscientemente.
  4. Reiniciar la aplicación.

Mientras un mapeo esté incompleto, la interfaz muestra "Dato no disponible" e
indica qué falta. Nunca se inventan columnas ni se completan con datos ficticios
en modo productivo.

Los nombres se validan como identificadores SQL simples y se envuelven entre
corchetes; los valores siempre viajan como parámetros.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any

# ---------------------------------------------------------------------------
# Vistas de lectura (esquema pendiente de relevamiento)
# ---------------------------------------------------------------------------

VIEW_MAPPINGS: dict[str, dict[str, Any]] = {
    # Listado completo de invitados (confirmados + pendientes + no asisten).
    # Mientras no esté mapeada, la página de Asistentes usa vw_Confirmados
    # (solo confirmados) y lo avisa.
    "asistencia": {
        "view": "asado.vw_Asistencia",
        "event_column": None,
        "allow_without_event_filter": False,
        "required": ["apellido", "nombre", "estado"],
        "columns": {
            "empleado_id": None,
            "apellido": None,
            "nombre": None,
            "area": None,
            "estado": None,  # texto del estado de asistencia
            "acompanantes": None,
            "personas": None,
            "preferencia_comida": None,
            "fecha_respuesta": None,
            "comentarios": None,
            "asistio": None,  # asistencia efectiva (post evento), si existe
        },
        "order_by": ["apellido", "nombre"],
    },
    # Gastos reales registrados.
    "gastos": {
        "view": "asado.vw_Gastos",
        "event_column": None,
        "allow_without_event_filter": False,
        "required": ["importe"],
        "columns": {
            "gasto_id": None,
            "fecha": None,
            "categoria": None,
            "concepto": None,
            "proveedor": None,
            "importe": None,
            "pagado_por": None,  # persona que adelantó el dinero (si aplica)
            "medio_pago": None,
            "comprobante": None,
            "observaciones": None,
        },
        "order_by": ["fecha"],
    },
    # División del dinero por participante.
    "division": {
        "view": "asado.vw_DivisionPlata",
        "event_column": None,
        "allow_without_event_filter": False,
        "required": ["persona"],
        "columns": {
            "empleado_id": None,
            "persona": None,  # "Apellido, Nombre" o equivalente
            "area": None,
            "aporta": None,  # 1/0: si debe aportar cuota
            "cuota": None,  # si la vista la calcula; si no, se calcula
            "pagado_cuota": None,  # pagos destinados a cubrir la cuota
            "adelanto_compras": None,  # dinero puesto para compras (gastos)
            "reintegrado": None,  # dinero ya devuelto a quien adelantó
        },
        "order_by": ["persona"],
    },
    # Lista de compras con precios y cantidades efectivamente compradas.
    # Se cruza con vw_Compras por nombre de producto.
    "lista_compras": {
        "view": "asado.vw_ListaCompras",
        "event_column": None,
        "allow_without_event_filter": False,
        "required": ["producto"],
        "columns": {
            "producto": None,
            "precio_unitario": None,
            "costo_estimado": None,
            "cantidad_comprada": None,
        },
        "order_by": ["producto"],
    },
    # Menú descriptivo (opcional). La página de Menú funciona con vw_Compras.
    "menu": {
        "view": "asado.vw_Menu",
        "event_column": None,
        "allow_without_event_filter": False,
        "required": ["momento", "plato"],
        "columns": {
            "momento": None,
            "plato": None,
            "descripcion": None,
            "responsable": None,
        },
        "order_by": [],
    },
}

# Presupuesto inicial: si existe una fuente definitiva, mapearla aquí.
# Mientras tanto se usa la suma de costo_estimado de vw_ConsumoPorMomento.
PRESUPUESTO_FUENTE = "consumo.costo_estimado"

# ---------------------------------------------------------------------------
# Normalización de valores de texto (estados)
# ---------------------------------------------------------------------------
# Se compara sin mayúsculas ni tildes. Ajustar a los valores reales de la base.

ESTADOS_ASISTENCIA: dict[str, list[str]] = {
    "confirmado": ["confirmado", "confirmada", "confirmo", "si", "asiste", "asistira"],
    "no_asiste": ["no asiste", "no", "no asistira", "rechazado", "declina"],
    "pendiente": ["pendiente", "sin respuesta", "", "a confirmar"],
}

# Estados de vw_Tareas -> columnas del Kanban. Si el valor no coincide con
# ninguno, la tarea se ubica según cobertura de cupos (asignados/faltan) y la
# interfaz lo aclara.
ESTADOS_TAREA_KANBAN: dict[str, list[str]] = {
    "pendiente": ["pendiente", "sin cubrir", "sin asignar"],
    "en_curso": ["en curso", "parcial", "en proceso"],
    "completada": ["completada", "completa", "cubierta", "ok", "hecho", "lista"],
}

# Estados de vw_Compras.
ESTADOS_COMPRA: dict[str, list[str]] = {
    "comprado": ["comprado", "comprada", "ok", "listo", "entregado"],
    "pendiente": ["pendiente", "a comprar", "sin comprar", ""],
    "en_curso": ["en curso", "encargado", "reservado", "parcial"],
}

# ---------------------------------------------------------------------------
# Escritura (deshabilitada hasta validar la estructura de tablas)
# ---------------------------------------------------------------------------
# Completar SOLO después de validar las tablas reales con el responsable de la
# base y obtener aprobación. Ejemplo ilustrativo (NO ejecutar sin validar):
#   "sql": "INSERT INTO asado.Gasto (<col_evento>, <col_fecha>, ...) VALUES (?, ?, ...)"
# "params" define el orden de los valores enviados a los marcadores "?".

WRITE_OPERATIONS: dict[str, dict[str, Any]] = {
    "gasto": {
        "sql": None,
        "params": ["evento_id", "fecha", "categoria", "concepto", "importe", "pagado_por"],
    },
    "pago": {
        "sql": None,
        "params": ["evento_id", "persona", "fecha", "importe", "tipo", "observaciones"],
    },
}

GASTO_CATEGORIAS = [
    "Carne",
    "Verdulería",
    "Panadería",
    "Bebidas",
    "Postre",
    "Carbón y leña",
    "Descartables",
    "Alquiler / lugar",
    "Otros",
]

# Tipos de pago: diferenciar cuota individual de adelantos para compras evita
# contar dos veces el mismo dinero en la conciliación.
# Los adelantos para compras NO se registran como pagos: surgen de los gastos
# (campo "pagado_por"). Registrarlos también como pago duplicaría el dinero.
PAGO_TIPOS = {
    "cuota": "Pago de cuota individual",
    "reintegro": "Reintegro entregado a quien adelantó dinero",
}

# ---------------------------------------------------------------------------
# Utilidades
# ---------------------------------------------------------------------------

_IDENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,127}$")


class MappingError(Exception):
    pass


def normalize(text: Any) -> str:
    if text is None:
        return ""
    s = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", s).strip().lower()


def classify(value: Any, table: dict[str, list[str]]) -> str | None:
    key = normalize(value)
    for target, options in table.items():
        if key in options:
            return target
    return None


def quote_ident(name: str) -> str:
    if not _IDENT.match(name):
        raise MappingError(f"Identificador inválido en mappings.py: {name!r}")
    return f"[{name}]"


def quote_object(name: str) -> str:
    parts = name.split(".")
    if len(parts) != 2:
        raise MappingError(f"Objeto inválido (se espera esquema.vista): {name!r}")
    return ".".join(quote_ident(p) for p in parts)


def mapping_status(key: str) -> dict[str, Any]:
    """Indica si el mapeo está listo y, si no, qué falta."""
    m = VIEW_MAPPINGS[key]
    missing_required = [c for c in m["required"] if not m["columns"].get(c)]
    missing_event = not m["event_column"] and not m.get("allow_without_event_filter")
    ready = not missing_required and not missing_event
    falta = []
    if missing_required:
        falta.append("columnas obligatorias: " + ", ".join(missing_required))
    if missing_event:
        falta.append("columna de filtro por evento (event_column)")
    return {
        "listo": ready,
        "vista": m["view"],
        "falta": "; ".join(falta) if falta else None,
        "mapeadas": [k for k, v in m["columns"].items() if v],
    }


def build_select(key: str) -> tuple[str, bool]:
    """Construye el SELECT de una vista mapeada.

    Devuelve (sql, usa_parametro_evento). Lanza MappingError si no está listo.
    """
    m = VIEW_MAPPINGS[key]
    status = mapping_status(key)
    if not status["listo"]:
        raise MappingError(status["falta"])
    cols = [(logical, real) for logical, real in m["columns"].items() if real]
    select = ", ".join(f"{quote_ident(real)} AS {quote_ident(logical)}" for logical, real in cols)
    sql = f"SELECT {select} FROM {quote_object(m['view'])}"
    uses_param = False
    if m["event_column"]:
        sql += f" WHERE {quote_ident(m['event_column'])} = ?"
        uses_param = True
    order = [m["columns"][o] for o in m.get("order_by", []) if m["columns"].get(o)]
    if order:
        sql += " ORDER BY " + ", ".join(quote_ident(o) for o in order)
    return sql + ";", uses_param


def write_ready(op: str) -> bool:
    return bool(WRITE_OPERATIONS.get(op, {}).get("sql"))
