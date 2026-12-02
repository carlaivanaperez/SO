"""Pruebas de API, autenticación, permisos, CSRF y modo demo."""
from conftest import csrf, demo_login, login

PAGES = ["/", "/asistentes", "/responsabilidades", "/menu", "/compras", "/gastos", "/cierre"]
GET_ENDPOINTS = [
    "resumen", "asistentes", "confirmados", "areas", "responsabilidades", "tareas", "alertas", "sin-tareas",
    "menu", "compras", "consumo", "gastos", "division", "cierre", "meta", "evento", "calculadora",
]


def test_requiere_autenticacion(make_app):
    app, _ = make_app()
    c = app.test_client()
    for ep in GET_ENDPOINTS:
        r = c.get(f"/api/{ep}")
        assert r.status_code == 401, ep
        assert r.get_json()["ok"] is False
    assert c.get("/").status_code == 302  # redirige al login
    assert c.get("/api/health").status_code == 200  # salud mínima pública


def test_todos_los_endpoints_y_paginas_demo(make_app):
    app, _ = make_app()
    c = app.test_client()
    demo_login(c, "admin")
    for ep in GET_ENDPOINTS:
        r = c.get(f"/api/{ep}")
        body = r.get_json()
        assert r.status_code == 200, ep
        assert body["ok"] is True and body["meta"]["modo"] == "demo" and "data" in body, ep
    for p in PAGES:
        r = c.get(p)
        assert r.status_code == 200, p
        assert "MODO DEMOSTRACIÓN" in r.get_data(as_text=True)


def test_resumen_kpis_demo(make_app):
    app, _ = make_app()
    c = app.test_client()
    demo_login(c, "consulta")
    d = c.get("/api/resumen").get_json()["data"]
    k = d["kpis"]
    assert k["confirmados"] == 26
    assert k["invitados"] == k["confirmados"] + k["pendientes"] + k["no_asisten"]
    assert k["areas"] == 14
    assert k["tareas_cubiertas"] + k["tareas_pendientes"] == k["tareas_total"]
    assert k["pct_confirmacion"] == round(26 * 100 / k["invitados"], 1)
    assert k["costo_por_persona"] == round(k["gasto_real"] / k["personas"], 2)
    assert sum(a["confirmados"] for a in d["areas"]) == 26


def test_login_local_y_errores(make_app):
    app, users = make_app(APP_DEMO_MODE="false", DB_SERVER="srv", DB_DATABASE="db")
    users.upsert("jperez", rol="organizador", nombre="Juan", password="Asado2026Seguro")
    c = app.test_client()
    assert login(c, "jperez", "incorrecta").status_code == 401
    r = login(c, "JPEREZ", "Asado2026Seguro")  # usuario sin distinguir mayúsculas
    assert r.status_code == 302
    meta = c.get("/api/meta").get_json()["data"]
    assert meta["usuario"]["rol"] == "organizador"
    assert "exportar" in meta["usuario"]["permisos"]


def test_bloqueo_por_intentos(make_app):
    app, users = make_app(APP_DEMO_MODE="false", DB_SERVER="srv", DB_DATABASE="db")
    users.upsert("ana", rol="consulta", password="Asado2026Seguro")
    c = app.test_client()
    for _ in range(5):
        login(c, "ana", "mal")
    r = login(c, "ana", "Asado2026Seguro")
    assert r.status_code == 401
    assert "Demasiados intentos" in r.get_data(as_text=True)


def test_login_demo_deshabilitado_en_produccion(make_app):
    app, _ = make_app(APP_DEMO_MODE="false", DB_SERVER="srv", DB_DATABASE="db")
    c = app.test_client()
    demo_login(c, "admin")
    assert c.get("/api/meta").status_code == 401


def test_usuario_desactivado_pierde_acceso(make_app):
    app, users = make_app(APP_DEMO_MODE="false", DB_SERVER="srv", DB_DATABASE="db")
    users.upsert("ana", rol="consulta", password="Asado2026Seguro")
    c = app.test_client()
    login(c, "ana", "Asado2026Seguro")
    assert c.get("/api/meta").status_code == 200
    users.set_active("ana", False)
    assert c.get("/api/meta").status_code == 401


