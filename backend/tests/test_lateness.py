"""Llegadas tarde: entrada vs. inicio del turno, con 15 min perdonados por quincena."""

from tests.test_api import _employee


def _shift(client, emp_id, day, start="08:00", end="17:00"):
    r = client.post("/api/schedules/assignments/bulk", json={
        "employee_ids": [emp_id], "date_from": day, "date_to": day,
        "weekdays": [0, 1, 2, 3, 4, 5, 6], "start_time": start, "end_time": end,
    })
    assert r.status_code == 200, r.text


def test_lateness_accumulates_per_quincena(login):
    client = login("rrhh")
    emp = _employee(client, badge_number="83")
    for day in ("2026-09-14", "2026-09-15", "2026-09-16", "2026-09-17", "2026-09-18"):
        _shift(client, emp["id"], day)
    attlog = (
        b"83\t2026-09-14 08:10:00\t1\t4\t1\t0\n"   # 10 min, 1.a quincena
        b"83\t2026-09-14 12:00:00\t1\t4\t1\t0\n"   # otra marca del día: no cuenta
        b"83\t2026-09-15 08:09:30\t1\t4\t1\t0\n"   # 9 min: acumula 19, cuentan 4
        b"83\t2026-09-16 08:12:00\t1\t4\t1\t0\n"   # 12 min, 2.a quincena: se reinicia
        b"83\t2026-09-17 07:55:00\t1\t4\t1\t0\n"   # llegó antes: 0
        b"83\t2026-09-18 08:05:00\t1\t4\t1\t0\n"   # 5 min: acumula 17, cuentan 2
    )
    r = client.post("/api/attendance/imports", files={"file": ("BINH221860214_attlog.dat", attlog, "text/plain")})
    assert r.status_code == 201, r.text

    rows = client.get("/api/attendance/lateness", params={"date_from": "2026-09-15", "date_to": "2026-09-18"}).json()
    got = {r["date"]: (r["late_minutes"], r["quincena_minutes"], r["counted_minutes"]) for r in rows}
    assert got == {
        "2026-09-15": (9, 19, 4),   # el 14 se cuenta aunque está fuera del rango pedido
        "2026-09-16": (12, 12, 0),
        "2026-09-17": (0, 12, 0),
        "2026-09-18": (5, 17, 2),
    }


def test_night_hours_from_seven_pm(login):
    """Nocturnidad: lo que el turno pasa de las 19:00; solo los días que marcó."""
    client = login("rrhh")
    emp = _employee(client, badge_number="84")
    _shift(client, emp["id"], "2026-09-14", "13:00", "21:00")  # 2 h
    _shift(client, emp["id"], "2026-09-15", "17:00", "21:00")  # 2 h
    _shift(client, emp["id"], "2026-09-16", "10:00", "19:00")  # termina a las 7: 0
    _shift(client, emp["id"], "2026-09-17", "13:00", "21:00")  # no marcó: 0
    attlog = (
        b"84\t2026-09-14 13:05:00\t1\t4\t1\t0\n"
        b"84\t2026-09-15 16:58:00\t1\t4\t1\t0\n"
        b"84\t2026-09-16 10:00:00\t1\t4\t1\t0\n"
    )
    r = client.post("/api/attendance/imports", files={"file": ("BINH221860214_attlog.dat", attlog, "text/plain")})
    assert r.status_code == 201, r.text

    rows = client.get("/api/attendance/lateness", params={"date_from": "2026-09-14", "date_to": "2026-09-17", "employee_id": emp["id"]}).json()
    assert {r["date"]: r["night_seconds"] for r in rows} == {
        "2026-09-14": 7200,
        "2026-09-15": 7200,
        "2026-09-16": 0,
        "2026-09-17": 0,
    }


def test_lateness_waiver_per_quincena(login):
    """RRHH puede decidir que a un empleado no se le apliquen las llegadas tarde de una quincena."""
    client = login("rrhh")
    emp = _employee(client, badge_number="85")
    _shift(client, emp["id"], "2026-09-16")
    attlog = b"85\t2026-09-16 08:20:00\t1\t4\t1\t0\n"  # 20 min tarde, 2.a quincena de septiembre
    assert client.post("/api/attendance/imports", files={"file": ("BINH221860214_attlog.dat", attlog, "text/plain")}).status_code == 201

    params = {"date_from": "2026-09-16", "date_to": "2026-09-16", "employee_id": emp["id"]}
    base = client.get("/api/attendance/lateness", params=params).json()
    assert base[0]["late_minutes"] == 20 and base[0]["counted_minutes"] == 5  # 20 - 15 perdonados

    # No aplicar las llegadas tarde de esa quincena: la tardanza del día pasa a 0.
    r = client.put("/api/attendance/lateness-waivers", json={"employee_id": emp["id"], "work_date": "2026-09-16", "apply": False})
    assert r.status_code == 200 and r.json() == {"employee_id": emp["id"], "quincena_start": "2026-09-16", "applied": False}
    assert client.get("/api/attendance/lateness-waivers", params=params).json() == [
        {"employee_id": emp["id"], "quincena_start": "2026-09-16", "applied": False}
    ]
    off = client.get("/api/attendance/lateness", params=params).json()
    assert off[0]["late_minutes"] == 0 and off[0]["late_seconds"] == 0 and off[0]["counted_minutes"] == 0

    # Volver a aplicar: la tardanza regresa.
    assert client.put("/api/attendance/lateness-waivers", json={"employee_id": emp["id"], "work_date": "2026-09-16", "apply": True}).status_code == 200
    assert client.get("/api/attendance/lateness-waivers", params=params).json() == []
    assert client.get("/api/attendance/lateness", params=params).json()[0]["late_minutes"] == 20


