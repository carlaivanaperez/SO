# Despliegue en la PC servidor (Windows)

> Ningún paso de esta guía debe ejecutarse sin la aprobación correspondiente
> (Infraestructura, Seguridad Informática y el responsable de la base). La
> aplicación **no** modifica firewall, servicios ni base de datos por sí sola.

## 1. Requisitos

| Componente | Detalle |
|---|---|
| Windows 10/11 o Server 2016+ | 64 bits |
| Python 3.11, 3.12 o 3.13 (64 bits) | Instalador oficial; marcar "Add python.exe to PATH" o usar el lanzador `py` |
| Microsoft ODBC Driver 18 for SQL Server | Instalador MSI de Microsoft (lo provee Infraestructura) |
| Acceso de red a SQL Server | Puerto 1433 (o el de la instancia) desde la PC servidor |
| Identidad de servicio | Cuenta con **solo SELECT** sobre el esquema `asado` (ver `sql\permisos_minimos_PLANTILLA.sql`) |

## 2. Instalación sin Internet

La carpeta ya trae todo lo necesario:

- `offline\wheels\` — paquetes Python para 3.11/3.12/3.13 (Flask, Waitress, pyodbc, tzdata, etc.).
  `setup.bat` los detecta y usa `pip install --no-index --find-links offline\wheels`.
- `static\vendor\` — Bootstrap, Chart.js, Bootstrap Icons y fuentes (Inter, Fraunces). El navegador no pide nada a Internet.

Solo faltan, como instaladores aparte aprobados por Infraestructura: **Python** y el
**ODBC Driver 18**.

Si se usa otra versión de Python (p. ej. 3.14), regenerar los paquetes en una PC con Internet:

```bat
pip download --only-binary=:all: --platform win_amd64 --python-version 3.14 -r requirements.txt -d offline\wheels
pip download --only-binary=:all: --platform win_amd64 --python-version 3.14 --no-deps colorama -d offline\wheels
```

## 3. Pasos

1. Copiar la carpeta a, por ejemplo, `C:\Apps\asado_dashboard` (una ruta sin espacios simplifica la tarea programada).
2. Ejecutar `setup.bat`. Crea `.venv`, instala dependencias, crea `.env`, genera `APP_SECRET_KEY` y ofrece crear un administrador.
3. Editar `.env`: `DB_SERVER`, `DB_DATABASE`, `DB_AUTH_MODE` (y `DB_USER`/`DB_PASSWORD` solo si es `sql`).
4. Ejecutar `diagnostico.bat`. Debe terminar sin `[ERROR]`. El informe queda en `logs\diagnostico_*.txt`.
5. Si hay vistas sin mapear, completar `database\mappings.py` (ver README, sección *Qué depende del esquema*).
6. Ejecutar `start.bat` y abrir `http://localhost:8080` en la misma PC.
7. Una vez autorizada la publicación, abrir desde otro puesto `http://<IP-de-la-PC>:8080`.

### Autenticación integrada de Windows hacia SQL Server

Con `DB_AUTH_MODE=windows` la conexión usa la **cuenta que ejecuta la aplicación**.
Si se inicia con `start.bat` en una sesión interactiva, será el usuario logueado; si se
configura como tarea programada o servicio, será la cuenta de servicio configurada
(recomendado: una cuenta de servicio administrada de grupo **gMSA** o una cuenta de
dominio dedicada, sin privilegios administrativos).

## 4. Firewall de Windows: restringir a subredes autorizadas

Ejemplo (PowerShell **como administrador**, solo con aprobación de Seguridad). Reemplazar
las subredes por las autorizadas:

```powershell
New-NetFirewallRule -DisplayName "Asado Dashboard (8080) - subredes autorizadas" `
  -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Domain `
  -RemoteAddress 10.10.20.0/24,10.10.21.0/24
```

- Usar solo el perfil **Domain** (no Public/Private).
- No crear reglas "Any". Verificar con `Get-NetFirewallRule -DisplayName "Asado*" | Get-NetFirewallAddressFilter`.
- Si se publica detrás de un proxy inverso (sección 6), permitir **solo la IP del proxy** y poner `APP_HOST=127.0.0.1` si el proxy está en la misma PC.
- Para retirar: `Remove-NetFirewallRule -DisplayName "Asado Dashboard (8080) - subredes autorizadas"`.

## 5. Inicio automático

### Opción A — Tarea programada (sin software adicional)

```powershell
$accion   = New-ScheduledTaskAction -Execute "C:\Apps\asado_dashboard\.venv\Scripts\python.exe" `
              -Argument "wsgi.py" -WorkingDirectory "C:\Apps\asado_dashboard"
$disparo  = New-ScheduledTaskTrigger -AtStartup
$opciones = New-ScheduledTaskSettingsSet -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
              -ExecutionTimeLimit ([TimeSpan]::Zero)
# Cuenta de servicio sin privilegios (gMSA terminada en $). Con gMSA no hace falta contraseña:
$principal = New-ScheduledTaskPrincipal -UserId "DOMINIO\svc_asado$" -LogonType Password -RunLevel Limited
Register-ScheduledTask -TaskName "AsadoDashboard" -Action $accion -Trigger $disparo `
  -Settings $opciones -Principal $principal
```

La cuenta necesita permiso de lectura sobre la carpeta y de escritura sobre `logs\` e `instance\`.

### Opción B — Servicio de Windows

Solo con una herramienta aprobada por Infraestructura (por ejemplo, WinSW o NSSM si están
homologadas): ejecutable `.venv\Scripts\python.exe`, argumento `wsgi.py`, directorio de
trabajo la carpeta del proyecto, cuenta de servicio sin privilegios, reinicio automático.

## 6. HTTPS y autenticación corporativa (proxy inverso)

Waitress sirve HTTP. Para HTTPS y/o login con la cuenta de Windows del usuario (SSO), publicar
detrás de un **proxy inverso aprobado** (p. ej. IIS + URL Rewrite + ARR, con certificado de la
CA interna):

1. Waitress escucha solo localmente: `APP_HOST=127.0.0.1`.
2. IIS publica `https://asado.intranet.banco` y reenvía a `http://127.0.0.1:8080`.
3. HTTPS: `SESSION_COOKIE_SECURE=true`.
4. SSO opcional: habilitar *Windows Authentication* en IIS, deshabilitar *Anonymous*, y hacer que
   el proxy envíe el usuario autenticado en el encabezado `X-Remote-User` (regla de URL Rewrite con
   la variable de servidor `HTTP_X_REMOTE_USER` = `{LOGON_USER}`), eliminando cualquier
   `X-Remote-User` que venga del cliente.
5. En `.env`: `AUTH_MODE=proxy`, `AUTH_TRUSTED_PROXIES=127.0.0.1`. La app solo acepta ese encabezado
   desde esas IPs, y el usuario debe estar dado de alta con `manage_users.py agregar <usuario> --rol … --sin-clave`
   (el alta define el perfil).

## 7. Operación

- **Logs:** `logs\app.log` (técnico, sin cadenas de conexión), `logs\auditoria.log` (logins, exportaciones,
  altas; JSON por línea), `logs\servidor_errores.log`. Rotan automáticamente.
- **Actualizar la app:** detener, reemplazar archivos (conservar `.env`, `instance\`, `logs\`), ejecutar `setup.bat`, iniciar.
- **Respaldo:** `.env` e `instance\usuarios.json` (contienen secretos: guardar en un lugar protegido).
- **Generar ZIP portable:** `.venv\Scripts\python empaquetar.py` → `dist\asado_dashboard_v<versión>.zip`
  (excluye `.env`, usuarios, logs y entornos virtuales).
