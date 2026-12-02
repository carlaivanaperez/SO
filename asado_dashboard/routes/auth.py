"""Ingreso y salida de usuarios."""
from __future__ import annotations

from flask import Blueprint, current_app, redirect, render_template, request, session, url_for

from security import audit
from security.auth import ROLES, current_user, safe_next, start_session

bp = Blueprint("auth", __name__)


@bp.route("/login", methods=["GET", "POST"])
def login():
    cfg = current_app.config["ASADO"]
    users = current_app.extensions["asado_users"]
    throttle = current_app.extensions["asado_throttle"]
    if cfg.auth_mode == "proxy":
        if current_user():
            return redirect(url_for("dashboard.resumen"))
        return render_template(
            "error.html",
            titulo="Acceso no autorizado",
            mensaje="Tu usuario corporativo no está habilitado para este tablero. Pedí el alta a un administrador.",
        ), 403

    if current_user():
        return redirect(safe_next(request.args.get("next")))

    error = None
    no_users = users.count() == 0
    if request.method == "POST":
        ip = request.remote_addr or "-"
        demo_rol = request.form.get("demo_rol")
        if demo_rol:
            if not cfg.demo_mode or demo_rol not in ROLES:
                return redirect(url_for("auth.login"))
            start_session(f"demo-{demo_rol}", {"rol": demo_rol, "nombre": f"Demo ({ROLES[demo_rol]})"}, demo=True)
            audit.record("login_demo", session["user"], demo_rol, ip)
            return redirect(safe_next(request.args.get("next")))

        username = (request.form.get("usuario") or "").strip()[:80]
        password = request.form.get("password") or ""
        if throttle.blocked(username, ip):
            error = "Demasiados intentos fallidos. Esperá unos minutos e intentá de nuevo."
            audit.record("login_bloqueado", username, None, ip, "rechazado")
        else:
            user = users.verify(username, password) if username and password else None
            if user:
                throttle.reset(username, ip)
                start_session(username, user)
                audit.record("login", session["user"], user["rol"], ip)
                return redirect(safe_next(request.args.get("next")))
            throttle.fail(username, ip)
            audit.record("login_fallido", username, None, ip, "rechazado")
            error = "Usuario o contraseña incorrectos."

    return render_template("login.html", error=error, no_users=no_users, roles=ROLES), (401 if error else 200)


@bp.route("/logout", methods=["POST"])
def logout():
    user = current_user()
    if user:
        audit.record("logout", user["usuario"], user["rol"], request.remote_addr)
    session.clear()
    return redirect(url_for("auth.login"))
