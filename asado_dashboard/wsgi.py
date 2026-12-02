"""Punto de entrada de producción: sirve la aplicación con Waitress.

Uso:  python wsgi.py        (start.bat lo ejecuta dentro del entorno virtual)
"""
from __future__ import annotations

import logging
import socket
import sys

from config import ConfigError, load_config


def _local_ips() -> list[str]:
    ips = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    return sorted(ip for ip in ips if not ip.startswith("127."))


def main() -> int:
    try:
        cfg = load_config()
    except ConfigError as exc:
        print(f"\n[ERROR DE CONFIGURACION] {exc}\nRevisá el archivo .env y volvé a intentar.\n")
        return 2

    from waitress import serve

    from app import create_app

    app = create_app(cfg)
    logging.getLogger("waitress").setLevel(logging.WARNING)

    print("=" * 64)
    print(f"  {cfg.app_name}")
    print(f"  Modo: {'DEMOSTRACION (datos ficticios)' if cfg.demo_mode else 'SQL Server'}"
          f" | Solo lectura: {'SI' if cfg.read_only else 'NO'}")
    print(f"  Escuchando en {cfg.host}:{cfg.port}")
    print(f"  Acceso local:  http://localhost:{cfg.port}")
    if cfg.host in ("0.0.0.0", ""):
        for ip in _local_ips():
            print(f"  Acceso en red: http://{ip}:{cfg.port}")
    print("  Detener: Ctrl+C")
    print("=" * 64)

    serve(
        app,
        host=cfg.host,
        port=cfg.port,
        threads=cfg.threads,
        ident="",  # no publicar el nombre del servidor
        channel_timeout=60,
        connection_limit=200,
        # No se procesan encabezados X-Forwarded-*: remote_addr queda como la IP
        # real del par TCP, que es lo que valida AUTH_TRUSTED_PROXIES.
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
