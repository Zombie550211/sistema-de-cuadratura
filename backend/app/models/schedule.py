from datetime import date, datetime, time

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.sql import func

from app.models.base import Base, TimestampMixin


class ShiftTemplate(TimestampMixin, Base):
    """Turno reutilizable (p. ej. 'Mañana 7:00–16:00'). Si end_time < start_time cruza la medianoche."""

    __tablename__ = "shift_templates"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)
    break_minutes: Mapped[int] = mapped_column(Integer, default=60)
    tolerance_minutes: Mapped[int] = mapped_column(Integer, default=5)
    color: Mapped[str] = mapped_column(String(7), default="#06b6d4")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class ShiftAssignment(TimestampMixin, Base):
    """Horario asignado a un empleado en una fecha. start_at/end_at son instantes completos,
    así un turno nocturno 22:00–06:00 pertenece a la fecha en que inicia."""

    __tablename__ = "shift_assignments"
    __table_args__ = (
        UniqueConstraint("employee_id", "work_date", name="uq_shift_assignments_employee_date"),
        CheckConstraint("end_at > start_at", name="end_after_start"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(
        ForeignKey("employees.id", ondelete="CASCADE"), index=True
    )
    work_date: Mapped[date] = mapped_column(Date, index=True)
    start_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    end_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    break_minutes: Mapped[int] = mapped_column(Integer, default=60)
    tolerance_minutes: Mapped[int] = mapped_column(Integer, default=5)
    template_id: Mapped[int | None] = mapped_column(
        ForeignKey("shift_templates.id", ondelete="SET NULL")
    )
    notes: Mapped[str | None] = mapped_column(Text)
    # 'manual' (RRHH en la app) o 'crm' (enviado por el CRM). El CRM nunca pisa lo manual.
    source: Mapped[str] = mapped_column(String(16), default="manual", server_default="manual")
    sync_id: Mapped[int | None] = mapped_column(ForeignKey("integration_syncs.id", ondelete="SET NULL"))
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    template = relationship(ShiftTemplate, lazy="joined")


DAY_OFF_KINDS = ("libre", "vacacion", "compensatorio", "incapacidad", "suspendido", "baja")
# Días que decide RRHH y que el CRM no pisa con un turno.
PROTECTED_KINDS = ("vacacion", "compensatorio", "incapacidad", "suspendido", "baja")


class ShiftDayOff(TimestampMixin, Base):
    """Día sin turno fijado por RRHH: libre (al reagendar o quitar un turno), de vacación o
    compensatorio. El CRM no pone turno en esos días, igual que no pisa un horario manual."""

    __tablename__ = "shift_days_off"
    __table_args__ = (UniqueConstraint("employee_id", "work_date", name="uq_shift_days_off_employee_date"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    work_date: Mapped[date] = mapped_column(Date, index=True)
    kind: Mapped[str] = mapped_column(String(20), default="libre", server_default="libre")
    notes: Mapped[str | None] = mapped_column(Text)
    # rrhh = lo fijó RRHH en Cuadratura; crm = vino del CRM como día libre/vacación/incapacidad.
    source: Mapped[str] = mapped_column(String(16), default="rrhh", server_default="rrhh")
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class Holiday(TimestampMixin, Base):
    """Asueto nacional (o local). Se trabaja: el empleado que marca ese día gana un compensatorio;
    si no marca, lo pierde."""

    __tablename__ = "holidays"

    id: Mapped[int] = mapped_column(primary_key=True)
    day: Mapped[date] = mapped_column(Date, unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))


class HolidayWorker(Base):
    """Quién trabajó un asueto anterior a las marcaciones del sistema (antes del 15/09/2026):
    RRHH lo anota a mano y ese asueto le cuenta como compensatorio ganado."""

    __tablename__ = "holiday_workers"

    holiday_id: Mapped[int] = mapped_column(ForeignKey("holidays.id", ondelete="CASCADE"), primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), primary_key=True, index=True)


class LatenessWaiver(Base):
    """Quincena en la que, por decisión de RRHH, al empleado NO se le cuentan las llegadas tarde.
    La fila existe = «no aplicar» en esa quincena (identificada por su día de inicio: el 1 o el 16).
    Si no hay fila, las llegadas tarde se aplican con normalidad."""

    __tablename__ = "lateness_waivers"
    __table_args__ = (UniqueConstraint("employee_id", "quincena_start", name="uq_lateness_waivers_employee_quincena"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    quincena_start: Mapped[date] = mapped_column(Date, index=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class ManualCompensatory(Base):
    """Compensatorio concedido a mano por RRHH («Otro»), sin asueto registrado: cuenta como un
    compensatorio ganado más y queda disponible para gastarse igual que los demás. earned_date es
    el día de donde salió y note explica de dónde salió."""

    __tablename__ = "manual_compensatories"

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    earned_date: Mapped[date] = mapped_column(Date, index=True)
    note: Mapped[str | None] = mapped_column(Text)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class CompensatoryPayment(Base):
    """Compensatorio pagado en dinero: RRHH marca «Pagado» un asueto trabajado pendiente y deja de
    estar disponible para tomarse como día libre. holiday_id es el id del asueto o, si es un
    compensatorio manual («Otro»), su id en negativo (igual que en el cálculo del saldo)."""

    __tablename__ = "compensatory_payments"
    __table_args__ = (UniqueConstraint("employee_id", "holiday_id", name="uq_compensatory_payments_employee_holiday"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    holiday_id: Mapped[int] = mapped_column(Integer)
    earned_date: Mapped[date] = mapped_column(Date)
    # pagado = se pagó en dinero («Pagado»); ajuste = RRHH ajustó el saldo (p. ej. reinicio a +1);
    # tardanza = «Aplica para llegadas tarde»: sus horas se restan de las llegadas tarde.
    reason: Mapped[str] = mapped_column(String(16), default="pagado", server_default="pagado")
    # Solo «tardanza»: minutos que descuenta (las horas que marcó ese día, hasta 8 h; 8 h si no hay
    # marcas) y el día elegido en el calendario: se descuenta de las llegadas tarde de su quincena.
    minutes: Mapped[int | None] = mapped_column(Integer)
    applied_date: Mapped[date | None] = mapped_column(Date)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class CompensatoryHalfDay(Base):
    """Compensatorio de 4 horas: medio día de un asueto ganado. Un asueto (8 h) se puede tomar
    completo (día compensatorio, ShiftDayOff) o en dos mitades de 4 h, en el mismo día o en días
    distintos. A diferencia del día completo, el turno de ese día NO se quita: la persona trabaja
    las otras 4 h. part = «entrada» (no trabaja las primeras 4 h: entra 4 h después) o «salida»
    (se va 4 h antes). holiday_id como en CompensatoryPayment (negativo si es un «Otro»)."""

    __tablename__ = "compensatory_half_days"
    __table_args__ = (UniqueConstraint("employee_id", "work_date", name="uq_compensatory_half_days_employee_day"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    holiday_id: Mapped[int] = mapped_column(Integer)
    earned_date: Mapped[date] = mapped_column(Date)
    work_date: Mapped[date] = mapped_column(Date, index=True)
    part: Mapped[str] = mapped_column(String(10), default="entrada", server_default="entrada")
    notes: Mapped[str | None] = mapped_column(Text)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


HALF_DAY_MINUTES = 4 * 60


class PayrollMark(Base):
    """Empleado ya agregado a planilla («cuadrado») en un periodo. La fila existe = marcado como
    «ya agregado a planilla» para el periodo que empieza en period_start (la quincena o el corte
    que se está viendo en Marcaciones)."""

    __tablename__ = "payroll_marks"
    __table_args__ = (UniqueConstraint("employee_id", "period_start", name="uq_payroll_marks_employee_period"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    period_start: Mapped[date] = mapped_column(Date, index=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class VacationPeriod(TimestampMixin, Base):
    """Lo que RRHH anotó de un período de vacaciones (un año desde el aniversario de ingreso):
    días que el empleado trabajó en lugar de descansar, o el período ya cerrado como completo.
    Los días que descansó son los días de vacación del calendario (ShiftDayOff)."""

    __tablename__ = "vacation_periods"
    __table_args__ = (UniqueConstraint("employee_id", "period_start", name="uq_vacation_periods_employee_start"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    period_start: Mapped[date] = mapped_column(Date)
    worked_days: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    settled: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    notes: Mapped[str | None] = mapped_column(Text)


class VacationLateCredit(Base):
    """Día de vacación que RRHH aplicó a llegadas tarde («Aplica para llegadas tarde»): el empleado
    no descansa ese día, el día deja de estar pendiente en su período y sus 8 h se restan de las
    llegadas tarde de la quincena de work_date."""

    __tablename__ = "vacation_late_credits"
    __table_args__ = (UniqueConstraint("employee_id", "work_date", name="uq_vacation_late_credits_employee_date"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    period_start: Mapped[date] = mapped_column(Date)
    work_date: Mapped[date] = mapped_column(Date)
    minutes: Mapped[int] = mapped_column(Integer, default=480, server_default="480")
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class CrmOutbox(Base):
    """Día de un empleado que RRHH cambió en Cuadratura y falta enviar al CRM (sincronización en
    los dos sentidos). Mientras esté aquí, lo que mande el CRM para ese día no lo pisa."""

    __tablename__ = "crm_outbox"
    __table_args__ = (UniqueConstraint("employee_id", "work_date", name="uq_crm_outbox_employee_date"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), index=True)
    work_date: Mapped[date] = mapped_column(Date)
    queued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    last_error: Mapped[str | None] = mapped_column(Text)
