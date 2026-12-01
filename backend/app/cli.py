"""Utilidades de administración.

    python -m app.cli crear-admin <usuario> "<Nombre completo>"
    python -m app.cli importar-empleados <archivo.tsv> [--aplicar]   (código, nombre, cargo, fecha de ingreso; o el listado con columnas HUELLA)
    python -m app.cli reiniciar-compensatorios <saldo> [--aplicar]   (deja a todos los activos con ese saldo)
    python -m app.cli asignar-huellas [--aplicar]   (carga la huella asignada de cada empleado; una sola vez)
"""

import getpass
import sys

from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import Role, User
from app.services import audit
from app.services.employee_roster import apply_roster, match_roster, parse_roster


def crear_admin(username: str, full_name: str) -> None:
    password = getpass.getpass("Contraseña (mín. 8 caracteres): ")
    if len(password) < 8 or password != getpass.getpass("Repita la contraseña: "):
        sys.exit("Las contraseñas no coinciden o son muy cortas")
    with SessionLocal() as db:
        if db.scalar(select(User).where(User.username == username.lower())):
            sys.exit(f"El usuario '{username}' ya existe")
        db.add(
            User(
                username=username.lower(),
                full_name=full_name,
                password_hash=hash_password(password),
                role=Role.admin,
            )
        )
        db.commit()
    print(f"Administrador '{username}' creado")


def importar_empleados(path: str, apply: bool) -> None:
    with open(path, encoding="utf-8-sig") as fh:
        rows, errors = parse_roster(fh.read())
    for e in errors:
        print(f"Línea {e.line}: {e.message}\n    {e.text}")
    if errors:
        sys.exit(f"{len(errors)} líneas con errores: no se importó nada")
    with SessionLocal() as db:
        matches = match_roster(db, rows)
        for m in matches:
            if m.status != "sin_cambios":
                print(f"{m.status:11} {m.row.badge or '':7} {m.row.first_name} {m.row.last_name}" + (f" — {m.note}" if m.note else ""))
        result = apply_roster(db, matches)
        if not apply:
            db.rollback()
            print(f"\nVista previa ({result}). Repita con --aplicar para guardar.")
            return
        audit.record(db, None, "importar", "employee", None, {"archivo": path.rsplit("/", 1)[-1], **result})
        db.commit()
    print(f"\n{len(rows)} filas: {result['created']} creados, {result['updated']} actualizados, "
          f"{result['unchanged']} sin cambios, {result['skipped']} sin tocar por nombre ambiguo")


def reiniciar_compensatorios(saldo: int, apply: bool, conservar=None) -> None:
    """Deja el saldo de compensatorio de cada empleado activo en `saldo`. A quien le sobra, sus
    pendientes más viejos se dan de baja como «ajuste» (no como pagados); a quien le falta, se le
    suma un compensatorio manual con nota de ajuste. Sin --aplicar solo muestra lo que haría.
    `conservar` (fecha): ese asueto es el último en darse de baja, así queda como el saldo."""
    from datetime import datetime

    from app.core.config import get_settings
    from app.models import CompensatoryPayment, Employee, EmployeeStatus, ManualCompensatory
    from app.services.compensatory import compensatory_status

    today = datetime.now(get_settings().tz).date()
    nota = f"Ajuste de saldo (reinicio a {saldo:+d}, {today.strftime('%d/%m/%Y')})"
    with SessionLocal() as db:
        employees = list(db.scalars(select(Employee).where(Employee.status == EmployeeStatus.activo).order_by(Employee.first_name, Employee.last_name)))
        bajas = altas = sin_cambio = 0
        for s in compensatory_status(db, employees, today):
            e = next(x for x in employees if x.id == s.employee_id)
            # Un asueto con medio día (4 h) ya tomado no se da de baja: su otra mitad sigue en el
            # saldo. Se trabaja con días completos y la media jornada se mantiene aparte.
            enteros = [h for h in s.available if h not in s.half_used]
            balance = int(s.balance - 0.5 * len(s.half_used))
            if conservar:
                # Solo cuenta el asueto `conservar`: todo lo demás pendiente se da de baja.
                quitar = [h for h in enteros if h.day != conservar]
                if balance - len(quitar) > saldo:  # aun así sobra: quitar también ese
                    quitar = sorted(enteros, key=lambda h: (h.day == conservar, h.day))[: balance - saldo]
            else:
                quitar = sorted(enteros, key=lambda h: h.day)[: max(0, balance - saldo)]
            for h in quitar:
                db.add(CompensatoryPayment(employee_id=e.id, holiday_id=h.id, earned_date=h.day, reason="ajuste"))
            bajas += len(quitar)
            queda = balance - len(quitar)
            suma = max(0, saldo - queda)
            for _ in range(suma):
                db.add(ManualCompensatory(employee_id=e.id, earned_date=today, note=nota))
            altas += suma
            if not quitar and not suma:
                sin_cambio += 1
                continue
            conserva = ", ".join(f"{h.day:%d/%m}" for h in s.available if h not in quitar) or "-"
            baja = ", ".join(f"{h.day:%d/%m} {h.name}" for h in quitar) or "-"
            print(f"{e.full_name:45} {s.balance:+g} → {queda + suma + s.balance - int(s.balance):+g}  queda: {conserva}  manual: +{suma}  baja: {baja}")
        resumen = {"saldo": saldo, "empleados": len(employees), "bajas_ajuste": bajas, "manuales_sumados": altas, "sin_cambio": sin_cambio}
        if not apply:
            db.rollback()
            print(f"\nVista previa: {resumen}. Repita con --aplicar para guardar.")
            return
        audit.record(db, None, "reiniciar_saldo", "compensatory", None, resumen)
        db.commit()
    print(f"\nAplicado: {resumen}")


