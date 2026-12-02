"""Pruebas de conexión, mapeos, cálculos y comportamiento ante errores de base."""
import datetime as dt
import sys
import types
from decimal import Decimal

import pytest
from conftest import demo_login

from config import DatabaseConfig


def _db(**kw):
    base = dict(server="srv01", port=1433, database="Eventos", driver="ODBC Driver 18 for SQL Server", auth_mode="windows",
                user="", password="", encrypt="yes", trust_server_certificate="no", timeout=5, write_user="", write_password="")
    base.update(kw)
    return DatabaseConfig(**base)


# ---------------- Conexión ----------------

def test_cadena_windows():
    from database.connection import build_connection_string

    s = build_connection_string(_db())
    assert "Trusted_Connection=yes" in s and "UID=" not in s and "PWD=" not in s
    assert "SERVER=srv01,1433" in s and "Encrypt=yes" in s and "TrustServerCertificate=no" in s


def test_cadena_sql_escapa_password():
    from database.connection import build_connection_string

    s = build_connection_string(_db(auth_mode="sql", user="app_ro", password="a;b}c"))
    assert "UID=app_ro" in s and "PWD={a;b}}c}" in s


def test_instancia_con_nombre_no_agrega_puerto():
    from database.connection import build_connection_string

    assert "SERVER=srv01\\SQLEXPRESS;" in build_connection_string(_db(server="srv01\\SQLEXPRESS"))


def test_conversion_tipos_sql():
    from database.connection import to_json_value

    assert to_json_value(Decimal("5.500")) == 5.5
    assert to_json_value(Decimal("26")) == 26
    assert to_json_value(dt.date(2026, 12, 3)) == "2026-12-03"
    assert to_json_value(dt.time(22, 30)) == "22:30"
    assert to_json_value(dt.datetime(2026, 12, 3, 21, 0)) == "2026-12-03T21:00:00"
    assert to_json_value(None) is None
    assert to_json_value("  Vacío ") == "Vacío"


def test_error_de_conexion_no_expone_credenciales(monkeypatch, caplog):
    from database.connection import DataSourceError, SqlServer

    class FakeError(Exception):
        pass

    fake = types.SimpleNamespace(Error=FakeError)

    def connect(cs, **kw):
        raise FakeError(f"Login failed. {cs}")

    fake.connect = connect
    monkeypatch.setitem(sys.modules, "pyodbc", fake)
    sql = SqlServer(_db(auth_mode="sql", user="app_ro", password="SuperSecreta123"))
    with pytest.raises(DataSourceError) as exc:
        sql.query("SELECT 1")
    assert exc.value.code == "DB_NO_DISPONIBLE"
    assert "SuperSecreta123" not in exc.value.message
    assert "SuperSecreta123" not in caplog.text


# ---------------- Modo productivo sin base: error amigable, sin datos ficticios ----------------

def test_produccion_sin_base_configurada_devuelve_503(make_app):
    app, users = make_app(APP_DEMO_MODE="false")
    users.upsert("ana", rol="admin", password="Asado2026Seguro")
    c = app.test_client()
    from conftest import login

    login(c, "ana", "Asado2026Seguro")
    r = c.get("/api/resumen")
    assert r.status_code == 503
    body = r.get_json()
    assert body["ok"] is False and body["error"]["codigo"] == "DB_NO_CONFIGURADA"
    assert "Campito" not in r.get_data(as_text=True)  # nunca datos demo
    assert c.get("/api/health").get_json()["db"] == "no_configurada"
    # la calculadora sigue funcionando (no depende de la base)
    assert c.get("/api/calculadora").status_code == 200


def test_produccion_base_caida_devuelve_503(make_app, monkeypatch):
    class FakeError(Exception):
        pass

    def connect(cs, **kw):
        raise FakeError("TCP Provider: timeout")

    monkeypatch.setitem(sys.modules, "pyodbc", types.SimpleNamespace(Error=FakeError, connect=connect))
    app, users = make_app(APP_DEMO_MODE="false", DB_SERVER="srv", DB_DATABASE="db")
    users.upsert("ana", rol="admin", password="Asado2026Seguro")
    c = app.test_client()
    from conftest import login

    login(c, "ana", "Asado2026Seguro")
    for ep in ("resumen", "asistentes", "compras", "division"):
        r = c.get(f"/api/{ep}")
        assert r.status_code == 503, ep
        assert r.get_json()["error"]["codigo"] == "DB_NO_DISPONIBLE"
        assert "TCP Provider" not in r.get_data(as_text=True)


