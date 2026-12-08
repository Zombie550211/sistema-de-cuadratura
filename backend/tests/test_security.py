"""Arreglos del análisis de seguridad del 2026-12-08."""

ATTLOG = b"   26\t2026-11-03 08:01:00\t1\t4\t1\t0\n"


def _upload(client, **headers):
    return client.post(
        "/api/attendance/imports",
        files={"file": ("BINH221860214_attlog.dat", ATTLOG, "application/octet-stream")},
        headers=headers,
    )


def test_csrf_rechaza_escrituras_de_otro_sitio(login):
    """Un formulario multipart desde otro x-x-x-x.sslip.io no debe poder usar la sesión."""
    client = login("rrhh")
    r = _upload(client, Origin="https://1-2-3-4.sslip.io")
    assert r.status_code == 403 and "no viene de este sitio" in r.json()["detail"]
    assert _upload(client, Origin="null").status_code == 403
    # Sin Origin pero con Referer de otro sitio: también se rechaza.
    assert _upload(client, Referer="https://evil.sslip.io/pagina").status_code == 403
    # Mismo sitio: pasa (lo que responda después depende del archivo, no del freno).
    assert _upload(client, Origin="http://testserver").status_code != 403
    # Sin Origin ni Referer (sistemas como el CRM): pasa.
    assert _upload(client).status_code != 403


def test_csrf_no_afecta_lecturas(login):
    client = login("rrhh")
    r = client.get("/api/auth/me", headers={"Origin": "https://evil.sslip.io"})
    assert r.status_code == 200


def test_logout_invalida_el_token_aunque_no_haya_vencido(login):
    from app.core.security import COOKIE_NAME

    client = login("admin")
    robado = client.cookies.get(COOKIE_NAME)
    assert client.post("/api/auth/logout").status_code == 204
    client.cookies.set(COOKIE_NAME, robado)
    assert client.get("/api/auth/me").status_code == 401


def test_cambio_de_contrasena_cierra_las_sesiones(login, db):
    from app.core.security import COOKIE_NAME, hash_password
    from app.models import Role, User

    admin = login("admin")
    otro = User(username="u_otro", full_name="Otro", password_hash=hash_password("secreto123"), role=Role.rrhh)
    db.add(otro)
    db.commit()
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c2:
        assert c2.post("/api/auth/login", json={"username": "u_otro", "password": "secreto123"}).status_code == 200
        token = c2.cookies.get(COOKIE_NAME)
        assert admin.patch(f"/api/users/{otro.id}", json={"password": "nueva-clave-1"}).status_code == 200
        c2.cookies.set(COOKIE_NAME, token)
        assert c2.get("/api/auth/me").status_code == 401
        # Con la contraseña nueva vuelve a entrar.
        c2.cookies.clear()
        assert c2.post("/api/auth/login", json={"username": "u_otro", "password": "nueva-clave-1"}).status_code == 200
        assert c2.get("/api/auth/me").status_code == 200
    db.expire_all()
    assert db.get(User, otro.id).token_version == 1


def test_token_viejo_sin_version_sigue_valiendo(login, db):
    """Los tokens emitidos antes del cambio no traen "ver": valen como versión 0 hasta que venzan."""
    from datetime import UTC, datetime, timedelta

    import jwt

    from app.core.config import get_settings
    from app.core.security import ALGORITHM, COOKIE_NAME
    from app.models import User

    client = login("admin")
    user = db.query(User).filter_by(username="u_admin").one()
    now = datetime.now(UTC)
    viejo = jwt.encode({"sub": str(user.id), "iat": now, "exp": now + timedelta(hours=1)}, get_settings().secret_key, algorithm=ALGORITHM)
    client.cookies.set(COOKIE_NAME, viejo)
    assert client.get("/api/auth/me").status_code == 200


def test_contrasena_de_mas_de_72_bytes_da_422_no_500(login):
    admin = login("admin")
    larga = "ñ" * 40  # 40 letras, 80 bytes
    r = admin.post("/api/users", json={"username": "largo", "full_name": "L", "password": larga, "role": "rrhh"})
    assert r.status_code == 422 and "72 bytes" in r.text
    r = admin.post("/api/users", json={"username": "largo", "full_name": "L", "password": "a" * 72, "role": "rrhh"})
    assert r.status_code == 201


def test_login_guard_olvida_ips_y_cuentas_viejas(monkeypatch):
    from app.core import login_guard as g

    g._reset()
    reloj = [1_000_000.0]
    monkeypatch.setattr(g.time, "time", lambda: reloj[0])
    for i in range(500):
        g.registra_ip(f"10.0.{i // 256}.{i % 256}")
        g.registra_fallo_cuenta(f"usuario{i}")
    assert len(g._ip_hits) == 500 and len(g._acc_fallos) == 500
    reloj[0] += 2 * 60 * 60  # dos horas después
    g.ip_bloqueada("1.1.1.1")  # cualquier consulta dispara la limpieza
    assert g._ip_hits == {} and g._acc_fallos == {}
    g._reset()
