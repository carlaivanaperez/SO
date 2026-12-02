import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

BASE_ENV = {
    "APP_DEMO_MODE": "true",
    "APP_READ_ONLY": "true",
    "APP_SECRET_KEY": "x" * 64,
    "APP_CACHE_SECONDS": "0",
    "AUTH_MODE": "local",
    "DB_SERVER": "",
    "DB_DATABASE": "",
    "DB_AUTH_MODE": "windows",
    "EVENT_ID": "1",
}


@pytest.fixture
def make_app(monkeypatch, tmp_path):
    """Crea una app con variables de entorno controladas y usuarios temporales."""
    from security.auth import UserStore

    def _make(**env):
        for k, v in {**BASE_ENV, **env}.items():
            monkeypatch.setenv(k, v)
        from app import create_app
        from config import load_config
        from database import demo_data

        demo_data.DEMO_EXTRA["gastos"].clear()
        demo_data.DEMO_EXTRA["pagos"].clear()
        users = UserStore(tmp_path / "usuarios.json")
        app = create_app(load_config(), users=users)
        app.config["TESTING"] = True
        return app, users

    return _make


def login(client, username, password):
    client.get("/login")
    with client.session_transaction() as s:
        token = s["csrf"]
    return client.post("/login", data={"usuario": username, "password": password, "csrf_token": token})


def csrf(client):
    with client.session_transaction() as s:
        return s["csrf"]


def demo_login(client, rol):
    client.get("/login")
    return client.post("/login", data={"demo_rol": rol, "csrf_token": csrf(client)})
