/* =====================================================================
   Validación de conexión y permisos (SOLO LECTURA)
   Ejecutar CON LA MISMA IDENTIDAD que usará la aplicación.
   ===================================================================== */
SET NOCOUNT ON;

/* Identidad, base y privilegios: es_sysadmin y es_db_owner deben ser 0 */
SELECT  SUSER_SNAME()                       AS identidad,
        DB_NAME()                           AS base,
        SERVERPROPERTY('ProductVersion')    AS version_sql,
        IS_SRVROLEMEMBER('sysadmin')        AS es_sysadmin,
        IS_MEMBER('db_owner')               AS es_db_owner,
        IS_MEMBER('db_datareader')          AS es_db_datareader;

/* Permisos efectivos sobre el esquema asado (para solo lectura: SELECT=1, resto=0) */
SELECT  HAS_PERMS_BY_NAME(N'asado', N'SCHEMA', N'SELECT') AS puede_select,
        HAS_PERMS_BY_NAME(N'asado', N'SCHEMA', N'INSERT') AS puede_insert,
        HAS_PERMS_BY_NAME(N'asado', N'SCHEMA', N'UPDATE') AS puede_update,
        HAS_PERMS_BY_NAME(N'asado', N'SCHEMA', N'DELETE') AS puede_delete,
        HAS_PERMS_BY_NAME(N'asado', N'SCHEMA', N'ALTER')  AS puede_alter;

/* Existencia y permiso de lectura de cada vista usada por el tablero */
SELECT  v.nombre,
        CASE WHEN OBJECT_ID(N'asado.' + v.nombre, N'V') IS NULL THEN N'NO EXISTE / NO VISIBLE' ELSE N'OK' END AS existe,
        HAS_PERMS_BY_NAME(N'asado.' + v.nombre, N'OBJECT', N'SELECT') AS puede_leer
FROM (VALUES (N'vw_Asistencia'), (N'vw_Compras'), (N'vw_Confirmados'), (N'vw_ConsumoPorMomento'),
             (N'vw_CruceTareas'), (N'vw_DivisionPlata'), (N'vw_Gastos'), (N'vw_Items'),
             (N'vw_ListaCompras'), (N'vw_Menu'), (N'vw_Responsabilidades'), (N'vw_ResumenEvento'),
             (N'vw_Tareas')) AS v(nombre)
ORDER BY v.nombre;

/* Cifrado de la conexión actual (requiere VIEW SERVER STATE; si falla, ignorar) */
SELECT encrypt_option AS conexion_cifrada, auth_scheme AS esquema_autenticacion
FROM sys.dm_exec_connections WHERE session_id = @@SPID;

/* Prueba del contrato: resumen del evento 1 */
DECLARE @evento_id int = 1;
SELECT evento, fecha_evento, hora_inicio, hora_fin, lugar, direccion,
       confirmados, total_personas, no_asisten, pendientes
FROM asado.vw_ResumenEvento
WHERE evento_id = @evento_id;