def test_permisos_consulta(make_app):
    app, _ = make_app()
    c = app.test_client()
    demo_login(c, "consulta")
    assert c.get("/api/division").status_code == 403
    assert c.get("/api/cierre").status_code == 403
    assert c.get("/cierre").status_code == 403
    g = c.get("/api/gastos").get_json()["data"]
    assert g["filas"] == [] and g["detalle_restringido"] is True  # sin gastos individuales
    assert g["total"] is not None  # pero sí el total agregado
    r = c.post("/api/auditoria/exportacion", json={"dataset": "x"}, headers={"X-CSRF-Token": csrf(c)})
    assert r.status_code == 403
    h = c.get("/api/health").get_json()
    assert "mapeos" not in h  # detalle técnico solo para admin


def test_health_admin_detalle(make_app):
    app, _ = make_app()
    c = app.test_client()
    demo_login(c, "admin")
    h = c.get("/api/health").get_json()
    assert h["db"] == "demo" and "mapeos" in h


def test_csrf_obligatorio(make_app):
    app, _ = make_app(APP_READ_ONLY="false")
    c = app.test_client()
    demo_login(c, "organizador")
    body = {"fecha": "2026-12-02", "categoria": "Carne", "concepto": "x", "importe": "100"}
    assert c.post("/api/gastos", json=body).status_code == 400
    assert c.post("/api/gastos", json=body, headers={"X-CSRF-Token": "falso"}).status_code == 400
    r = c.post("/api/gastos", json=body, headers={"X-CSRF-Token": csrf(c), "Origin": "http://otro-sitio.example"})
    assert r.status_code == 400


def test_escritura_deshabilitada_por_defecto(make_app):
    app, _ = make_app()  # APP_READ_ONLY=true
    c = app.test_client()
    demo_login(c, "admin")
    body = {"fecha": "2026-12-02", "categoria": "Carne", "concepto": "Asado", "importe": "1000"}
    r = c.post("/api/gastos", json=body, headers={"X-CSRF-Token": csrf(c)})
    assert r.status_code == 403
    assert r.get_json()["error"]["codigo"] == "ESCRITURA_DESHABILITADA"


def test_escritura_productiva_sin_mapeo_rechazada(make_app):
    app, users = make_app(APP_DEMO_MODE="false", APP_READ_ONLY="false", DB_SERVER="srv", DB_DATABASE="db")
    users.upsert("org", rol="organizador", password="Asado2026Seguro")
    c = app.test_client()
    login(c, "org", "Asado2026Seguro")
    body = {"fecha": "2026-12-02", "categoria": "Carne", "concepto": "Asado", "importe": "1000"}
    r = c.post("/api/gastos", json=body, headers={"X-CSRF-Token": csrf(c)})
    assert r.status_code == 403  # WRITE_OPERATIONS sin configurar: no se inventan tablas


def test_escritura_demo_validacion_y_alta(make_app):
    app, _ = make_app(APP_READ_ONLY="false")
    c = app.test_client()
    demo_login(c, "organizador")
    h = {"X-CSRF-Token": csrf(c)}
    bad = c.post("/api/gastos", json={"fecha": "x", "categoria": "Inventada", "concepto": "", "importe": "-5"}, headers=h)
    assert bad.status_code == 422
    assert set(bad.get_json()["error"]["campos"]) >= {"fecha", "categoria", "concepto", "importe"}
    antes = c.get("/api/gastos").get_json()["data"]["total"]
    ok = c.post("/api/gastos", json={"fecha": "2026-12-03", "categoria": "Bebidas", "concepto": "Hielo", "importe": "12.345,50"}, headers=h)
    assert ok.status_code == 201
    despues = c.get("/api/gastos").get_json()["data"]["total"]
    assert round(despues - antes, 2) == 12345.50
    # consulta no puede escribir
    c2 = app.test_client()
    demo_login(c2, "consulta")
    assert c2.post("/api/gastos", json={}, headers={"X-CSRF-Token": csrf(c2)}).status_code == 403


