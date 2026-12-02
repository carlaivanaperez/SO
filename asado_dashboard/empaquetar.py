"""Genera el ZIP portable del proyecto en dist/.

Excluye secretos y datos locales: .env, instance/ (usuarios), logs, entornos
virtuales, cachés y ZIPs anteriores.

Uso:  python empaquetar.py
"""
from __future__ import annotations

import zipfile
from pathlib import Path

from app import VERSION

BASE = Path(__file__).resolve().parent
EXCLUDE_DIRS = {".venv", "venv", "__pycache__", ".pytest_cache", "dist", "instance", ".git"}
EXCLUDE_FILES = {".env"}


def main() -> Path:
    out_dir = BASE / "dist"
    out_dir.mkdir(exist_ok=True)
    target = out_dir / f"asado_dashboard_v{VERSION}.zip"
    root = "asado_dashboard"
    count = 0
    with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED) as z:
        for path in sorted(BASE.rglob("*")):
            rel = path.relative_to(BASE)
            if any(part in EXCLUDE_DIRS for part in rel.parts):
                continue
            if path.is_dir() or path.name in EXCLUDE_FILES or path.suffix == ".zip":
                continue
            if rel.parts[0] == "logs" and path.name != ".gitkeep":
                continue
            z.write(path, f"{root}/{rel.as_posix()}")
            count += 1
        # carpetas vacías necesarias
        z.writestr(f"{root}/instance/", "")
    print(f"ZIP generado: {target} ({count} archivos, {target.stat().st_size / 1_048_576:.1f} MB)")
    return target


if __name__ == "__main__":
    main()
