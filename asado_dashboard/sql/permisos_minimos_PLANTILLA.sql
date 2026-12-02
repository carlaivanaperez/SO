/* =====================================================================
   PLANTILLA — Permisos mínimos para la identidad de servicio
   ---------------------------------------------------------------------
   ¡NO EJECUTAR SIN APROBACIÓN DEL DBA / SEGURIDAD INFORMÁTICA!
   Este archivo es una propuesta para que el área responsable la revise y
   adapte. La aplicación NUNCA lo ejecuta.

   Reemplazar:
     <DOMINIO\cuenta_servicio>  cuenta Windows (gMSA recomendada) que ejecuta la app
     <BASE>                     base de datos del asado
   ===================================================================== */

-- USE [<BASE>];
-- GO

/* Rol de lectura: solo SELECT sobre el esquema asado (vistas incluidas) */
-- CREATE ROLE [rol_asado_lectura];
-- GRANT SELECT ON SCHEMA::[asado] TO [rol_asado_lectura];
-- (Opcional, para el diagnóstico de columnas/definiciones)
-- GRANT VIEW DEFINITION ON SCHEMA::[asado] TO [rol_asado_lectura];

/* Usuario de la identidad de servicio */
-- CREATE USER [<DOMINIO\cuenta_servicio>] FOR LOGIN [<DOMINIO\cuenta_servicio>];
-- ALTER ROLE [rol_asado_lectura] ADD MEMBER [<DOMINIO\cuenta_servicio>];

/* SOLO si se aprueba el modo escritura, y con una identidad SEPARADA:
   permisos acotados a las tablas validadas (nunca db_owner ni sysadmin). */
-- CREATE ROLE [rol_asado_escritura];
-- GRANT INSERT ON OBJECT::[asado].[Gasto] TO [rol_asado_escritura];
-- (Tabla de pagos: definir luego de validar la estructura real)
