"""Contrato de datos: consultas SQL provistas por el equipo.

Estas consultas usan columnas **conocidas y confirmadas**. Todas reciben el
``evento_id`` como parámetro (``?``) y se ejecutan con pyodbc parametrizado.

Las vistas cuyo esquema todavía no se relevó (vw_Asistencia, vw_Gastos,
vw_DivisionPlata, vw_ListaCompras, vw_Menu, vw_Items) NO se consultan desde
aquí: se configuran en ``database/mappings.py`` una vez ejecutado
``sql/relevamiento_esquema.sql``.
"""

RESUMEN_EVENTO = """
SELECT evento, fecha_evento, hora_inicio, hora_fin,
       lugar, direccion, confirmados, total_personas,
       no_asisten, pendientes
FROM asado.vw_ResumenEvento
WHERE evento_id = ?;
"""

CONFIRMADOS = """
SELECT apellido, nombre, area,
       acompanantes, preferencia_comida
FROM asado.vw_Confirmados
WHERE evento_id = ?
ORDER BY apellido, nombre;
"""

CONFIRMADOS_POR_AREA = """
SELECT area,
       COUNT(*) AS confirmados,
       SUM(personas) AS personas
FROM asado.vw_Confirmados
WHERE evento_id = ?
GROUP BY area
ORDER BY confirmados DESC;
"""

RESPONSABILIDADES = """
SELECT persona, area, tipo, que,
       cantidad, unidad, rol
FROM asado.vw_Responsabilidades
WHERE evento_id = ?
ORDER BY persona, tipo, que;
"""

TAREAS = """
SELECT tarea, cupo, asignados, faltan,
       responsables, estado
FROM asado.vw_Tareas
WHERE evento_id = ?
ORDER BY faltan DESC, tarea;
"""

ALERTAS = """
SELECT tarea_id, empleado_id, tarea,
       apellido, nombre, situacion
FROM asado.vw_CruceTareas
WHERE evento_id = ?
  AND situacion <> N'OK'
ORDER BY tarea;
"""

SIN_TAREAS = """
SELECT c.apellido, c.nombre, c.area
FROM asado.vw_Confirmados c
WHERE c.evento_id = ?
AND NOT EXISTS (
    SELECT 1
    FROM asado.vw_CruceTareas x
    WHERE x.evento_id = c.evento_id
      AND x.empleado_id = c.empleado_id
)
ORDER BY c.apellido, c.nombre;
"""

CONSUMO_POR_MOMENTO = """
SELECT momento, productos, kg, litros,
       g_x_persona, costo_estimado
FROM asado.vw_ConsumoPorMomento
WHERE evento_id = ?
  AND productos > 0
ORDER BY orden;
"""

COMPRAS = """
SELECT momento, categoria, producto,
       presentacion, cantidad, unidad,
       responsable, estado
FROM asado.vw_Compras
WHERE evento_id = ?
ORDER BY orden, categoria, producto;
"""

# nombre lógico -> SQL. Todas reciben un único parámetro: evento_id.
CONTRACT_QUERIES: dict[str, str] = {
    "resumen_evento": RESUMEN_EVENTO,
    "confirmados": CONFIRMADOS,
    "confirmados_por_area": CONFIRMADOS_POR_AREA,
    "responsabilidades": RESPONSABILIDADES,
    "tareas": TAREAS,
    "alertas": ALERTAS,
    "sin_tareas": SIN_TAREAS,
    "consumo": CONSUMO_POR_MOMENTO,
    "compras": COMPRAS,
}

# Vistas que el diagnóstico verifica (existencia + permiso SELECT).
KNOWN_VIEWS = [
    "vw_Asistencia",
    "vw_Compras",
    "vw_Confirmados",
    "vw_ConsumoPorMomento",
    "vw_CruceTareas",
    "vw_DivisionPlata",
    "vw_Gastos",
    "vw_Items",
    "vw_ListaCompras",
    "vw_Menu",
    "vw_Responsabilidades",
    "vw_ResumenEvento",
    "vw_Tareas",
]

KNOWN_TABLES = ["Asistencia", "CategoriaItem", "Empleado", "Evento", "Gasto", "Item"]

VIEW_COLUMNS_SQL = """
SELECT o.name AS objeto, c.name AS columna, t.name AS tipo,
       c.max_length, c.precision, c.scale, c.is_nullable, c.column_id
FROM sys.objects o
JOIN sys.schemas s ON s.schema_id = o.schema_id
JOIN sys.columns c ON c.object_id = o.object_id
JOIN sys.types t ON t.user_type_id = c.user_type_id
WHERE s.name = N'asado' AND o.name = ?
ORDER BY c.column_id;
"""

OBJECT_EXISTS_SQL = """
SELECT o.name, o.type_desc,
       HAS_PERMS_BY_NAME(QUOTENAME(s.name) + N'.' + QUOTENAME(o.name), N'OBJECT', N'SELECT') AS puede_leer
FROM sys.objects o
JOIN sys.schemas s ON s.schema_id = o.schema_id
WHERE s.name = N'asado' AND o.name = ?;
"""

# Columnas que el contrato de datos usa en cada vista (las verifica el diagnóstico).
CONTRACT_COLUMNS: dict[str, list[str]] = {
    "vw_ResumenEvento": ["evento_id", "evento", "fecha_evento", "hora_inicio", "hora_fin", "lugar", "direccion",
                         "confirmados", "total_personas", "no_asisten", "pendientes"],
    "vw_Confirmados": ["evento_id", "empleado_id", "apellido", "nombre", "area", "acompanantes", "preferencia_comida", "personas"],
    "vw_Responsabilidades": ["evento_id", "persona", "area", "tipo", "que", "cantidad", "unidad", "rol"],
    "vw_Tareas": ["evento_id", "tarea", "cupo", "asignados", "faltan", "responsables", "estado"],
    "vw_CruceTareas": ["evento_id", "tarea_id", "empleado_id", "tarea", "apellido", "nombre", "situacion"],
    "vw_ConsumoPorMomento": ["evento_id", "momento", "productos", "kg", "litros", "g_x_persona", "costo_estimado", "orden"],
    "vw_Compras": ["evento_id", "momento", "categoria", "producto", "presentacion", "cantidad", "unidad", "responsable", "estado", "orden"],
}
