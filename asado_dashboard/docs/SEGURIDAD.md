# Seguridad — controles implementados y checklist

## Controles en la aplicación

| Requisito | Implementación |
|---|---|
| No asumir que la red interna equivale a estar autenticado | Todas las páginas y APIs exigen sesión (`login_required`). Solo `/login` y un `/api/health` mínimo son públicos |
| Perfiles consulta / organizador / administrador | `security/auth.py` (`PERMISOS`). El perfil se relee en cada request: bajas y cambios aplican de inmediato |
| Gastos y pagos individuales restringidos | `/api/division`, `/api/cierre` y el detalle de `/api/gastos` exigen `ver_finanzas` (organizador/admin). Consulta ve solo totales |
| Separación de lectura y modificación | Modo solo lectura por defecto; escritura exige `APP_READ_ONLY=false` + SQL validado en `WRITE_OPERATIONS` + permiso `escribir` + CSRF. Identidad de escritura opcional separada (`DB_WRITE_USER`) |
| No inventar tablas ni columnas | Vistas sin esquema confirmado se configuran en `mappings.py`; si faltan, se informa "Dato no disponible" |
| Consultas parametrizadas | Siempre `?` de pyodbc. Identificadores de mappings validados con regex y entre corchetes |
| CSRF | Token por sesión en formularios y encabezado `X-CSRF-Token`; además se valida `Origin` |
| Contraseñas | PBKDF2-SHA256 (600.000 iteraciones), política mínima, bloqueo tras 5 intentos fallidos / 10 min, comparación en tiempo constante |
| Sesiones | Cookie `HttpOnly`, `SameSite=Lax`, `Secure` configurable, expiración configurable (8 h por defecto) |
| Cabeceras | CSP estricta (`default-src 'self'`, sin scripts ni estilos en línea), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Cache-Control: no-store` en API, sin cabecera `Server` |
| CORS | No habilitado (sin `Access-Control-Allow-*`) |
| Errores | El usuario ve mensajes amigables; detalles técnicos solo en `logs\app.log`, sin contraseñas (se enmascaran `PWD/UID`) |
| Sin datos ficticios en producción | Si SQL Server falla, la API responde 503 y la UI lo informa; el modo demo solo existe con `APP_DEMO_MODE=true` y se señaliza |
| Auditoría | `logs\auditoria.log`: logins (ok/fallidos/bloqueados), logout, exportaciones (dataset y filas), altas de gastos/pagos, rechazos CSRF |
| Datos personales en logs | El log técnico no registra nombres ni filas; la auditoría registra usuario, IP y lo mínimo para reconstruir la operación |
| Exportaciones según permisos | Botones y endpoint de auditoría requieren `exportar` (organizador/admin). El CSV neutraliza fórmulas (`=`, `+`, `-`, `@`) |
| Redirecciones | `next` solo acepta rutas locales |
| Sin dependencias de Internet | Librerías, íconos y fuentes en `static\vendor` |
| Secretos | Solo en `.env` (excluido de git). `APP_SECRET_KEY` obligatoria fuera del modo demo |

## Checklist para la puesta en producción

- [ ] Identidad de servicio **sin** sysadmin/db_owner, solo `SELECT` sobre `asado` (diagnostico.bat lo verifica)
- [ ] `DB_ENCRYPT=yes` y `DB_TRUST_SERVER_CERTIFICATE=no` (certificado válido en SQL Server)
- [ ] `APP_DEMO_MODE=false`, `APP_DEBUG=false`, `APP_READ_ONLY=true` (salvo escritura aprobada)
- [ ] Regla de Firewall de Windows limitada a subredes autorizadas, perfil Domain
- [ ] Sin publicación a Internet; HTTPS mediante proxy aprobado si corresponde (`SESSION_COOKIE_SECURE=true`)
- [ ] Usuarios creados con el perfil mínimo necesario; quitar los que no correspondan
- [ ] Permisos NTFS: solo la cuenta de servicio y administradores sobre `.env`, `instance\`, `logs\`
- [ ] Antivirus y controles corporativos **activos** (la aplicación no requiere excepciones)
- [ ] `diagnostico.bat` sin errores; revisar `logs\auditoria.log` periódicamente
