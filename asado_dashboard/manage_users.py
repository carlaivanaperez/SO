"""Gestión de usuarios del tablero (se ejecuta en la PC servidor).

Ejemplos:
  python manage_users.py agregar jperez --rol organizador --nombre "Juan Pérez"
  python manage_users.py listar
  python manage_users.py clave jperez
  python manage_users.py rol jperez consulta
  python manage_users.py desactivar jperez
  python manage_users.py activar jperez

Perfiles: consulta | organizador | admin
Las contraseñas se guardan con hash PBKDF2 en instance/usuarios.json (fuera del
repositorio). En AUTH_MODE=proxy no hace falta contraseña: el alta define el perfil.
"""
from __future__ import annotations

import argparse
import getpass
import sys

from security.auth import ROLES, UserStore, normalize_username


def _ask_password() -> str:
    while True:
        p1 = getpass.getpass("Contraseña (mín. 10, mayúsculas, minúsculas y números): ")
        p2 = getpass.getpass("Repetir contraseña: ")
        if p1 != p2:
            print("Las contraseñas no coinciden.\n")
            continue
        return p1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Usuarios del tablero del asado")
    sub = parser.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("agregar", help="Crear o actualizar un usuario")
    a.add_argument("usuario")
    a.add_argument("--rol", choices=list(ROLES), required=True)
    a.add_argument("--nombre", default="")
    a.add_argument("--sin-clave", action="store_true", help="Sin contraseña (solo AUTH_MODE=proxy)")
    sub.add_parser("listar", help="Listar usuarios")
    c = sub.add_parser("clave", help="Cambiar contraseña")
    c.add_argument("usuario")
    r = sub.add_parser("rol", help="Cambiar perfil")
    r.add_argument("usuario")
    r.add_argument("rol", choices=list(ROLES))
    for name in ("activar", "desactivar"):
        x = sub.add_parser(name)
        x.add_argument("usuario")
    args = parser.parse_args(argv)
    store = UserStore()

    try:
        if args.cmd == "agregar":
            password = None if args.sin_clave else _ask_password()
            store.upsert(args.usuario, rol=args.rol, nombre=args.nombre, password=password)
            print(f"Usuario '{normalize_username(args.usuario)}' guardado con perfil {ROLES[args.rol]}.")
        elif args.cmd == "listar":
            users = store.all()
            if not users:
                print("No hay usuarios.")
            for u, d in sorted(users.items()):
                estado = "activo" if d.get("activo", True) else "DESACTIVADO"
                print(f"- {u:<20} {ROLES.get(d.get('rol'), d.get('rol')):<14} {estado:<12} {d.get('nombre', '')}")
        elif args.cmd == "clave":
            user = store.get(args.usuario)
            if not user:
                print("Usuario inexistente.")
                return 1
            store.upsert(args.usuario, rol=user["rol"], nombre=user.get("nombre", ""), password=_ask_password(), activo=user.get("activo", True))
            print("Contraseña actualizada.")
        elif args.cmd == "rol":
            user = store.get(args.usuario)
            if not user:
                print("Usuario inexistente.")
                return 1
            store.upsert(args.usuario, rol=args.rol, nombre=user.get("nombre", ""), activo=user.get("activo", True))
            print(f"Perfil actualizado a {ROLES[args.rol]} (aplica de inmediato).")
        elif args.cmd in ("activar", "desactivar"):
            if not store.set_active(args.usuario, args.cmd == "activar"):
                print("Usuario inexistente.")
                return 1
            print("Usuario activado." if args.cmd == "activar" else "Usuario desactivado (pierde acceso de inmediato).")
    except ValueError as exc:
        print(f"Error: {exc}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
