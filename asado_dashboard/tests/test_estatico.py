"""Controles estáticos: sin recursos de Internet, sin credenciales, sin estilos/scripts en línea."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _files(*patterns):
    for pat in patterns:
        for p in ROOT.glob(pat):
            if "vendor" in p.parts or ".venv" in p.parts or "tests" in p.parts:
                continue
            yield p


def test_sin_recursos_externos():
    url = re.compile(r"""(src|href)\s*=\s*["']https?://|url\(\s*["']?https?://|fetch\(\s*["']https?://|@import\s+url\(\s*["']?https?://""")
    for p in _files("templates/*.html", "static/css/*.css", "static/js/**/*.js"):
        assert not url.search(p.read_text(encoding="utf-8")), p


def test_vendor_local_presente():
    for rel in ["static/vendor/bootstrap/bootstrap.min.css", "static/vendor/bootstrap/bootstrap.bundle.min.js",
                "static/vendor/chartjs/chart.umd.js", "static/vendor/bootstrap-icons/bootstrap-icons.min.css",
                "static/vendor/bootstrap-icons/fonts/bootstrap-icons.woff2", "static/vendor/fonts/inter-latin-400-normal.woff2"]:
        assert (ROOT / rel).exists(), rel
    css = (ROOT / "static/vendor/bootstrap/bootstrap.min.css").read_text(encoding="utf-8")
    assert "fonts.googleapis" not in css


def test_sin_credenciales_hardcodeadas():
    pat = re.compile(r"""(password|pwd|secret|token)\s*[=:]\s*["'][^"'\s{}]{6,}["']""", re.I)
    allowed = {"tests"}
    for p in _files("*.py", "database/*.py", "services/*.py", "routes/*.py", "security/*.py", "static/js/**/*.js"):
        if allowed & set(p.parts):
            continue
        assert not pat.search(p.read_text(encoding="utf-8")), p
    env = (ROOT / ".env.example").read_text(encoding="utf-8")
    for key in ("DB_SERVER", "DB_DATABASE", "DB_USER", "DB_PASSWORD", "APP_SECRET_KEY"):
        assert re.search(rf"^{key}=\s*$", env, re.M), key


def test_sin_ip_hardcodeada_en_frontend():
    ip = re.compile(r"\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b")
    for p in _files("templates/*.html", "static/js/**/*.js"):
        assert not ip.search(p.read_text(encoding="utf-8")), p


def test_sin_scripts_ni_estilos_en_linea():
    # La CSP no permite 'unsafe-inline': todo script/estilo debe ser archivo.
    for p in _files("templates/*.html"):
        t = p.read_text(encoding="utf-8")
        assert not re.search(r"<script(?![^>]*\bsrc=)[^>]*>", t), p
        assert ' style="' not in t and "<style" not in t, p
        assert not re.search(r"\son[a-z]+=", t), p
    for p in _files("static/js/**/*.js"):
        assert ' style="' not in p.read_text(encoding="utf-8"), p
