"""Diagnóstico de la instalación (lo ejecuta diagnostico.bat).

Verifica Python, dependencias, driver ODBC, variables del .env, puerto,
conectividad con SQL Server, existencia de vistas, permisos de lectura,
privilegios excesivos y el estado de los mapeos. Solo LEE: no modifica la base.
El informe se guarda en logs/diagnostico_AAAAMMDD_HHMM.txt (sin contraseñas).

Uso:  python diagnostico.py            (diagnóstico completo)
      python diagnostico.py --sin-db   (omite las pruebas contra SQL Server)
"""
from __future__ import annotations

import argparse
import datetime as dt
import importlib
import socket
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
LINES: list[str] = []
COUNTS = {"OK": 0, "ADVERTENCIA": 0, "ERROR": 0}


def out(level: str, msg: str) -> None:
    if level in COUNTS:
        COUNTS[level] += 1
    tag = {"OK": "[ OK ]", "ADVERTENCIA": "[AVISO]", "ERROR": "[ERROR]", "INFO": "[INFO]", "": ""}[level]
    line = f"{tag:8}{msg}" if tag else msg
    LINES.append(line)
    print(line)


def section(title: str) -> None:
    out("", "")
    out("", f"== {title} " + "=" * max(0, 60 - len(title)))


def check_python() -> None:
    section("Python")
    v = sys.version_info
    if v >= (3, 11):
        out("OK", f"Python {v.major}.{v.minor}.{v.micro} ({sys.executable})")
    else:
        out("ERROR", f"Python {v.major}.{v.minor} detectado: se requiere 3.11 o superior.")


def check_packages() -> bool:
    section("Dependencias")
    ok = True
    from importlib import metadata

    for mod, name in [("flask", "Flask"), ("waitress", "Waitress"), ("dotenv", "python-dotenv"), ("tzdata", "tzdata"), ("pyodbc", "pyodbc")]:
        try:
            importlib.import_module(mod)
            try:
                ver = metadata.version(name)
            except metadata.PackageNotFoundError:
                ver = ""
            out("OK", f"{name} {ver}")
        except Exception as exc:  # noqa: BLE001
            level = "ADVERTENCIA" if mod == "pyodbc" else "ERROR"
            out(level, f"{name} no disponible ({exc.__class__.__name__}). Ejecutar setup.bat.")
            ok = ok and mod == "pyodbc"
    try:
        from zoneinfo import ZoneInfo

        ZoneInfo("America/Argentina/Buenos_Aires")
        out("OK", "Zona horaria America/Argentina/Buenos_Aires disponible")
    except Exception:  # noqa: BLE001
        out("ERROR", "No se encuentra la zona horaria America/Argentina/Buenos_Aires (instalar tzdata).")
    return ok


def check_config():
    section("Configuración (.env)")
    env = BASE / ".env"
    if env.exists():
        out("OK", ".env encontrado")
    else:
        out("ERROR", ".env no existe: copiar .env.example como .env y completarlo.")
    try:
        from config import ConfigError, load_config

        cfg = load_config()
    except ConfigError as exc:
        out("ERROR", str(exc))
        return None
    except Exception as exc:  # noqa: BLE001
        out("ERROR", f"No se pudo leer la configuración: {exc}")
        return None
    out("INFO", f"Modo: {'DEMOSTRACIÓN' if cfg.demo_mode else 'SQL Server'} | Solo lectura: {cfg.read_only} | Evento: {cfg.event_id}")
    out("INFO", f"Escucha en {cfg.host}:{cfg.port} | Autenticación de usuarios: {cfg.auth_mode}")
    if cfg.debug:
        out("ADVERTENCIA", "APP_DEBUG=true: desactivarlo en producción.")
    if cfg.demo_mode:
        out("ADVERTENCIA", "APP_DEMO_MODE=true: se muestran datos ficticios. Desactivar para uso real.")
    if not cfg.read_only:
        out("ADVERTENCIA", "APP_READ_ONLY=false: escritura habilitada (solo si WRITE_OPERATIONS está validado).")
    else:
        out("OK", "Modo solo lectura activo")
    if cfg.secret_key_ephemeral:
        out("ADVERTENCIA", "APP_SECRET_KEY vacía (clave temporal de demo).")
    else:
        out("OK", "APP_SECRET_KEY configurada")
    if not cfg.demo_mode:
        missing = cfg.db.missing()
        if missing:
            out("ERROR", "Falta configurar el origen de datos: " + ", ".join(missing))
        else:
            out("OK", f"Origen de datos: servidor y base configurados (autenticación {cfg.db.auth_mode})")
        if cfg.db.trust_server_certificate == "yes":
            out("ADVERTENCIA", "DB_TRUST_SERVER_CERTIFICATE=yes: no se valida el certificado del servidor SQL.")
        if cfg.db.encrypt not in ("yes", "mandatory", "strict"):
            out("ADVERTENCIA", "DB_ENCRYPT no está en 'yes': la conexión a SQL Server podría no estar cifrada.")
    if cfg.auth_mode == "proxy" and not cfg.trusted_proxies:
        out("ERROR", "AUTH_MODE=proxy requiere AUTH_TRUSTED_PROXIES.")
    try:
        from security.auth import UserStore

        n = UserStore().count()
        out("OK" if n else "ADVERTENCIA", f"Usuarios del tablero: {n}" + ("" if n else " (crear con manage_users.py)"))
    except Exception as exc:  # noqa: BLE001
        out("ERROR", f"No se pudo leer instance/usuarios.json: {exc}")
    return cfg