def asignar_huellas(apply: bool) -> None:
    """Carga la huella asignada (huella + local) de los empleados que ya existían, una sola vez.

    - Inactivos: su huella se borraba al darlos de baja; se recupera de la auditoría (la última
      que tuvieron) y queda como periodo cerrado hasta la baja: sus marcas vuelven a ser suyas.
    - Activos: de las huellas de su planilla en locales con reloj, la del local donde más marca.
      Si tiene varias y no ha marcado en ninguna, no se adivina: lo asigna RRHH en su perfil.
    Después se recalcula de quién es cada marca. Sin --aplicar solo muestra lo que haría."""
    import ast
    from collections import Counter
    from datetime import date, timedelta

    from sqlalchemy import func

    from app.core.config import get_settings
    from app.models import AuditLog, Device, Employee, EmployeeStatus, HuellaAsignacion, Punch
    from app.services import huellas

    tz = get_settings().tz
    with SessionLocal() as db:
        if db.scalar(select(func.count()).select_from(HuellaAsignacion)):
            sys.exit("Ya hay huellas asignadas: este comando es para la carga inicial.")
        locales = set(db.scalars(select(Device.fingerprint_key).where(Device.fingerprint_key.is_not(None))))
        device_de = {k: d for d, k in db.execute(select(Device.id, Device.fingerprint_key)).tuples() if k}
        # (local, número) -> fechas en que marcó, para elegir y para cerrar el periodo de los inactivos
        marcas: dict[tuple[str, str], list[date]] = {}
        local_de = {d: k for k, d in device_de.items()}
        for dev, badge, at in db.execute(select(Punch.device_id, Punch.badge, Punch.punched_at).where(
                Punch.import_batch_id.is_not(None), Punch.deleted_at.is_(None))):
            if dev in local_de:
                marcas.setdefault((local_de[dev], huellas.normalizar(badge)), []).append(at.astimezone(tz).date())
        # Marcas que HOY ya cuentan para cada empleado, por (local, número): el periodo de su huella
        # se estira para cubrirlas, así nadie pierde una marca suya por la fecha de ingreso o de baja.
        suyas: dict[tuple[int, str, str], list[date]] = {}
        for emp, dev, badge, at in db.execute(select(Punch.employee_id, Punch.device_id, Punch.badge, Punch.punched_at).where(
                Punch.import_batch_id.is_not(None), Punch.employee_id.is_not(None))):
            if dev in local_de:
                suyas.setdefault((emp, local_de[dev], huellas.normalizar(badge)), []).append(at.astimezone(tz).date())

        def elegir(e: Employee, huellas_planilla: dict, hasta: date | None) -> tuple[str, str] | None:
            opciones = [(k, huellas.normalizar(str(v))) for k, v in (huellas_planilla or {}).items() if k in locales and str(v).strip()]
            if not opciones:
                return None
            desde = e.hire_date or date(2000, 1, 1)
            cuenta = Counter({o: sum(1 for d in marcas.get(o, ()) if desde <= d <= (hasta or date.max)) for o in opciones})
            mejor = cuenta.most_common()
            if mejor[0][1] > 0 and (len(mejor) == 1 or mejor[0][1] > mejor[1][1]):
                return mejor[0][0]
            return opciones[0] if len(opciones) == 1 else None

        sin_asignar, hechos = [], 0
        empleados = db.scalars(select(Employee).order_by(Employee.status.desc(), Employee.id)).all()  # inactivos primero
        for e in empleados:
            if e.status == EmployeeStatus.inactivo:
                planilla = {}
                for (det,) in db.execute(select(AuditLog.details).where(
                        AuditLog.entity == "employee", AuditLog.entity_id == str(e.id)).order_by(AuditLog.created_at)):
                    antes = ((det or {}).get("fingerprints") or {}).get("antes")
                    if antes and antes not in ("{}", "None"):
                        planilla = ast.literal_eval(antes)
                planilla = planilla or e.fingerprints
                eleccion = elegir(e, planilla, e.termination_date)
                if not eleccion:
                    sin_asignar.append(f"(inactivo) {e.full_name}: sin huella recuperable {planilla or ''}")
                    continue
                local, numero = eleccion
                dias = [d for d in marcas.get(eleccion, ()) if d >= (e.hire_date or date(2000, 1, 1))]
                propias = suyas.get((e.id, local, numero), [])
                fin = max([e.termination_date or (max(dias) if dias else huellas.hoy()), *propias])
                desde = min([e.hire_date or date(2000, 1, 1), fin, *propias])
                db.add(HuellaAsignacion(employee_id=e.id, local=local, numero=numero, desde=desde, hasta=fin,
                                        motivo="recuperada de la auditoría (baja)"))
                e.huella, e.huella_local = numero, local
                if not e.fingerprints:
                    e.fingerprints = planilla
                print(f"(inactivo) {e.full_name:42} {local} {numero:>4}  {desde} → {fin}")
                hechos += 1
            else:
                eleccion = elegir(e, e.fingerprints, None)
                if not eleccion:
                    sin_asignar.append(f"{e.full_name}: varias huellas sin marcas para decidir {e.fingerprints or ''}")
                    continue
                db.flush()
                desde = huellas._primer_dia(db, e, *eleccion)
                propias = suyas.get((e.id, *eleccion), [])
                if propias and min(propias) < desde:
                    # Marcó antes de su fecha de ingreso (o de que se liberara la huella): también son suyas.
                    previo = db.scalar(select(func.max(HuellaAsignacion.hasta)).where(
                        HuellaAsignacion.local == eleccion[0], HuellaAsignacion.numero == eleccion[1],
                        HuellaAsignacion.employee_id != e.id))
                    desde = max(min(propias), previo + timedelta(days=1)) if previo else min(propias)
                try:
                    huellas.establecer(db, e, eleccion[0], eleccion[1], None, "carga inicial", desde=desde)
                except huellas.HuellaOcupada as exc:
                    sin_asignar.append(f"{e.full_name}: {exc}")
                    continue
                print(f"{e.full_name:53} {eleccion[0]} {eleccion[1]:>4}  desde {huellas.vigente(db, e.id).desde}")
                hechos += 1
        db.flush()
        antes = dict(db.execute(select(Punch.id, Punch.employee_id)).tuples().all())
        cambiadas = huellas.asignar_marcas(db)
        db.flush()
        despues = dict(db.execute(select(Punch.id, Punch.employee_id)).tuples().all())
        ganadas = sum(1 for k, v in despues.items() if v and not antes.get(k))
        quitadas = sum(1 for k, v in despues.items() if antes.get(k) and not v)
        movidas = sum(1 for k, v in despues.items() if v and antes.get(k) and v != antes[k])
        print("\nSin asignar (RRHH debe ponerles huella y local en su perfil):")
        for x in sin_asignar:
            print("  -", x)
        resumen = {"huellas_asignadas": hechos, "sin_asignar": len(sin_asignar), "marcas_recuperadas": ganadas,
                   "marcas_que_ya_no_cuentan": quitadas, "marcas_que_cambian_de_dueño": movidas, "total_cambios": cambiadas}
        if not apply:
            db.rollback()
            print(f"\nVista previa: {resumen}. Repita con --aplicar para guardar.")
            return
        audit.record(db, None, "asignar_huellas", "employee", None, resumen)
        db.commit()
    print(f"\nAplicado: {resumen}")


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "crear-admin":
        crear_admin(sys.argv[2], sys.argv[3])
    elif len(sys.argv) in (3, 4) and sys.argv[1] == "importar-empleados":
        importar_empleados(sys.argv[2], apply=sys.argv[3:] == ["--aplicar"])
    elif len(sys.argv) >= 3 and sys.argv[1] == "reiniciar-compensatorios":
        from datetime import date

        extra = sys.argv[3:]
        fecha = next((date.fromisoformat(x.split("=", 1)[1]) for x in extra if x.startswith("--conservar=")), None)
        reiniciar_compensatorios(int(sys.argv[2]), apply="--aplicar" in extra, conservar=fecha)
    elif len(sys.argv) in (2, 3) and sys.argv[1] == "asignar-huellas":
        asignar_huellas(apply=sys.argv[2:] == ["--aplicar"])
    else:
        sys.exit(__doc__)
