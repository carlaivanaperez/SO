# Tablero del Asado de fin de año 2026 — Tecnología y Producción

Aplicación web interna para organizar el asado de fin de año del departamento:
asistentes, responsabilidades y tareas, menú, compras (con calculadora), gastos,
división del dinero y cierre del evento. Se ejecuta en una PC Windows de la red
interna y se accede desde cualquier navegador, sin instalar nada en los puestos.

- **Backend:** Python 3.11+ · Flask · Waitress (servidor de producción para Windows)
- **Base de datos:** SQL Server existente (esquema `asado`) vía pyodbc + ODBC Driver 18
- **Frontend:** HTML/CSS/JS · Bootstrap 5.3 · Chart.js 4 · Bootstrap Icons — **todo local, funciona sin Internet**
- **Seguridad:** login obligatorio con perfiles, solo lectura por defecto, CSRF, auditoría, CSP estricta

---

## Inicio rápido (Windows)

```bat
:: 1. Copiar la carpeta a la PC servidor (p. ej. C:\Apps\asado_dashboard)
:: 2. Instalar (crea .venv, instala dependencias desde offline\wheels, prepara .env)
setup.bat
:: 3. Completar .env (DB_SERVER, DB_DATABASE, autenticación) — ver sección Configuración
:: 4. Validar todo
diagnostico.bat
:: 5. Iniciar
start.bat
```

La consola muestra las URLs de acceso (`http://<IP-de-la-PC>:8080`). La IP nunca
está escrita en el frontend: todas las llamadas usan rutas relativas.

**Probar el diseño sin SQL Server:** en `.env` poner `APP_DEMO_MODE=true` y
ejecutar `start.bat`. Aparece una franja amarilla *MODO DEMOSTRACIÓN* y el login
ofrece entrar con perfiles de prueba. Con `APP_DEMO_MODE=false` la aplicación
**nunca** muestra datos ficticios: si la base falla, informa el error.

## Configuración (`.env`)

| Variable | Descripción |
|---|---|
| `APP_NAME`, `APP_HOST`, `APP_PORT`, `APP_DEBUG` | Nombre, interfaz (`0.0.0.0` = red), puerto, depuración (dejar `false`) |
| `DB_SERVER`, `DB_PORT`, `DB_DATABASE`, `DB_DRIVER` | Servidor SQL (admite `SERVIDOR\INSTANCIA`), puerto, base, driver ODBC |
| `DB_AUTH_MODE` | `windows` (integrada: usa la cuenta que ejecuta la app) o `sql` (usa `DB_USER`/`DB_PASSWORD`) |
| `DB_ENCRYPT`, `DB_TRUST_SERVER_CERTIFICATE` | Cifrado TLS hacia SQL Server (recomendado `yes` / `no`) |
| `EVENT_ID` | Evento a mostrar (1 = Asado 2026) |
| `APP_SECRET_KEY` | Clave de sesión (setup.bat la genera si está vacía) |
| `APP_READ_ONLY` | `true` por defecto. Ver *Modo escritura* |
| `APP_DEMO_MODE` | Datos ficticios para probar el diseño (opcional) |
| `APP_REFRESH_SECONDS` / `APP_CACHE_SECONDS` | Actualización automática (60 s) y caché de consultas (20 s) |
| `AUTH_MODE`, `AUTH_PROXY_HEADER`, `AUTH_TRUSTED_PROXIES` | `local` (usuarios propios) o `proxy` (autenticación corporativa vía proxy inverso) |
| `SESSION_COOKIE_SECURE`, `SESSION_MINUTES` | Cookie solo HTTPS (activar con HTTPS) y duración de sesión |

## Usuarios y perfiles

Pertenecer a la red interna **no** da acceso: todas las páginas y APIs exigen sesión.

| Perfil | Puede |
|---|---|
| `consulta` | Ver resumen, asistentes, tareas, menú, compras y totales económicos agregados |
| `organizador` | + gastos y pagos **individuales**, división de dinero, cierre, exportar CSV, registrar (si está habilitado) |
| `admin` | + diagnóstico técnico en `/api/health` |

```bat
.venv\Scripts\python manage_users.py agregar jperez --rol organizador --nombre "Juan Pérez"
.venv\Scripts\python manage_users.py listar
.venv\Scripts\python manage_users.py clave jperez
.venv\Scripts\python manage_users.py rol jperez consulta
.venv\Scripts\python manage_users.py desactivar jperez
```

Las contraseñas se guardan con hash PBKDF2 en `instance\usuarios.json` (excluido del
repositorio). Cambios de perfil y bajas aplican de inmediato. Tras 5 intentos fallidos
el usuario queda bloqueado 10 minutos.

## Páginas

