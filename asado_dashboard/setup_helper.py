"""Ayudante de setup.bat (no requiere conocer Python).

  python setup_helper.py secreto     completa APP_SECRET_KEY en .env si está vacía
  python setup_helper.py origen      informa si falta configurar el origen de datos
  python setup_helper.py usuarios    devuelve código 1 si no hay usuarios creados
"""
from __future__ import annotations

import re
import secrets
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
ENV = BASE / ".env"


def _read_env() -> dict[str, str]:
    values: dict[str, str] = {}
    if not ENV.exists():
        return values
    for line in ENV.read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            k, v = line.split("=", 1)
            values[k.strip()] = v.strip()
    return values


def secreto() -> int:
    if not ENV.exists():
        print("[ERROR] No existe .env")
        return 1
    text = ENV.read_text(encoding="utf-8")
    if re.search(r"^APP_SECRET_KEY=\S{32,}\s*$", text, flags=re.M):
        print("[OK] APP_SECRET_KEY ya configurada.")
        return 0
    key = secrets.token_hex(32)
    if re.search(r"^APP_SECRET_KEY=.*$", text, flags=re.M):
        text = re.sub(r"^APP_SECRET_KEY=.*$", f"APP_SECRET_KEY={key}", text, flags=re.M)
    else:
        text += f"\nAPP_SECRET_KEY={key}\n"
    ENV.write_text(text, encoding="utf-8")
    print("[OK] Se generó una APP_SECRET_KEY aleatoria en .env (no la compartas).")
    return 0


def origen() -> int:
    env = _read_env()
    if env.get("APP_DEMO_MODE", "").lower() in ("true", "1", "yes", "si"):
        print("[AVISO] APP_DEMO_MODE=true: la aplicación mostrará datos FICTICIOS.")
        return 0
    faltan = [k for k in ("DB_SERVER", "DB_DATABASE") if not env.get(k)]
    if env.get("DB_AUTH_MODE", "windows").lower() == "sql":
        faltan += [k for k in ("DB_USER", "DB_PASSWORD") if not env.get(k)]
    if faltan:
        print("[AVISO] Falta configurar el origen de datos en .env: " + ", ".join(faltan))
        print("        Para probar el diseño sin SQL Server podés usar APP_DEMO_MODE=true.")
        return 1
    print("[OK] Origen de datos configurado (verificar con diagnostico.bat).")
    return 0


def usuarios() -> int:
    sys.path.insert(0, str(BASE))
    from security.auth import UserStore

    n = UserStore().count()
    print(f"[INFO] Usuarios del tablero: {n}")
    return 0 if n else 1


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    sys.exit({"secreto": secreto, "origen": origen, "usuarios": usuarios}.get(cmd, lambda: (print(__doc__), 2)[1])())
