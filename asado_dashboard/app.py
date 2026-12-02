"""Fábrica de la aplicación Flask.

Producción:   python wsgi.py   (Waitress; ver start.bat)
Desarrollo:   python app.py    (servidor de desarrollo de Flask, SOLO local)
"""
from __future__ import annotations

import datetime as dt
import logging
from decimal import Decimal
from logging.handlers import RotatingFileHandler
from typing import Any

from flask import Flask, jsonify, render_template, request
from flask.json.provider import DefaultJSONProvider

from config import BASE_DIR, AppConfig, load_config
from database.connection import DataSourceError
from security import audit
from security.auth import LoginThrottle, UserStore, check_csrf, csrf_token, current_user, has_perm
from services.datasource import DataSource

VERSION = "1.0.0"


class JSONProvider(DefaultJSONProvider):
    ensure_ascii = False
    sort_keys = False

    @staticmethod
    def default(o: Any):
        if isinstance(o, Decimal):
            return float(o)
        if isinstance(o, (dt.datetime, dt.date)):
            return o.isoformat()
        if isinstance(o, dt.time):
            return o.strftime("%H:%M")
        return DefaultJSONProvider.default(o)


def _setup_logging(cfg: AppConfig) -> None:
    log_dir = BASE_DIR / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    root = logging.getLogger("asado")
    if not root.handlers:
        handler = RotatingFileHandler(log_dir / "app.log", maxBytes=2_000_000, backupCount=5, encoding="utf-8")
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s [%(name)s] %(message)s"))
        root.addHandler(handler)
        console = logging.StreamHandler()
        console.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
        root.addHandler(console)
    root.setLevel(logging.DEBUG if cfg.debug else logging.INFO)
    audit.setup(log_dir)


def create_app(cfg: AppConfig | None = None, users: UserStore | None = None) -> Flask:
    cfg = cfg or load_config()
    _setup_logging(cfg)
    log = logging.getLogger("asado.app")

    app = Flask(__name__, static_folder="static", template_folder="templates")
    app.json = JSONProvider(app)
    app.config.update(
        SECRET_KEY=cfg.secret_key,
        ASADO=cfg,
        SESSION_COOKIE_NAME="asado_sesion",
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=cfg.session_cookie_secure,
        PERMANENT_SESSION_LIFETIME=dt.timedelta(minutes=cfg.session_minutes),
        MAX_CONTENT_LENGTH=64 * 1024,
        SEND_FILE_MAX_AGE_DEFAULT=3600,
        JSON_SORT_KEYS=False,
    )
    app.extensions["asado_ds"] = DataSource(cfg)
    app.extensions["asado_users"] = users or UserStore()
    app.extensions["asado_throttle"] = LoginThrottle()

    if cfg.secret_key_ephemeral:
        log.warning("APP_SECRET_KEY vacía: se usa una clave temporal (solo modo demo). Las sesiones se pierden al reiniciar.")
    log.info(
        "Iniciando %s v%s | modo=%s | solo_lectura=%s | auth=%s | evento_id=%s",
        cfg.app_name, VERSION, "DEMO" if cfg.demo_mode else "SQL Server", cfg.read_only, cfg.auth_mode, cfg.event_id,
    )

    from routes.api import bp as api_bp
    from routes.auth import bp as auth_bp
    from routes.dashboard import bp as dashboard_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(api_bp)

    @app.before_request
    def _csrf_guard():
        if request.method in ("POST", "PUT", "PATCH", "DELETE") and not check_csrf():
            audit.record("csrf_rechazado", None, None, request.remote_addr, "rechazado", ruta=request.path)
            if request.path.startswith("/api/"):
                return jsonify({"ok": False, "error": {"codigo": "CSRF", "mensaje": "La sesión del formulario expiró. Recargá la página."}}), 400
            return render_template("error.html", titulo="Formulario vencido", mensaje="Recargá la página e intentá nuevamente."), 400
        return None

    @app.after_request
    def _security_headers(resp):
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        resp.headers["Referrer-Policy"] = "same-origin"
        resp.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        resp.headers["Cross-Origin-Opener-Policy"] = "same-origin"
        resp.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
            "font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; "
            "form-action 'self'; frame-ancestors 'none'"
        )
        if request.path.startswith("/api/") or request.endpoint in ("auth.login",):
            resp.headers["Cache-Control"] = "no-store"
        resp.headers.pop("Server", None)
        return resp

    @app.context_processor
    def _inject():
        user = current_user()
        return {
            "app_name": cfg.app_name,
            "cfg": cfg,
            "user": user,
            "has_perm": has_perm,
            "csrf_token": csrf_token,
            "version": VERSION,
        }

    @app.errorhandler(DataSourceError)
    def _ds_error(exc: DataSourceError):
        return jsonify({"ok": False, "error": {"codigo": exc.code, "mensaje": exc.message}}), 503

    @app.errorhandler(404)
    def _not_found(_e):
        if request.path.startswith("/api/"):
            return jsonify({"ok": False, "error": {"codigo": "NO_ENCONTRADO", "mensaje": "Recurso inexistente."}}), 404
        return render_template("error.html", titulo="Página no encontrada", mensaje="La dirección no existe."), 404

    @app.errorhandler(413)
    def _too_large(_e):
        return jsonify({"ok": False, "error": {"codigo": "DEMASIADO_GRANDE", "mensaje": "La solicitud es demasiado grande."}}), 413

    @app.errorhandler(500)
    def _server_error(e):
        logging.getLogger("asado.app").exception("Error interno: %s", e)
        if request.path.startswith("/api/"):
            return jsonify({"ok": False, "error": {"codigo": "ERROR_INTERNO", "mensaje": "Ocurrió un error inesperado. Quedó registrado para revisión."}}), 500
        return render_template("error.html", titulo="Error inesperado", mensaje="Ocurrió un error. Quedó registrado para su revisión."), 500

    return app


if __name__ == "__main__":
    # Solo para pruebas locales en la propia PC. En producción usar start.bat (Waitress).
    _cfg = load_config()
    create_app(_cfg).run(host="127.0.0.1", port=_cfg.port, debug=False)