def test_config_produccion_exige_secret(monkeypatch):
    from config import ConfigError, load_config

    monkeypatch.setenv("APP_DEMO_MODE", "false")
    monkeypatch.setenv("APP_SECRET_KEY", "")
    with pytest.raises(ConfigError):
        load_config()
    monkeypatch.setenv("APP_SECRET_KEY", "corta")
    with pytest.raises(ConfigError):
        load_config()


# ---------------- Mapeos ----------------

def test_mapeo_incompleto_no_consulta(monkeypatch):
    from database import mappings

    st = mappings.mapping_status("gastos")
    assert st["listo"] is False and "importe" in st["falta"]
    with pytest.raises(mappings.MappingError):
        mappings.build_select("gastos")


def test_mapeo_completo_genera_select_parametrizado(monkeypatch):
    from database import mappings

    m = mappings.VIEW_MAPPINGS["gastos"]
    monkeypatch.setitem(m, "event_column", "evento_id")
    monkeypatch.setitem(m, "columns", {**m["columns"], "importe": "monto", "fecha": "fecha_gasto"})
    sql, uses = mappings.build_select("gastos")
    assert uses is True
    assert sql == "SELECT [fecha_gasto] AS [fecha], [monto] AS [importe] FROM [asado].[vw_Gastos] WHERE [evento_id] = ? ORDER BY [fecha_gasto];"


def test_mapeo_rechaza_identificadores_peligrosos(monkeypatch):
    from database import mappings

    m = mappings.VIEW_MAPPINGS["gastos"]
    monkeypatch.setitem(m, "event_column", "evento_id")
    monkeypatch.setitem(m, "columns", {**m["columns"], "importe": "monto]; DROP TABLE x;--"})
    with pytest.raises(mappings.MappingError):
        mappings.build_select("gastos")


def test_clasificacion_estados():
    from database import mappings

    assert mappings.classify("Confirmado", mappings.ESTADOS_ASISTENCIA) == "confirmado"
    assert mappings.classify("NO ASISTE", mappings.ESTADOS_ASISTENCIA) == "no_asiste"
    assert mappings.classify("Sí", mappings.ESTADOS_ASISTENCIA) == "confirmado"
    assert mappings.classify("raro", mappings.ESTADOS_ASISTENCIA) is None


# ---------------- Cálculos ----------------

class FakeDS:
    """DataSource mínimo para probar servicios con filas controladas."""

    def __init__(self, data, mode="demo"):
        from services.datasource import DataResult

        self.mode = mode
        self.cfg = types.SimpleNamespace(dinner_time="22:30", event_id=1)
        self._data = {k: (v if isinstance(v, DataResult) else DataResult(rows=v)) for k, v in data.items()}

    def get(self, name, fresh=False):
        from services.datasource import DataResult

        return self._data.get(name, DataResult(rows=[]))


def test_division_separa_adelantos_de_cuotas():
    from services import gastos

    ds = FakeDS({
        "gastos": [{"importe": 600, "pagado_por": "A"}, {"importe": 300, "pagado_por": None}],
        "division": [
            {"persona": "A", "aporta": 1, "cuota": None, "pagado_cuota": 0, "adelanto_compras": 600, "reintegrado": 0},
            {"persona": "B", "aporta": 1, "cuota": None, "pagado_cuota": 300, "adelanto_compras": 0, "reintegrado": 0},
            {"persona": "C", "aporta": 1, "cuota": None, "pagado_cuota": 100, "adelanto_compras": 0, "reintegrado": 0},
        ],
    })
    d = gastos.division(ds)
    t = d["totales"]
    filas = {f["persona"]: f for f in d["filas"]}
    assert t["cuota"] == 300.0                      # 900 / 3
    assert t["recaudado"] == 400.0                  # solo pagos de cuota (no los adelantos)
    assert filas["A"]["reintegro_pendiente"] == 300.0 and filas["A"]["estado_clave"] == "pagado"
    assert filas["B"]["estado_clave"] == "pagado"
    assert filas["C"]["deuda"] == 200.0 and filas["C"]["estado_clave"] == "parcial"
    assert t["saldo_caja"] == 100.0                 # 400 − (900 − 600)
    assert t["balance"] == 0.0                      # 100 + 200 − 300
    assert d["avisos"] == []


