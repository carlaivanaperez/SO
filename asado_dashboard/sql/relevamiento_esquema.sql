/* =====================================================================
   Relevamiento del esquema "asado" (SOLO LECTURA)
   ---------------------------------------------------------------------
   Ejecutar en SQL Server Management Studio sobre la base del asado.
   No modifica nada: consulta catálogos del sistema (sys.objects, sys.columns).
   Con el resultado se completa database/mappings.py.
   ===================================================================== */
SET NOCOUNT ON;

/* 1) Objetos del esquema asado (tablas, vistas, procedimientos, funciones) */
SELECT  o.type_desc              AS tipo,
        s.name + N'.' + o.name   AS objeto,
        o.create_date            AS creado,
        o.modify_date            AS modificado
FROM sys.objects o
JOIN sys.schemas s ON s.schema_id = o.schema_id
WHERE s.name = N'asado'
  AND o.type IN ('U', 'V', 'P', 'FN', 'IF', 'TF')
ORDER BY o.type_desc, o.name;

/* 2) Columnas de TODAS las vistas y tablas del esquema */
SELECT  o.type_desc                       AS tipo,
        o.name                            AS objeto,
        c.column_id                       AS orden,
        c.name                            AS columna,
        t.name                            AS tipo_dato,
        CASE WHEN t.name IN (N'nvarchar', N'nchar') AND c.max_length > 0 THEN c.max_length / 2
             ELSE c.max_length END        AS longitud,
        c.precision                       AS precision_num,
        c.scale                           AS escala,
        c.is_nullable                     AS admite_nulos,
        c.is_identity                     AS es_identidad
FROM sys.objects o
JOIN sys.schemas s ON s.schema_id = o.schema_id
JOIN sys.columns c ON c.object_id = o.object_id
JOIN sys.types   t ON t.user_type_id = c.user_type_id
WHERE s.name = N'asado'
  AND o.type IN ('U', 'V')
ORDER BY o.type_desc DESC, o.name, c.column_id;

/* 3) Foco: vistas cuyo esquema falta conocer para completar mappings.py */
SELECT  o.name AS vista, c.column_id AS orden, c.name AS columna, t.name AS tipo_dato, c.is_nullable AS admite_nulos
FROM sys.objects o
JOIN sys.schemas s ON s.schema_id = o.schema_id
JOIN sys.columns c ON c.object_id = o.object_id
JOIN sys.types   t ON t.user_type_id = c.user_type_id
WHERE s.name = N'asado'
  AND o.name IN (N'vw_Asistencia', N'vw_Gastos', N'vw_DivisionPlata', N'vw_ListaCompras', N'vw_Menu', N'vw_Items')
ORDER BY o.name, c.column_id;

/* 4) Claves primarias y foráneas de las tablas (para validar una futura escritura) */
SELECT  tp.name AS tabla, kc.name AS restriccion, kc.type_desc AS tipo, col.name AS columna
FROM sys.key_constraints kc
JOIN sys.tables tp            ON tp.object_id = kc.parent_object_id
JOIN sys.schemas s            ON s.schema_id = tp.schema_id
JOIN sys.index_columns ic     ON ic.object_id = tp.object_id AND ic.index_id = kc.unique_index_id
JOIN sys.columns col          ON col.object_id = tp.object_id AND col.column_id = ic.column_id
WHERE s.name = N'asado'
ORDER BY tp.name, kc.name, ic.key_ordinal;

SELECT  fk.name AS clave_foranea,
        OBJECT_NAME(fk.parent_object_id)      AS tabla,
        pc.name                               AS columna,
        OBJECT_NAME(fk.referenced_object_id)  AS tabla_referenciada,
        rc.name                               AS columna_referenciada
FROM sys.foreign_keys fk
JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
JOIN sys.columns pc ON pc.object_id = fkc.parent_object_id AND pc.column_id = fkc.parent_column_id
JOIN sys.columns rc ON rc.object_id = fkc.referenced_object_id AND rc.column_id = fkc.referenced_column_id
WHERE SCHEMA_NAME(OBJECTPROPERTY(fk.parent_object_id, 'SchemaId')) = N'asado'
ORDER BY tabla, clave_foranea;

/* 5) Definición de las vistas (para entender cálculos como cuota o saldo).
      Requiere permiso VIEW DEFINITION; si no lo hay, la columna queda en NULL. */
SELECT  o.name AS vista, OBJECT_DEFINITION(o.object_id) AS definicion
FROM sys.objects o
JOIN sys.schemas s ON s.schema_id = o.schema_id
WHERE s.name = N'asado' AND o.type = 'V'
ORDER BY o.name;

/* 6) Valores distintos de columnas de estado conocidas (para ESTADOS_* en mappings.py) */
SELECT DISTINCT N'vw_Tareas.estado'      AS origen, CAST(estado AS nvarchar(200))    AS valor FROM asado.vw_Tareas
UNION ALL
SELECT DISTINCT N'vw_Compras.estado',               CAST(estado AS nvarchar(200))             FROM asado.vw_Compras
UNION ALL
SELECT DISTINCT N'vw_CruceTareas.situacion',        CAST(situacion AS nvarchar(200))          FROM asado.vw_CruceTareas
ORDER BY origen, valor;
