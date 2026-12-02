"""Páginas HTML. Cada página carga su contenido vía la API REST (rutas relativas)."""
from __future__ import annotations

from flask import Blueprint, render_template

from security.auth import login_required, requires

bp = Blueprint("dashboard", __name__)

# endpoint, ruta, etiqueta, icono, permiso requerido
NAV = [
    ("dashboard.resumen", "Resumen", "bi-speedometer2", "ver"),
    ("dashboard.asistentes", "Asistentes", "bi-people", "ver"),
    ("dashboard.responsabilidades", "Responsabilidades", "bi-kanban", "ver"),
    ("dashboard.menu", "Menú del asado", "bi-fire", "ver"),
    ("dashboard.compras", "Compras y calculadora", "bi-cart3", "ver"),
    ("dashboard.gastos", "Gastos y división", "bi-cash-coin", "ver"),
    ("dashboard.cierre", "Post asado y cierre", "bi-clipboard-check", "ver_finanzas"),
]


def _page(template: str, page: str, title: str):
    return render_template(template, page=page, page_title=title, nav=NAV)


@bp.route("/")
@login_required
def resumen():
    return _page("resumen.html", "resumen", "Resumen general")


@bp.route("/asistentes")
@login_required
def asistentes():
    return _page("asistentes.html", "asistentes", "Asistentes")


@bp.route("/responsabilidades")
@login_required
def responsabilidades():
    return _page("responsabilidades.html", "responsabilidades", "Responsabilidades y tareas")


@bp.route("/menu")
@login_required
def menu():
    return _page("menu.html", "menu", "Menú del asado")


@bp.route("/compras")
@login_required
def compras():
    return _page("compras.html", "compras", "Compras y calculadora")


@bp.route("/gastos")
@login_required
def gastos():
    return _page("gastos.html", "gastos", "Gastos y división de dinero")


@bp.route("/cierre")
@requires("ver_finanzas")
def cierre():
    return _page("cierre.html", "cierre", "Post asado y cierre")
