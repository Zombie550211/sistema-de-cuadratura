"""Record laboral: todo lo del empleado desde su primer día hasta la baja (o hasta hoy).

Junta en un solo lugar lo que el sistema ya guarda: periodos de alta, baja y reingreso; historial
de huellas; cada día con horario, ausencia, marcas, llegada tarde y «no se presentó»;
compensatorios (ganados, tomados, pagados, ajustes, aplicados a tardanzas); vacaciones; cambios de
la ficha (auditoría) y constancias emitidas. Las cifras salen de los mismos servicios que usan
Marcaciones y Compensatorios, para que el record diga lo mismo que esas pantallas.
"""
from __future__ import annotations

from collections import Counter
from datetime import date, datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import (
    AuditLog,
    Device,
    Employee,
    Punch,
    SalaryCertificate,
    ShiftAssignment,
    ShiftDayOff,
    User,
    VacationPeriod,
)
from app.services.attendance_day import employee_days
from app.services.compensatory import compensatory_status
from app.services.huellas import historial, hoy
from app.services.lateness import lateness

AUSENCIAS = {
    "libre": "Día libre",
    "vacacion": "Vacación",
    "compensatorio": "Compensatorio",
    "incapacidad": "Incapacidad",
    "suspendido": "Suspendido",
    "baja": "Baja",
}
CAMPOS = {
    "status": "Estado", "position": "Cargo", "department_id": "Equipo", "area": "Área",
    "base_salary": "Salario", "hire_date": "Fecha de ingreso", "termination_date": "Fecha de baja",
    "termination_note": "Motivo de baja", "huella": "Huella", "badge_number": "ID de reloj",
    "fingerprints": "Huellas (planilla)", "pay_frequency": "Frecuencia de pago", "payroll_date": "Ingreso a planilla",
    "first_name": "Nombres", "last_name": "Apellidos", "dui": "DUI", "phone": "Teléfono", "email": "Correo",
}


def _hm(dt: datetime | None, tz) -> str | None:
    return dt.astimezone(tz).strftime("%H:%M") if dt else None


def _estado(valor: str | None) -> str | None:
    return (valor or "").replace("EmployeeStatus.", "") or None


