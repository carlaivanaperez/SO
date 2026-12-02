"""Autenticación, autorización por perfiles y protección CSRF.

Perfiles:
  consulta     ve el tablero (asistentes, tareas, menú, compras, totales económicos).
  organizador  además ve gastos y pagos individuales, exporta y (si se habilita) registra.
  admin        todo lo anterior + diagnóstico técnico.

Modos (AUTH_MODE):
  local  usuario y contraseña locales (instance/usuarios.json, hash PBKDF2).
  proxy  un proxy inverso aprobado (IIS/ARR con Windows Auth, etc.) autentica y
         envía el usuario en un encabezado. Solo se acepta si la petición llega
         desde una IP listada en AUTH_TRUSTED_PROXIES y el usuario está dado de
         alta en usuarios.json (que define su perfil).

Estar en la red interna NO equivale a estar autenticado: toda página y toda
API (salvo /api/health y /login) exigen sesión.
"""
from __future__ import annotations

import hmac
import json
import secrets
import threading
import time
from functools import wraps
from pathlib import Path
from typing import Any, Callable

from flask import current_app, g, jsonify, redirect, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from config import BASE_DIR

USERS_FILE = BASE_DIR / "instance" / "usuarios.json"
HASH_METHOD = "pbkdf2:sha256:600000"

ROLES = {
    "consulta": "Consulta",
    "organizador": "Organizador",
    "admin": "Administrador",
}

PERMISOS: dict[str, set[str]] = {
    "consulta": {"ver"},
    "organizador": {"ver", "ver_finanzas", "exportar", "escribir"},
    "admin": {"ver", "ver_finanzas", "exportar", "escribir", "admin"},
}

MAX_INTENTOS = 5
VENTANA_BLOQUEO = 10 * 60  # segundos


# ---------------------------------------------------------------------------
# Almacén de usuarios (archivo JSON fuera del repositorio)
# ---------------------------------------------------------------------------