def test_division_no_disponible_sin_mapeo():
    from services import gastos
    from services.datasource import DataResult

    ds = FakeDS({"division": DataResult(available=False, missing="falta mapear"), "gastos": DataResult(available=False, missing="x")})
    d = gastos.division(ds)
    assert d["disponible"] is False and d["motivo"] == "falta mapear"


def test_kanban_por_estado_y_por_cobertura():
    from services import eventos

    lista = [
        {"tarea": "A", "cupo": 2, "asignados": 0, "faltan": 2, "estado": "valor desconocido", "cobertura": "sin_cubrir"},
        {"tarea": "B", "cupo": 2, "asignados": 1, "faltan": 1, "estado": "valor desconocido", "cobertura": "parcial"},
        {"tarea": "C", "cupo": 1, "asignados": 1, "faltan": 0, "estado": "Completada", "cobertura": "cubierta"},
    ]
    k = eventos.kanban(lista)
    assert [t["tarea"] for t in k["columnas"]["pendiente"]] == ["A"]
    assert [t["tarea"] for t in k["columnas"]["en_curso"]] == ["B"]
    assert k["columnas"]["completada"][0]["kanban_por"] == "estado"
    assert "Mixto" in k["criterio"]


def test_asistentes_inconsistencias():
    from services import eventos

    ds = FakeDS({
        "asistencia": [
            {"apellido": "Pérez", "nombre": "Ana", "area": "X", "estado": "Confirmado", "acompanantes": 0, "fecha_respuesta": None},
            {"apellido": "Gómez", "nombre": "Luis", "area": "", "estado": "Pendiente", "acompanantes": 1, "fecha_respuesta": "2026-11-01"},
            {"apellido": "Gómez", "nombre": "Luis", "area": "X", "estado": "Rarísimo", "acompanantes": 0, "fecha_respuesta": None},
        ],
        "resumen_evento": [],
    })
    d = eventos.asistentes(ds)
    tipos = {i["tipo"] for i in d["inconsistencias"]}
    assert {"Confirmado sin fecha de respuesta", "Pendiente con fecha de respuesta", "Acompañantes sin confirmar",
            "Sin área", "Estado no reconocido", "Posible duplicado"} <= tipos


def test_asistentes_fallback_confirmados():
    from services import eventos
    from services.datasource import DataResult

    ds = FakeDS({
        "asistencia": DataResult(available=False, missing="asado.vw_Asistencia: falta mapear"),
        "confirmados": [{"apellido": "Pérez", "nombre": "Carla", "area": "Prod", "acompanantes": 1, "preferencia_comida": None}],
        "resumen_evento": [],
    }, mode="sql")
    d = eventos.asistentes(ds)
    assert d["completo"] is False and d["fuente"] == "asado.vw_Confirmados"
    assert d["filas"][0]["personas"] == 2 and "vw_Asistencia" in d["aviso"]
    # sin columna de fecha no se acusa "confirmado sin fecha"
    assert not any(i["tipo"] == "Confirmado sin fecha de respuesta" for i in d["inconsistencias"])


def test_menu_cantidad_por_persona(make_app):
    app, _ = make_app()
    c = app.test_client()
    demo_login(c, "consulta")
    d = c.get("/api/menu").get_json()["data"]
    pp = d["personas"]
    carne = [p for m in d["momentos"] for p in m["productos"] if p["producto"] == "Asado de tira"][0]
    assert carne["por_persona"] == {"valor": round(5.5 * 1000 / pp), "unidad": "g"}
    assert [m["momento"] for m in d["momentos"]][:5] == ["Entrada", "Plato principal", "Acompañamientos", "Bebidas", "Postre"]
