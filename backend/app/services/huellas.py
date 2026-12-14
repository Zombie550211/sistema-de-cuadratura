"""Huella asignada: qué marcas del reloj son de cada empleado.

Regla: una marca del reloj es del empleado que, ese día, tenía asignada la huella de ese local
(Device.fingerprint_key) con ese número. Nada más cuenta: ni las otras huellas que el empleado
tenga registradas en otros locales (Employee.fingerprints) ni el ID de reloj general. Así, si el
empleado tiene asignado LA17, sus marcas en LB8 no se le cuentan.

Cada asignación tiene fechas (HuellaAsignacion). Al pasar a inactivo se cierra: la huella queda
pasiva y quien reciba después ese mismo número en ese local no se mezcla con él. Al reactivar o
cambiar la huella se abre un periodo nuevo; los anteriores quedan como historial.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta

from sqlalchemy import Integer, case, cast, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Device, Employee, EmployeeStatus, HuellaAsignacion, Punch

INICIO = date(2000, 1, 1)  # «desde siempre» para la primera huella de alguien sin fecha de ingreso


class HuellaOcupada(ValueError):
    """El local y número ya están asignados (vigentes) a otra persona."""


def hoy() -> date:
    return datetime.now(get_settings().tz).date()


def normalizar(numero: str | None) -> str | None:
    """'0026' y '26' son la misma huella en el reloj."""
    numero = (numero or "").strip()
    return (numero.lstrip("0") or "0") if numero else None


def vigente(db: Session, employee_id: int) -> HuellaAsignacion | None:
    return db.scalar(
        select(HuellaAsignacion).where(HuellaAsignacion.employee_id == employee_id, HuellaAsignacion.hasta.is_(None))
    )


def historial(db: Session, employee_id: int) -> list[HuellaAsignacion]:
    return list(db.scalars(
        select(HuellaAsignacion).where(HuellaAsignacion.employee_id == employee_id).order_by(HuellaAsignacion.desde)
    ))


def _ocupante(db: Session, local: str, numero: str, employee_id: int) -> HuellaAsignacion | None:
    return db.scalar(select(HuellaAsignacion).where(
        HuellaAsignacion.local == local, HuellaAsignacion.numero == numero,
        HuellaAsignacion.hasta.is_(None), HuellaAsignacion.employee_id != employee_id,
    ))


def _primer_dia(db: Session, employee: Employee, local: str, numero: str) -> date:
    """Desde cuándo cuenta la primera huella de un empleado: su ingreso (o «siempre»), pero nunca
    antes de que terminara el último que tuvo ese mismo local y número."""
    desde = employee.hire_date or INICIO
    ultimo = db.scalar(select(HuellaAsignacion.hasta).where(
        HuellaAsignacion.local == local, HuellaAsignacion.numero == numero,
        HuellaAsignacion.employee_id != employee.id, HuellaAsignacion.hasta.is_not(None),
    ).order_by(HuellaAsignacion.hasta.desc()).limit(1))
    return max(desde, ultimo + timedelta(days=1)) if ultimo else desde


def establecer(db: Session, employee: Employee, local: str | None, numero: str | None,
               user_id: int | None = None, motivo: str | None = None, desde: date | None = None) -> bool:
    """Asigna (o quita) la huella del perfil. Devuelve True si cambió algo.

    - Primera huella del empleado: cuenta desde su ingreso, para que sus marcas pasadas se vean.
    - Cambio de huella: la anterior se cierra ayer y la nueva cuenta desde hoy.
    - Si la huella está vigente en otra persona activa se rechaza (HuellaOcupada)."""
    local = (local or "").strip() or None
    numero = normalizar(numero)
    if bool(local) != bool(numero):
        raise ValueError("Indique la huella y el local juntos (o deje los dos vacíos)")
    actual = vigente(db, employee.id)
    if actual and (actual.local, actual.numero) == (local, numero):
        employee.huella, employee.huella_local = numero, local
        return False
    if local and employee.status == EmployeeStatus.activo:
        otro = _ocupante(db, local, numero, employee.id)
        if otro:
            raise HuellaOcupada(f"La huella {numero} de {local} ya está asignada a {otro.employee.full_name}")

    dia = desde or hoy()
    if actual:
        if actual.desde >= dia:
            # Se corrige el mismo día en que se asignó: se reemplaza, no hace falta historial.
            db.delete(actual)
        else:
            actual.hasta = dia - timedelta(days=1)
        db.flush()
    elif local and desde is None and not historial(db, employee.id):
        dia = _primer_dia(db, employee, local, numero)

    employee.huella, employee.huella_local = numero, local
    if local and employee.status == EmployeeStatus.activo:
        db.add(HuellaAsignacion(employee_id=employee.id, local=local, numero=numero, desde=dia,
                                motivo=motivo, created_by_id=user_id))
    db.flush()
    return True


def corregir(db: Session, employee: Employee, local: str | None, numero: str | None,
             user_id: int | None = None) -> None:
    """«Esta siempre fue su huella»: corrige una huella mal asignada (p. ej. la carga inicial eligió
    otro local) en vez de cambiarla desde hoy. Reemplaza todo el historial del empleado por un solo
    periodo con esta huella, desde el inicio de su primer periodo (o su ingreso), sin pisar a quien
    la tuvo antes. Después hay que recalcular las marcas (asignar_marcas)."""
    local = (local or "").strip() or None
    numero = normalizar(numero)
    if not (local and numero):
        raise ValueError("Para corregir la huella indique el número y el local")
    if employee.status != EmployeeStatus.activo:
        raise ValueError("Solo se corrige la huella de un empleado activo")
    otro = _ocupante(db, local, numero, employee.id)
    if otro:
        raise HuellaOcupada(f"La huella {numero} de {local} ya está asignada a {otro.employee.full_name}")
    anteriores = historial(db, employee.id)
    desde = min([a.desde for a in anteriores], default=None) or employee.hire_date or INICIO
    # Nunca antes de que terminara el último que tuvo ese mismo local y número.
    ultimo = db.scalar(select(HuellaAsignacion.hasta).where(
        HuellaAsignacion.local == local, HuellaAsignacion.numero == numero,
        HuellaAsignacion.employee_id != employee.id, HuellaAsignacion.hasta.is_not(None),
    ).order_by(HuellaAsignacion.hasta.desc()).limit(1))
    if ultimo and ultimo >= desde:
        desde = ultimo + timedelta(days=1)
    for a in anteriores:
        db.delete(a)
    db.flush()
    employee.huella, employee.huella_local = numero, local
    db.add(HuellaAsignacion(employee_id=employee.id, local=local, numero=numero, desde=desde,
                            motivo="corrección: siempre fue su huella", created_by_id=user_id))
    db.flush()


def cerrar(db: Session, employee: Employee, dia: date | None = None) -> None:
    """Al pasar a inactivo: la huella queda pasiva (deja de contar desde el día siguiente a la baja)."""
    actual = vigente(db, employee.id)
    if actual:
        actual.hasta = max(actual.desde, dia or hoy())
        db.flush()


def reabrir(db: Session, employee: Employee, user_id: int | None = None) -> None:
    """Al reactivar: la huella del perfil vuelve a contar desde hoy (periodo nuevo)."""
    if not (employee.huella and employee.huella_local) or vigente(db, employee.id):
        return
    otro = _ocupante(db, employee.huella_local, employee.huella, employee.id)
    if otro:
        raise HuellaOcupada(
            f"La huella {employee.huella} de {employee.huella_local} ya está asignada a {otro.employee.full_name}: "
            "asígnele otra huella al reactivarlo"
        )
    db.add(HuellaAsignacion(employee_id=employee.id, local=employee.huella_local, numero=employee.huella,
                            desde=hoy(), motivo="reingreso", created_by_id=user_id))
    db.flush()


def asignar_marcas(db: Session, skip: set[tuple[int, str]] | None = None) -> int:
    """Recalcula de quién es cada marca del reloj según las huellas asignadas y sus fechas.
    Las marcas manuales («Sí se presentó», «Repuso horario») no se tocan: las pone RRHH.
    `skip`: pares (reloj, número) que se dejan sin dueño (el nombre del archivo no cuadró).
    Devuelve cuántas marcas cambiaron de dueño."""
    skip = skip or set()
    tz = get_settings().tz
    local_de = dict(db.execute(select(Device.id, Device.fingerprint_key)).tuples().all())
    periodos: dict[tuple[str, str], list[tuple[date, date, int]]] = {}
    for a in db.scalars(select(HuellaAsignacion)):
        periodos.setdefault((a.local, a.numero), []).append((a.desde, a.hasta or date.max, a.employee_id))

    cambios: dict[int, int | None] = {}
    rows = db.execute(
        select(Punch.id, Punch.device_id, Punch.badge, Punch.punched_at, Punch.employee_id)
        .where(Punch.import_batch_id.is_not(None))
    ).all()
    for pid, device_id, badge, at, actual in rows:
        dueno = None
        if (device_id, badge) not in skip:
            dia = at.astimezone(tz).date()
            for desde, hasta, emp in periodos.get((local_de.get(device_id) or "", normalizar(badge)), ()):
                if desde <= dia <= hasta:
                    dueno = emp
                    break
        if dueno != actual:
            cambios[pid] = dueno
    ids = list(cambios)
    for i in range(0, len(ids), 2000):
        lote = ids[i:i + 2000]
        # cast a entero: si en el lote todas las marcas quedan sin dueño (NULL), PostgreSQL toma
        # el CASE como texto y rechaza el UPDATE ("employee_id is integer but expression is text").
        db.execute(update(Punch).where(Punch.id.in_(lote)).values(
            employee_id=cast(case({pid: cambios[pid] for pid in lote}, value=Punch.id), Integer)
        ))
    return len(cambios)