class UserStore:
    def __init__(self, path: Path = USERS_FILE):
        self.path = path
        self._lock = threading.Lock()

    def _read(self) -> dict[str, Any]:
        if not self.path.exists():
            return {}
        with self.path.open("r", encoding="utf-8") as fh:
            return json.load(fh)

    def _write(self, data: dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        with tmp.open("w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
        tmp.replace(self.path)

    def all(self) -> dict[str, Any]:
        with self._lock:
            return self._read()

    def get(self, username: str) -> dict[str, Any] | None:
        return self.all().get(normalize_username(username))

    def count(self) -> int:
        return len(self.all())

    def upsert(self, username: str, *, rol: str, nombre: str = "", password: str | None = None, activo: bool = True) -> None:
        if rol not in ROLES:
            raise ValueError(f"Perfil inválido: {rol}")
        username = normalize_username(username)
        with self._lock:
            data = self._read()
            user = data.get(username, {})
            user.update({"rol": rol, "nombre": nombre or user.get("nombre") or username, "activo": activo})
            if password is not None:
                validate_password(password)
                user["hash"] = generate_password_hash(password, method=HASH_METHOD)
            data[username] = user
            self._write(data)

    def set_active(self, username: str, activo: bool) -> bool:
        username = normalize_username(username)
        with self._lock:
            data = self._read()
            if username not in data:
                return False
            data[username]["activo"] = activo
            self._write(data)
            return True

    def verify(self, username: str, password: str) -> dict[str, Any] | None:
        user = self.get(username)
        if not user or not user.get("activo", True) or not user.get("hash"):
            # Comparación ficticia para no revelar si el usuario existe por tiempos.
            check_password_hash(_DUMMY_HASH, password)
            return None
        if check_password_hash(user["hash"], password):
            return user
        return None


_DUMMY_HASH = generate_password_hash(secrets.token_hex(8), method=HASH_METHOD)


def normalize_username(username: str) -> str:
    u = (username or "").strip().lower()
    if "\\" in u:  # DOMINIO\usuario -> usuario
        u = u.split("\\", 1)[1]
    if "@" in u and u.count("@") == 1 and u.endswith(".local"):
        u = u.split("@", 1)[0]
    return u


def validate_password(password: str) -> None:
    if len(password) < 10:
        raise ValueError("La contraseña debe tener al menos 10 caracteres.")
    if password.lower() == password or not any(c.isdigit() for c in password):
        raise ValueError("La contraseña debe combinar mayúsculas, minúsculas y números.")


# ---------------------------------------------------------------------------
# Bloqueo por intentos fallidos (en memoria)
# ---------------------------------------------------------------------------

class LoginThrottle:
    def __init__(self):
        self._fails: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def _key(self, username: str, ip: str) -> str:
        return f"{normalize_username(username)}|{ip}"

    def blocked(self, username: str, ip: str) -> bool:
        now = time.monotonic()
        with self._lock:
            fails = [t for t in self._fails.get(self._key(username, ip), []) if now - t < VENTANA_BLOQUEO]
            self._fails[self._key(username, ip)] = fails
            return len(fails) >= MAX_INTENTOS

    def fail(self, username: str, ip: str) -> None:
        with self._lock:
            self._fails.setdefault(self._key(username, ip), []).append(time.monotonic())

    def reset(self, username: str, ip: str) -> None:
        with self._lock:
            self._fails.pop(self._key(username, ip), None)



# ---------------------------------------------------------------------------
# Sesión y usuario actual
# ---------------------------------------------------------------------------

def start_session(username: str, user: dict[str, Any], *, demo: bool = False) -> None:
    session.clear()
    session.permanent = True
    session["user"] = normalize_username(username)
    session["nombre"] = user.get("nombre") or username
    session["rol"] = user["rol"]
    session["demo"] = demo
    session["csrf"] = secrets.token_urlsafe(32)
    session["t"] = int(time.time())


def current_user() -> dict[str, Any] | None:
    if "user_cache" in g:
        return g.user_cache
    user = None
    cfg = current_app.config["ASADO"]
    if cfg.auth_mode == "proxy":
        user = _proxy_user(cfg)
    elif session.get("user"):
        if session.get("demo") and cfg.demo_mode:
            user = {"usuario": session["user"], "nombre": session["nombre"], "rol": session["rol"], "demo": True}
        else:
            stored = current_app.extensions["asado_users"].get(session["user"])
            # El perfil se relee en cada request: desactivar o cambiar el rol
            # de un usuario tiene efecto inmediato.
            if stored and stored.get("activo", True) and stored.get("rol") in ROLES:
                user = {"usuario": session["user"], "nombre": stored.get("nombre"), "rol": stored["rol"], "demo": False}
            else:
                session.clear()
    if user:
        user["permisos"] = sorted(PERMISOS[user["rol"]])
        user["rol_nombre"] = ROLES[user["rol"]]
    g.user_cache = user
    return user


def _proxy_user(cfg) -> dict[str, Any] | None:
    if request.remote_addr not in cfg.trusted_proxies:
        return None
    raw = request.headers.get(cfg.proxy_header, "")
    if not raw:
        return None
    username = normalize_username(raw)
    stored = current_app.extensions["asado_users"].get(username)
    if not stored or not stored.get("activo", True):
        return None
    if not session.get("csrf"):
        session["csrf"] = secrets.token_urlsafe(32)
    return {"usuario": username, "nombre": stored.get("nombre"), "rol": stored["rol"], "demo": False}


def has_perm(perm: str) -> bool:
    user = current_user()
    return bool(user and perm in PERMISOS[user["rol"]])


def _deny_api(status: int, code: str, message: str):
    resp = jsonify({"ok": False, "error": {"codigo": code, "mensaje": message}})
    resp.status_code = status
    return resp


def login_required(view: Callable) -> Callable:
    @wraps(view)
    def wrapper(*args, **kwargs):
        if not current_user():
            if request.path.startswith("/api/"):
                return _deny_api(401, "NO_AUTENTICADO", "Tu sesión expiró. Volvé a ingresar.")
            return redirect(url_for("auth.login", next=request.full_path if request.query_string else request.path))
        return view(*args, **kwargs)

    return wrapper


def requires(perm: str) -> Callable:
    def deco(view: Callable) -> Callable:
        @wraps(view)
        @login_required
        def wrapper(*args, **kwargs):
            if not has_perm(perm):
                if request.path.startswith("/api/"):
                    return _deny_api(403, "SIN_PERMISO", "Tu perfil no tiene acceso a esta información.")
                from flask import render_template

                return render_template("error.html", titulo="Acceso restringido", mensaje="Tu perfil no tiene acceso a esta sección. Pedile acceso a un organizador."), 403
            return view(*args, **kwargs)

        return wrapper

    return deco


# ---------------------------------------------------------------------------
# CSRF
# ---------------------------------------------------------------------------

def csrf_token() -> str:
    if not session.get("csrf"):
        session["csrf"] = secrets.token_urlsafe(32)
    return session["csrf"]


def check_csrf() -> bool:
    expected = session.get("csrf")
    sent = request.headers.get("X-CSRF-Token") or request.form.get("csrf_token") or ""
    if not expected or not sent or not hmac.compare_digest(expected, sent):
        return False
    # Defensa adicional: si el navegador envía Origin, debe ser el mismo host.
    # Se compara solo host:puerto (el esquema puede cambiar detrás de un proxy HTTPS).
    origin = request.headers.get("Origin")
    if origin and origin != "null":
        from urllib.parse import urlsplit

        if urlsplit(origin).netloc.lower() != request.host.lower():
            return False
    return True


def safe_next(target: str | None) -> str:
    if not target or not target.startswith("/") or target.startswith("//") or "\\" in target:
        return url_for("dashboard.resumen")
    return target