def record_laboral(db: Session, employee: Employee) -> dict:
    tz = get_settings().tz
    hoy_ = hoy()

    # Rango: desde el ingreso (o el primer dato que tenga) hasta la baja o hoy.
    primeros = [
        employee.hire_date,
        db.scalar(select(func.min(ShiftAssignment.work_date)).where(ShiftAssignment.employee_id == employee.id)),
        db.scalar(select(func.min(ShiftDayOff.work_date)).where(ShiftDayOff.employee_id == employee.id)),
    ]
    primera_marca = db.scalar(select(func.min(Punch.punched_at)).where(Punch.employee_id == employee.id))
    if primera_marca:
        primeros.append(primera_marca.astimezone(tz).date())
    desde = min([d for d in primeros if d] or [hoy_])
    hasta = min(employee.termination_date or hoy_, hoy_) if employee.status.value == "inactivo" else hoy_
    hasta = max(hasta, desde)

    # --- Periodos: alta, bajas y reingresos (de la auditoría) ---
    periodos = [{"fecha": (employee.hire_date or desde).isoformat(), "tipo": "alta", "detalle": "Ingreso"}]
    for creado, det, usuario in db.execute(
        select(AuditLog.created_at, AuditLog.details, User.full_name)
        .outerjoin(User, User.id == AuditLog.user_id)
        .where(AuditLog.entity == "employee", AuditLog.entity_id == str(employee.id))
        .order_by(AuditLog.created_at)
    ):
        cambio = (det or {}).get("status") if isinstance(det, dict) else None
        if not cambio:
            continue
        nuevo = _estado(cambio.get("despues"))
        fecha = creado.astimezone(tz).date()
        if nuevo == "inactivo":
            fin = (det.get("termination_date") or {}).get("despues")
            periodos.append({"fecha": fin if fin and fin != "None" else fecha.isoformat(), "tipo": "baja",
                             "detalle": (det.get("termination_note") or {}).get("despues") or employee.termination_note or "Baja",
                             "por": usuario})
        elif nuevo == "activo":
            periodos.append({"fecha": fecha.isoformat(), "tipo": "reingreso", "detalle": "Reactivado", "por": usuario})
    if employee.status.value == "inactivo" and not any(p["tipo"] == "baja" for p in periodos):
        periodos.append({"fecha": (employee.termination_date or hasta).isoformat(), "tipo": "baja",
                         "detalle": employee.termination_note or "Baja"})
    if employee.status.value == "inactivo" and not employee.termination_date:
        # Sin fecha de baja en la ficha: el record termina en la última baja registrada.
        ultima = max((p["fecha"] for p in periodos if p["tipo"] == "baja"), default=None)
        if ultima:
            hasta = max(desde, min(hoy_, date.fromisoformat(ultima)))

    # --- Día a día: horario, ausencia, marcas, tardanza, no se presentó ---
    local_de = dict(db.execute(select(Device.id, Device.fingerprint_key)).tuples().all())
    tarde = {d.date: d for d in lateness(db, desde, hasta, employee_id=employee.id)}
    dias, cuenta = [], Counter()
    minutos_tarde = 0
    for d in employee_days(db, employee.id, desde, hasta):
        marcas = d.valid_punches
        if not (d.shift or d.day_off or marcas):
            continue
        lt = tarde.get(d.date)
        no_se_presento = bool(d.shift and not marcas and not d.day_off and d.date < hoy_)
        fila = {
            "fecha": d.date.isoformat(),
            "horario": f"{_hm(d.shift.start_at, tz)} – {_hm(d.shift.end_at, tz)}" if d.shift else None,
            "origen_horario": d.shift.source if d.shift else None,
            "ausencia": AUSENCIAS.get(d.day_off.kind, d.day_off.kind) if d.day_off else None,
            "nota": (d.day_off.notes if d.day_off else None) or (d.shift.notes if d.shift else None),
            "marcas": [
                {"hora": _hm(p.punched_at, tz), "local": local_de.get(p.device_id),
                 "manual": p.manual_reason, "corregida": bool(p.original_punched_at)}
                for p in marcas
            ],
            "entrada": _hm(marcas[0].punched_at, tz) if marcas else None,
            "salida": _hm(marcas[-1].punched_at, tz) if len(marcas) > 1 else None,
            "tarde_minutos": lt.late_minutes if lt and lt.late_minutes > 0 else 0,
            "no_se_presento": no_se_presento,
        }
        dias.append(fila)
        cuenta["con_horario"] += bool(d.shift)
        cuenta["marcados"] += bool(marcas)
        cuenta["tarde"] += fila["tarde_minutos"] > 0
        cuenta["no_se_presento"] += no_se_presento
        if d.day_off:
            cuenta[f"ausencia_{d.day_off.kind}"] += 1
        minutos_tarde += fila["tarde_minutos"]

    # --- Compensatorios ---
    comp = compensatory_status(db, [employee], hoy_)
    c = comp[0] if comp else None
    compensatorios = []
    if c:
        estado = {h.id: "pagado" for h in c.paid} | {h.id: "ajuste de saldo" for h in c.adjusted}
        estado |= {h.id: f"aplicado a tardanza ({m} min, {dia:%d/%m/%Y})" for h, m, dia in c.late_applied}
        estado |= {h.id: "disponible" for h in c.available}
        for h in c.earned:
            compensatorios.append({"fecha": h.day.isoformat(), "asueto": h.name, "estado": estado.get(h.id, "tomado")})
    tomados = [
        {"fecha": d.work_date.isoformat(), "nota": d.notes}
        for d in db.scalars(select(ShiftDayOff).where(
            ShiftDayOff.employee_id == employee.id, ShiftDayOff.kind == "compensatorio").order_by(ShiftDayOff.work_date))
    ]
    # Compensatorios de 4 h (medio día): el turno se trabajó a medias.
    tomados += [
        {"fecha": hd.work_date.isoformat(),
         "nota": " · ".join(filter(None, [
             f"4 h ({'primeras' if hd.part == 'entrada' else 'últimas'} 4 h del turno) del asueto {hd.earned_date:%d/%m/%Y}", hd.notes]))}
        for hd in (c.half_days if c else [])
    ]
    tomados.sort(key=lambda t: t["fecha"])

    # --- Vacaciones ---
    vacaciones = [
        {"periodo": v.period_start.isoformat(), "dias_trabajados": v.worked_days, "liquidado": v.settled, "nota": v.notes}
        for v in db.scalars(select(VacationPeriod).where(VacationPeriod.employee_id == employee.id).order_by(VacationPeriod.period_start))
    ]

    # --- Cambios en la ficha (auditoría) ---
    cambios = []
    for creado, accion, det, usuario in db.execute(
        select(AuditLog.created_at, AuditLog.action, AuditLog.details, User.full_name)
        .outerjoin(User, User.id == AuditLog.user_id)
        .where(AuditLog.entity == "employee", AuditLog.entity_id == str(employee.id))
        .order_by(AuditLog.created_at)
    ):
        partes = []
        if isinstance(det, dict):
            for campo, v in det.items():
                if isinstance(v, dict) and "despues" in v:
                    antes, despues = _estado(str(v.get("antes"))), _estado(str(v.get("despues")))
                    partes.append(f"{CAMPOS.get(campo, campo)}: {antes if antes != 'None' else '—'} → {despues if despues != 'None' else '—'}")
        cambios.append({"fecha": creado.astimezone(tz).strftime("%Y-%m-%d %H:%M"), "accion": accion,
                        "detalle": "; ".join(partes) or None, "por": usuario})

    constancias = [
        {"fecha": s.issue_date.isoformat(), "tipo": s.template, "salario": str(s.salary)}
        for s in db.scalars(select(SalaryCertificate).where(SalaryCertificate.employee_id == employee.id).order_by(SalaryCertificate.issue_date))
    ]

    return {
        "empleado": {
            "id": employee.id, "nombre": employee.full_name, "user_code": employee.user_code,
            "cargo": employee.position, "area": employee.area,
            "equipo": employee.department.name if employee.department else None,
            "estado": employee.status.value, "ingreso": employee.hire_date.isoformat() if employee.hire_date else None,
            "baja": employee.termination_date.isoformat() if employee.termination_date else None,
            "motivo_baja": employee.termination_note, "dui": employee.dui,
            "huella": employee.huella, "huella_local": employee.huella_local,
        },
        "desde": desde.isoformat(),
        "hasta": hasta.isoformat(),
        "resumen": {
            "dias_con_horario": cuenta["con_horario"],
            "dias_marcados": cuenta["marcados"],
            "dias_tarde": cuenta["tarde"],
            "minutos_tarde": minutos_tarde,
            "no_se_presento": cuenta["no_se_presento"],
            "incapacidad": cuenta["ausencia_incapacidad"],
            "vacacion": cuenta["ausencia_vacacion"],
            "compensatorio": cuenta["ausencia_compensatorio"],
            "libre": cuenta["ausencia_libre"],
            "suspendido": cuenta["ausencia_suspendido"],
            "compensatorios_ganados": len(c.earned) if c else 0,
            "compensatorios_saldo": c.balance if c else 0,
        },
        "periodos": sorted(periodos, key=lambda p: p["fecha"]),
        "huellas": [
            {"local": h.local, "numero": h.numero, "desde": h.desde.isoformat(),
             "hasta": h.hasta.isoformat() if h.hasta else None, "motivo": h.motivo}
            for h in historial(db, employee.id)
        ],
        "dias": dias,
        "compensatorios": compensatorios,
        "compensatorios_tomados": tomados,
        "vacaciones": vacaciones,
        "cambios": cambios,
        "constancias": constancias,
    }