def test_vacation_day_applied_to_lateness(login):
    """«Aplica para llegadas tarde» en Vacaciones: el día elegido deja de estar pendiente y sus 8 h
    se restan de las llegadas tarde de su quincena (en orden de fecha, antes de lo perdonado)."""
    client = login("rrhh")
    emp = _employee(client, badge_number="86", hire_date="2024-01-10")
    for day in ("2026-09-16", "2026-09-17"):
        _shift(client, emp["id"], day)
    attlog = b"86\t2026-09-16 08:30:00\t1\t4\t1\t0\n86\t2026-09-17 08:40:00\t1\t4\t1\t0\n"
    assert client.post("/api/attendance/imports", files={"file": ("BINH221860214_attlog.dat", attlog, "text/plain")}).status_code == 201

    vac = next(v for v in client.get("/api/schedules/vacations").json() if v["employee_id"] == emp["id"])
    period = vac["periods"][-1]
    before = period["pending"]
    r = client.post(f"/api/schedules/vacations/{emp['id']}/late-credits", json={"period_start": period["start"], "work_date": "2026-09-20"})
    assert r.status_code == 204, r.text
    # El mismo día no se puede aplicar dos veces.
    assert client.post(f"/api/schedules/vacations/{emp['id']}/late-credits", json={"period_start": period["start"], "work_date": "2026-09-20"}).status_code == 409

    vac = next(v for v in client.get("/api/schedules/vacations").json() if v["employee_id"] == emp["id"])
    period = next(p for p in vac["periods"] if p["start"] == period["start"])
    assert period["pending"] == before - 1 and period["late_days"] == ["2026-09-20"]

    params = {"date_from": "2026-09-16", "date_to": "2026-09-17", "employee_id": emp["id"]}
    rows = {r["date"]: r for r in client.get("/api/attendance/lateness", params=params).json()}
    assert rows["2026-09-16"]["late_minutes"] == 0 and rows["2026-09-16"]["credited_seconds"] == 30 * 60
    assert rows["2026-09-17"]["late_minutes"] == 0 and rows["2026-09-17"]["credited_seconds"] == 40 * 60
    # Otra quincena no se toca.
    _shift(client, emp["id"], "2026-10-01")
    assert client.post("/api/attendance/imports", files={"file": ("BINH221860214_attlog.dat", b"86\t2026-10-01 08:20:00\t1\t4\t1\t0\n", "text/plain")}).status_code == 201
    oct1 = client.get("/api/attendance/lateness", params={"date_from": "2026-10-01", "date_to": "2026-10-01", "employee_id": emp["id"]}).json()[0]
    assert oct1["late_minutes"] == 20 and oct1["credited_seconds"] == 0

    # Deshacer: vuelve la tardanza y el día queda pendiente otra vez.
    assert client.delete(f"/api/schedules/vacations/{emp['id']}/late-credits/2026-09-20").status_code == 204
    rows = {r["date"]: r for r in client.get("/api/attendance/lateness", params=params).json()}
    assert rows["2026-09-16"]["late_minutes"] == 30


def test_compensatory_applied_to_lateness(login):
    """«Aplica para llegadas tarde» en Compensatorio: un «Otro» vale 8 h y baja el saldo."""
    client = login("rrhh")
    emp = _employee(client, badge_number="87", hire_date="2024-01-10")
    _shift(client, emp["id"], "2026-11-03")
    assert client.post("/api/attendance/imports", files={"file": ("BINH221860214_attlog.dat", b"87\t2026-11-03 09:00:00\t1\t4\t1\t0\n", "text/plain")}).status_code == 201
    r = client.post("/api/schedules/manual-compensatories", json={"employee_id": emp["id"], "earned_date": "2026-11-02", "note": "Ajuste"})
    assert r.status_code in (200, 201), r.text
    status = next(s for s in client.get("/api/schedules/compensatory").json() if s["employee_id"] == emp["id"])
    [pending] = [h for h in status["available"] if h["id"] < 0]
    saldo = status["balance"]

    r = client.post("/api/schedules/compensatory-payments", json={"employee_id": emp["id"], "holiday_id": pending["id"], "reason": "tardanza", "applied_date": "2026-11-05"})
    assert r.status_code == 204, r.text
    status = next(s for s in client.get("/api/schedules/compensatory").json() if s["employee_id"] == emp["id"])
    assert status["balance"] == saldo - 1
    assert status["late_applied"] == [{"holiday": pending, "minutes": 480, "applied_date": "2026-11-05"}]

    row = client.get("/api/attendance/lateness", params={"date_from": "2026-11-03", "date_to": "2026-11-03", "employee_id": emp["id"]}).json()[0]
    assert row["late_minutes"] == 0 and row["credited_seconds"] == 3600