def check_port(cfg) -> None:
    section("Puerto")
    host = "0.0.0.0" if cfg.host in ("", "0.0.0.0") else cfg.host
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        s.bind((host, cfg.port))
        out("OK", f"Puerto {cfg.port} disponible en {host}")
    except OSError:
        out("ADVERTENCIA", f"Puerto {cfg.port} ocupado (¿la aplicación ya está corriendo?) o sin permiso.")
    finally:
        s.close()


def check_driver(cfg) -> bool:
    section("Driver ODBC")
    try:
        import pyodbc
    except ImportError:
        out("ERROR", "pyodbc no está instalado.")
        return False
    drivers = pyodbc.drivers()
    if cfg.db.driver in drivers:
        out("OK", f"Driver instalado: {cfg.db.driver}")
        return True
    out("ERROR", f"No se encontró '{cfg.db.driver}'. Instalados: {', '.join(drivers) or 'ninguno'}")
    out("INFO", "Instalar 'Microsoft ODBC Driver 18 for SQL Server' (requiere aprobación de Infraestructura).")
    return False


def check_database(cfg) -> None:
    from database import mappings
    from database.connection import DataSourceError, SqlServer
    from database.queries import CONTRACT_COLUMNS, KNOWN_TABLES, KNOWN_VIEWS, OBJECT_EXISTS_SQL, VIEW_COLUMNS_SQL

    section("Conectividad con SQL Server")
    sql = SqlServer(cfg.db)
    try:
        info = sql.query(
            "SELECT DB_NAME() AS base, SUSER_SNAME() AS identidad, "
            "CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(64)) AS version, "
            "IS_SRVROLEMEMBER('sysadmin') AS es_sysadmin, IS_MEMBER('db_owner') AS es_dbowner, "
            "(SELECT encrypt_option FROM sys.dm_exec_connections WHERE session_id = @@SPID) AS cifrado"
        )[0]
    except DataSourceError as exc:
        # Reintento sin DMV (requiere VIEW SERVER STATE)
        try:
            info = sql.query(
                "SELECT DB_NAME() AS base, SUSER_SNAME() AS identidad, CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(64)) AS version, "
                "IS_SRVROLEMEMBER('sysadmin') AS es_sysadmin, IS_MEMBER('db_owner') AS es_dbowner, NULL AS cifrado"
            )[0]
        except DataSourceError:
            out("ERROR", f"{exc.message} (detalle técnico en logs/app.log)")
            return
    out("OK", f"Conectado a la base '{info['base']}' (SQL Server {info['version']})")
    out("INFO", f"Identidad usada: {info['identidad']}")
    if info.get("cifrado") is not None:
        out("OK" if str(info["cifrado"]).upper() == "TRUE" else "ADVERTENCIA", f"Conexión cifrada: {info['cifrado']}")
    if info.get("es_sysadmin") == 1:
        out("ERROR", "La identidad es sysadmin. Usar una cuenta de servicio con permisos mínimos (solo SELECT sobre el esquema asado).")
    if info.get("es_dbowner") == 1:
        out("ERROR", "La identidad es db_owner. Usar una cuenta con permisos mínimos.")

    section("Permisos excesivos de la identidad de lectura")
    try:
        perms = sql.query(
            "SELECT HAS_PERMS_BY_NAME(N'asado', N'SCHEMA', N'INSERT') AS ins, HAS_PERMS_BY_NAME(N'asado', N'SCHEMA', N'UPDATE') AS upd, "
            "HAS_PERMS_BY_NAME(N'asado', N'SCHEMA', N'DELETE') AS del, HAS_PERMS_BY_NAME(N'asado', N'SCHEMA', N'ALTER') AS alt"
        )[0]
        extra = [k for k, v in {"INSERT": perms["ins"], "UPDATE": perms["upd"], "DELETE": perms["del"], "ALTER": perms["alt"]}.items() if v == 1]
        if extra and cfg.read_only:
            out("ADVERTENCIA", f"La identidad tiene permisos {', '.join(extra)} sobre el esquema asado; para solo lectura alcanza con SELECT.")
        else:
            out("OK", "Sin permisos de modificación sobre el esquema asado" if not extra else "Permisos de escritura presentes (modo escritura).")
    except DataSourceError as exc:
        out("ADVERTENCIA", f"No se pudieron evaluar permisos: {exc.message}")

    section("Vistas y permisos de lectura")
    for name in KNOWN_VIEWS:
        try:
            rows = sql.query(OBJECT_EXISTS_SQL, (name,))
            if not rows:
                out("ERROR", f"asado.{name}: no existe o la identidad no puede verla")
                continue
            try:
                sql.query(f"SELECT TOP (0) * FROM [asado].[{name}];")
                out("OK", f"asado.{name}: existe y se puede leer")
            except DataSourceError:
                out("ERROR", f"asado.{name}: existe pero no hay permiso SELECT")
        except DataSourceError as exc:
            out("ERROR", f"asado.{name}: {exc.message}")
    for name in KNOWN_TABLES:
        rows = sql.query(OBJECT_EXISTS_SQL, (name,))
        out("INFO" if rows else "ADVERTENCIA", f"Tabla asado.{name}: {'visible' if rows else 'no visible para esta identidad (esperable con permisos mínimos)'}")

    section("Columnas del contrato de datos")
    for view, cols in CONTRACT_COLUMNS.items():
        real = {r["columna"].lower() for r in sql.query(VIEW_COLUMNS_SQL, (view,))}
        if not real:
            out("ERROR", f"{view}: sin metadatos de columnas")
            continue
        missing = [c for c in cols if c.lower() not in real]
        out("ERROR" if missing else "OK", f"{view}: " + (f"faltan columnas {', '.join(missing)}" if missing else "todas las columnas esperadas presentes"))

    section("Mapeos pendientes (database/mappings.py)")
    for key, m in mappings.VIEW_MAPPINGS.items():
        st = mappings.mapping_status(key)
        view = m["view"].split(".")[1]
        real = [r["columna"] for r in sql.query(VIEW_COLUMNS_SQL, (view,))]
        if st["listo"]:
            bad = [v for v in m["columns"].values() if v and v.lower() not in {c.lower() for c in real}]
            out("ERROR" if bad else "OK", f"{key} ({m['view']}): mapeado" + (f" pero no existen: {', '.join(bad)}" if bad else ""))
            continue
        out("ADVERTENCIA", f"{key} ({m['view']}): {st['falta']}")
        if real:
            out("INFO", f"    Columnas reales: {', '.join(real)}")
            lower = {c.lower(): c for c in real}
            sug = {lg: lower[lg.lower()] for lg in m["columns"] if lg.lower() in lower}
            ev = lower.get("evento_id")
            if sug or ev:
                out("INFO", f"    Sugerencia (coincidencia exacta de nombre, VERIFICAR antes de usar): "
                            f"event_column={ev!r}, columns={sug}")

    section("Prueba de consultas del contrato")
    from database.queries import CONTRACT_QUERIES

    for name, q in CONTRACT_QUERIES.items():
        try:
            rows = sql.query(q, (cfg.event_id,))
            out("OK" if rows or name in ("alertas", "sin_tareas") else "ADVERTENCIA", f"{name}: {len(rows)} fila(s) para EVENT_ID={cfg.event_id}")
        except DataSourceError as exc:
            out("ERROR", f"{name}: {exc.message}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--sin-db", action="store_true", help="No probar SQL Server")
    args = parser.parse_args()
    sys.path.insert(0, str(BASE))
    out("", f"Diagnóstico — {dt.datetime.now():%d/%m/%Y %H:%M}")
    check_python()
    check_packages()
    cfg = check_config()
    if cfg:
        check_port(cfg)
        if cfg.demo_mode:
            out("INFO", "Modo demostración: se omiten pruebas contra SQL Server.")
        elif args.sin_db:
            out("INFO", "Se omiten pruebas contra SQL Server (--sin-db).")
        elif not cfg.db.configured:
            out("ERROR", "Origen de datos sin configurar: se omiten pruebas de base.")
        elif check_driver(cfg):
            check_database(cfg)
    section("Resultado")
    estado = "CON ERRORES" if COUNTS["ERROR"] else ("CON ADVERTENCIAS" if COUNTS["ADVERTENCIA"] else "CORRECTO")
    out("", f"Estado general: {estado}  (OK: {COUNTS['OK']} · avisos: {COUNTS['ADVERTENCIA']} · errores: {COUNTS['ERROR']})")
    logs = BASE / "logs"
    logs.mkdir(exist_ok=True)
    report = logs / f"diagnostico_{dt.datetime.now():%Y%m%d_%H%M}.txt"
    report.write_text("\n".join(LINES), encoding="utf-8")
    print(f"\nInforme guardado en {report}")
    return 1 if COUNTS["ERROR"] else 0


if __name__ == "__main__":
    sys.exit(main())