def test_pago_cuota_impacta_division(make_app):
    app, _ = make_app(APP_READ_ONLY="false")
    c = app.test_client()
    demo_login(c, "admin")
    div = c.get("/api/division").get_json()["data"]
    persona = next(f for f in div["filas"] if f["estado_clave"] == "no_pago")
    r = c.post("/api/pagos", json={"persona": persona["persona"], "tipo": "cuota", "fecha": "2026-12-03", "importe": str(persona["cuota"])},
               headers={"X-CSRF-Token": csrf(c)})
    assert r.status_code == 201
    div2 = c.get("/api/division").get_json()["data"]
    fila = next(f for f in div2["filas"] if f["persona"] == persona["persona"])
    assert fila["estado_clave"] == "pagado"
    assert div2["totales"]["recaudado"] == round(div["totales"]["recaudado"] + persona["cuota"], 2)
    tipo_invalido = c.post("/api/pagos", json={"persona": "x", "tipo": "adelanto", "fecha": "2026-12-03", "importe": "10"}, headers={"X-CSRF-Token": csrf(c)})
    assert tipo_invalido.status_code == 422  # los adelantos van como gasto, no como pago


def test_cabeceras_de_seguridad_y_sin_cors(make_app):
    app, _ = make_app()
    c = app.test_client()
    r = c.get("/login", headers={"Origin": "http://evil.example"})
    assert "Access-Control-Allow-Origin" not in r.headers
    assert "default-src 'self'" in r.headers["Content-Security-Policy"]
    assert r.headers["X-Frame-Options"] == "DENY"
    demo_login(c, "consulta")
    assert c.get("/api/resumen").headers["Cache-Control"] == "no-store"


def test_redireccion_abierta_bloqueada(make_app):
    app, _ = make_app()
    c = app.test_client()
    c.get("/login")
    r = c.post("/login?next=//evil.example/x", data={"demo_rol": "consulta", "csrf_token": csrf(c)})
    assert r.headers["Location"] == "/"


def test_auditoria_registra_exportacion(make_app, tmp_path):
    import logging

    app, _ = make_app()
    c = app.test_client()
    demo_login(c, "organizador")
    records = []
    handler = logging.Handler()
    handler.emit = lambda rec: records.append(rec.getMessage())
    logging.getLogger("asado.audit").addHandler(handler)
    try:
        r = c.post("/api/auditoria/exportacion", json={"dataset": "asistentes", "filas": 12}, headers={"X-CSRF-Token": csrf(c)})
    finally:
        logging.getLogger("asado.audit").removeHandler(handler)
    assert r.status_code == 200
    assert any('"exportacion"' in m and '"filas": 12' in m for m in records)


def test_modo_proxy_solo_desde_ip_confiable(make_app):
    app, users = make_app(APP_DEMO_MODE="false", DB_SERVER="srv", DB_DATABASE="db", AUTH_MODE="proxy",
                          AUTH_TRUSTED_PROXIES="10.0.0.5", AUTH_PROXY_HEADER="X-Remote-User")
    users.upsert("jperez", rol="consulta", nombre="Juan")
    c = app.test_client()
    h = {"X-Remote-User": "BANCO\\jperez"}
    # encabezado desde una IP NO autorizada: se ignora
    assert c.get("/api/meta", headers=h, environ_base={"REMOTE_ADDR": "10.0.0.99"}).status_code == 401
    # desde el proxy autorizado: entra con el perfil del alta
    r = c.get("/api/meta", headers=h, environ_base={"REMOTE_ADDR": "10.0.0.5"})
    assert r.status_code == 200 and r.get_json()["data"]["usuario"]["rol"] == "consulta"
    # usuario autenticado por el proxy pero sin alta en el tablero: sin acceso
    assert c.get("/api/meta", headers={"X-Remote-User": "otro"}, environ_base={"REMOTE_ADDR": "10.0.0.5"}).status_code == 401