| # | Página | Fuente principal |
|---|---|---|
| 01 | Resumen general: 13 KPIs, confirmados por área, dona de estados, progreso, alertas, economía | `vw_ResumenEvento`, `vw_Confirmados`, `vw_Tareas`, `vw_CruceTareas`, `vw_Compras`, `vw_ConsumoPorMomento` |
| 02 | Asistentes: filtros, búsqueda, CSV, inconsistencias | `vw_Asistencia` (si está mapeada) o `vw_Confirmados` |
| 03 | Responsabilidades: Kanban, por tarea, por persona, sin cubrir, sin tareas, alertas | `vw_Responsabilidades`, `vw_Tareas`, `vw_CruceTareas` |
| 04 | Menú por momento con cantidades por persona | `vw_Compras`, `vw_ConsumoPorMomento` |
| 05 | Compras + calculadora de simulación (no escribe en la base) + lista imprimible | `vw_Compras`, `vw_ListaCompras` (precios, si está mapeada) |
| 06 | Gastos y división (adelantos ≠ pagos de cuota) | `vw_Gastos`, `vw_DivisionPlata` (a mapear) |
| 07 | Cierre: balance final, deudores, reintegros, exportación e impresión | ídem 06 |

## API REST

Todas devuelven `{"ok": true, "data": …, "meta": {"generado", "modo", "evento_id"}}` o
`{"ok": false, "error": {"codigo", "mensaje"}}`. `?fresh=1` evita la caché.

`GET /api/resumen · asistentes · confirmados · areas · responsabilidades · tareas · alertas ·
sin-tareas · menu · compras · calculadora · consumo · gastos · division · cierre · evento · meta · health`
— `POST /api/gastos · pagos` (deshabilitados por defecto) — `POST /api/auditoria/exportacion`.

## Qué depende del esquema SQL definitivo

Funciona **ya** con el contrato de datos provisto (9 consultas). Requiere relevar y
completar `database/mappings.py` (único archivo a tocar):

| Funcionalidad | Necesita |
|---|---|
| Asistentes completos (pendientes, no asisten, fecha de respuesta, comentarios) | Mapear `vw_Asistencia` |
| Gastos reales, gasto por categoría, costo real por persona | Mapear `vw_Gastos` |
| Cuota, pagos, adelantos, deudas, reintegros, cierre | Mapear `vw_DivisionPlata` |
| Precio unitario, costo por producto, cantidad comprada | Mapear `vw_ListaCompras` |
| Asistencia efectiva (post asado) | Columna `asistio` en `vw_Asistencia` |
| Observaciones manuales del cierre | No existe tabla: requiere definirla (con aprobación) |
| Registro de gastos y pagos | Validar tablas reales y completar `WRITE_OPERATIONS` |
| Kanban por avance real | Valores reales de `vw_Tareas.estado` en `ESTADOS_TAREA_KANBAN` |

Pasos: ejecutar `sql\relevamiento_esquema.sql` (solo lectura) o `diagnostico.bat` (sugiere
mapeos cuando un nombre coincide exactamente) → completar `mappings.py` → reiniciar.
Mientras falte, la interfaz muestra **"Dato no disponible"** e indica qué falta.

## Modo escritura

Deshabilitado por defecto (`APP_READ_ONLY=true`). Se habilita solo si se cumplen **todas**:
`APP_READ_ONLY=false`, `WRITE_OPERATIONS` completado en `mappings.py` con SQL validado
por el responsable de la base, perfil organizador/admin, token CSRF válido. Cada alta
queda en `logs\auditoria.log`. Se recomienda una identidad de escritura separada
(`DB_WRITE_USER`).

## Estructura

```
asado_dashboard/
├── app.py · config.py · wsgi.py         fábrica Flask · configuración · arranque Waitress
├── manage_users.py · diagnostico.py      usuarios · diagnóstico
├── setup.bat · start.bat · diagnostico.bat · setup_helper.py
├── empaquetar.py                         genera el ZIP portable
├── database/  connection.py · queries.py (contrato) · mappings.py (A COMPLETAR) · demo_data.py
├── security/  auth.py (perfiles, sesión, CSRF, bloqueo) · audit.py
├── services/  datasource.py (SQL/demo + caché) · eventos.py · compras.py · gastos.py · common.py
├── routes/    dashboard.py (páginas) · api.py (REST) · auth.py (login)
├── templates/ base + 7 páginas + login + error
├── static/    css · js (núcleo + una por página) · img · vendor (librerías y fuentes locales)
├── sql/       relevamiento_esquema.sql · validacion_conexion.sql · permisos_minimos_PLANTILLA.sql
├── offline/wheels/  dependencias para instalar sin Internet (Python 3.11–3.13, 64 bits)
├── docs/      DESPLIEGUE.md · SEGURIDAD.md
├── tests/     pytest (API, permisos, cálculos, errores de base, controles estáticos)
└── logs/      app.log · auditoria.log · servidor_errores.log · diagnostico_*.txt
```

## Pruebas

```bat
.venv\Scripts\python -m pip install --no-index --find-links offline\wheels pytest   (o con Internet: pip install -r requirements-dev.txt)
.venv\Scripts\python -m pytest -q
```

## Más documentación

- [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md): instalación sin Internet, firewall, inicio automático, HTTPS y proxy.
- [docs/SEGURIDAD.md](docs/SEGURIDAD.md): controles implementados y checklist para Seguridad Informática.
