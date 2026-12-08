from datetime import date, datetime, time
from decimal import Decimal
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import EmployeeStatus, PayFrequency, Role
from app.services.zk_attlog import normalize_badge

T = TypeVar("T")
Area = Literal["administrativo", "operativo", "ventas"]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int


# ---------- Auth / usuarios ----------


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class UserOut(ORM):
    id: int
    username: str
    full_name: str
    role: Role
    is_active: bool
    employee_id: int | None


def _no_supervisor(role):
    if role == Role.supervisor:
        raise ValueError("La aplicación es solo para Recursos Humanos: no se crean supervisores")
    return role


def _bcrypt_length(password):
    # bcrypt solo usa los primeros 72 bytes y la versión 5 rechaza el resto con un error 500.
    # Con tildes o ñ un carácter ocupa 2 bytes, por eso se cuenta en bytes y no en letras.
    if password is not None and len(password.encode()) > 72:
        raise ValueError("La contraseña es demasiado larga (máximo 72 bytes; unas 72 letras sin tildes)")
    return password


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9._-]+$")
    full_name: str = Field(min_length=1, max_length=160)
    password: str = Field(min_length=8, max_length=128)
    role: Role = Role.empleado
    employee_id: int | None = None

    _role = field_validator("role")(_no_supervisor)
    _password = field_validator("password")(_bcrypt_length)


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=160)
    password: str | None = Field(default=None, min_length=8, max_length=128)
    role: Role | None = None
    is_active: bool | None = None
    employee_id: int | None = None

    _role = field_validator("role")(_no_supervisor)
    _password = field_validator("password")(_bcrypt_length)


# ---------- Empleados ----------


class DepartmentIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class DepartmentOut(ORM):
    id: int
    name: str
    section: str  # residencial | lineas


class EmployeeBase(BaseModel):
    # Ya no se usa: se ignora lo que venga (el sistema genera un código interno).
    code: str | None = Field(default=None, max_length=32)
    # Vacío: se genera con las iniciales y el cumpleaños (KR1907).
    user_code: str | None = Field(default=None, max_length=16, pattern=r"^[A-Z]{2}\d{4}(-\d+)?$")
    badge_number: str | None = Field(default=None, max_length=32)
    crm_agent_id: str | None = Field(default=None, max_length=64)
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    dui: str | None = Field(default=None, pattern=r"^\d{8}-\d$")
    nit: str | None = Field(default=None, max_length=17)
    isss_number: str | None = Field(default=None, max_length=20)
    nup: str | None = Field(default=None, max_length=20)
    afp: str | None = Field(default=None, max_length=40)
    email: str | None = Field(default=None, max_length=160)
    phone: str | None = Field(default=None, max_length=20)
    position: str | None = Field(default=None, max_length=120)
    area: Area | None = None  # sin indicar, se deduce del cargo
    department_id: int | None = None
    hire_date: date | None = None
    termination_date: date | None = None
    base_salary: Decimal = Field(default=Decimal("0"), ge=0, max_digits=12, decimal_places=2)
    pay_frequency: PayFrequency = PayFrequency.quincenal
    status: EmployeeStatus = EmployeeStatus.activo
    payroll_date: date | None = None
    birthday: str | None = Field(default=None, pattern=r"^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")
    gender: str | None = Field(default=None, max_length=10)
    bank_account: str | None = Field(default=None, max_length=30)
    locker: str | None = Field(default=None, max_length=10)
    fingerprints: dict[str, str] = Field(default_factory=dict)
    # Huella asignada (la única que cuenta para las marcas) y el local de su reloj.
    huella: str | None = Field(default=None, max_length=32, pattern=r"^\d{1,32}$")
    huella_local: str | None = Field(default=None, max_length=40)
    emergency_contact: str | None = Field(default=None, max_length=200)
    termination_note: str | None = Field(default=None, max_length=200)
    has_cv: bool = False
    has_contract: bool = False
    has_nda: bool = False
    has_memo: bool = False

    @field_validator("user_code", mode="before")
    @classmethod
    def _upper_code(cls, v):
        return v.strip().upper() or None if isinstance(v, str) else v

    @field_validator("badge_number", "crm_agent_id", "dui", "nit", "isss_number", "nup", "afp", "email",
                     "phone", "position", "birthday", "gender", "bank_account", "locker", "emergency_contact",
                     "termination_note", "huella", "huella_local", mode="before")
    @classmethod
    def _blank_to_none(cls, v):
        if isinstance(v, str) and not v.strip():
            return None
        return v.strip() if isinstance(v, str) else v

    @field_validator("badge_number")
    @classmethod
    def _normalize_badge(cls, v):
        return normalize_badge(v) if v else None


class EmployeeCreate(EmployeeBase):
    pass


class EmployeeUpdate(EmployeeBase):
    pass


class EmployeeOut(ORM, EmployeeBase):
    id: int
    area: Area
    full_name: str
    crm_order: int | None = None
    is_supervisor: bool = False
    department: DepartmentOut | None


class HuellaAsignacionOut(ORM):
    id: int
    local: str
    numero: str
    desde: date
    hasta: date | None
    motivo: str | None = None


class EmployeeBrief(ORM):
    id: int
    code: str
    user_code: str | None = None
    full_name: str
    badge_number: str | None


class CertificateIn(BaseModel):
    template: Literal["bono", "comisiones", "salario"]
    issue_date: date
    salary: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    extra: Decimal = Field(default=Decimal("0"), ge=0, max_digits=12, decimal_places=2)
    html: str = Field(min_length=1, max_length=200_000)


class CertificateOut(ORM):
    id: int
    employee_id: int
    template: str
    issue_date: date
    salary: Decimal
    extra: Decimal
    issued_by_name: str
    issued_at: datetime


class CertificateDetail(CertificateOut):
    html: str


class RosterImportIn(BaseModel):
    text: str = Field(min_length=1, max_length=500_000)
    dry_run: bool = True


class RosterRowOut(BaseModel):
    line: int
    code: str | None
    first_name: str
    last_name: str
    position: str
    hire_date: date | None
    badge: str | None = None
    area: str | None = None
    status: str  # nuevo | actualizar | sin_cambios | ambiguo
    note: str | None = None


class RosterErrorOut(BaseModel):
    line: int
    text: str
    message: str


class RosterImportOut(BaseModel):
    rows: list[RosterRowOut]
    errors: list[RosterErrorOut]
    created: int = 0
    updated: int = 0
    unchanged: int = 0
    skipped: int = 0
    applied: bool = False


# ---------- Horarios ----------


class ShiftTemplateIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    start_time: time
    end_time: time
    break_minutes: int = Field(default=60, ge=0, le=480)
    tolerance_minutes: int = Field(default=5, ge=0, le=120)
    color: str = Field(default="#06b6d4", pattern=r"^#[0-9a-fA-F]{6}$")
    is_active: bool = True

    @model_validator(mode="after")
    def _not_zero_length(self):
        if self.start_time == self.end_time:
            raise ValueError("La hora de inicio y fin no pueden ser iguales")
        return self


class ShiftTemplateOut(ORM, ShiftTemplateIn):
    id: int
    crosses_midnight: bool = False

    @model_validator(mode="after")
    def _crosses(self):
        self.crosses_midnight = self.end_time < self.start_time
        return self


class ShiftAssignmentOut(ORM):
    id: int
    employee_id: int
    work_date: date
    start_at: datetime
    end_at: datetime
    break_minutes: int
    tolerance_minutes: int
    template_id: int | None
    notes: str | None
    source: str


class ShiftUpdateIn(BaseModel):
    """Reagendar un turno: otra fecha y/o otras horas. Si cambia la fecha, el día que deja
    queda como día libre de RRHH (así el CRM no lo vuelve a poner)."""

    work_date: date
    start_time: time
    end_time: time
    break_minutes: int = Field(default=60, ge=0, le=480)
    tolerance_minutes: int = Field(default=5, ge=0, le=120)
    notes: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _check(self):
        if self.start_time == self.end_time:
            raise ValueError("La hora de inicio y fin no pueden ser iguales")
        return self


DayOffKind = Literal["libre", "vacacion", "compensatorio", "incapacidad", "suspendido", "baja"]


class ShiftDayOffIn(BaseModel):
    employee_id: int
    work_date: date
    kind: DayOffKind = "libre"
    notes: str | None = Field(default=None, max_length=500)


class PayrollMarkIn(BaseModel):
    """Marcar (done=True) o desmarcar (done=False) a un empleado como «ya agregado a planilla»
    en el periodo que empieza en period_start."""

    employee_id: int
    period_start: date
    done: bool


class PayrollMarkOut(BaseModel):
    employee_id: int
    period_start: date
    done: bool


class LatenessWaiverIn(BaseModel):
    """Aplicar (apply=True) o no (apply=False) las llegadas tarde del empleado en la quincena
    a la que pertenece work_date (cualquier día de esa quincena sirve)."""

    employee_id: int
    work_date: date
    apply: bool


class LatenessWaiverOut(BaseModel):
    employee_id: int
    quincena_start: date
    # True = se aplican las llegadas tarde (sin excepción); False = no se aplican esta quincena.
    applied: bool


class ManualCompensatoryIn(BaseModel):
    """«Otro»: compensatorio concedido a mano por RRHH. earned_date es el día de donde salió y
    note explica de dónde salió."""

    employee_id: int
    earned_date: date
    note: str | None = Field(default=None, max_length=300)


class CompensatoryPaymentIn(BaseModel):
    """«Pagado»: el asueto trabajado (holiday_id; negativo si es un «Otro») se pagó en dinero.
    «Aplica para llegadas tarde» (reason=tardanza): sus horas se restan de las llegadas tarde de la
    quincena del día elegido (applied_date)."""

    employee_id: int
    holiday_id: int
    reason: Literal["pagado", "tardanza"] = "pagado"
    # Solo «tardanza»: día elegido en el calendario (por defecto, hoy).
    applied_date: date | None = None


class CompensatoryHalfDayIn(BaseModel):
    """Compensatorio de 4 h (medio día) de un asueto ganado (holiday_id; negativo si es un «Otro»).
    part: «entrada» = no trabaja las primeras 4 h del turno; «salida» = se va 4 h antes."""

    employee_id: int
    holiday_id: int
    work_date: date
    part: Literal["entrada", "salida"] = "entrada"
    notes: str | None = Field(default=None, max_length=300)


class CompensatoryHalfDayOut(ORM):
    id: int
    employee_id: int
    holiday_id: int
    earned_date: date
    work_date: date
    part: str
    notes: str | None = None


class ManualCompensatoryOut(ORM):
    id: int
    employee_id: int
    earned_date: date
    note: str | None


class ShiftDayOffUpdateIn(BaseModel):
    """Editar un día libre/compensatorio ya existente: cambiar la fecha y/o la nota
    (p. ej. el asueto que compensa). El tipo y el empleado no cambian."""

    work_date: date
    notes: str | None = Field(default=None, max_length=500)


class ShiftDayOffOut(ORM):
    id: int
    employee_id: int
    work_date: date
    kind: DayOffKind
    notes: str | None
    source: str


class LeaveBulkIn(BaseModel):
    """Días de vacación o compensatorios para varios empleados en un rango de fechas."""

    employee_ids: list[int] = Field(min_length=1, max_length=500)
    date_from: date
    date_to: date
    weekdays: list[int] = Field(default=[0, 1, 2, 3, 4, 5], description="0=lunes … 6=domingo")
    kind: Literal["vacacion", "compensatorio", "incapacidad", "suspendido", "baja"]
    notes: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _check(self):
        if self.date_to < self.date_from or (self.date_to - self.date_from).days > 93:
            raise ValueError("Rango de fechas inválido (máx. 3 meses)")
        return self


class LeaveBulkOut(BaseModel):
    days: int
    shifts_removed: int


class LeaveTotals(BaseModel):
    """Días de vacación y compensatorios del empleado en el año."""

    year: int
    vacacion: int
    compensatorio: int


class VacationPeriodOut(BaseModel):
    """Un período de 15 días (un año desde el aniversario de ingreso) y cómo se entregó."""

    start: date
    end: date
    rested: list[date]
    worked: int
    settled: bool
    notes: str | None
    pending: int
    # Días del período aplicados a llegadas tarde (no se descansaron).
    late_days: list[date] = []


class VacationStatusOut(BaseModel):
    """Vacaciones del empleado por antigüedad: 15 días al cumplir cada año desde su ingreso."""

    employee_id: int
    hire_date: date | None
    years: int
    next_date: date | None
    periods: list[VacationPeriodOut]
    extra: list[date]
    pending: int


class VacationPeriodIn(BaseModel):
    worked_days: int = Field(default=0, ge=0, le=15)
    settled: bool = False
    notes: str | None = Field(default=None, max_length=500)


class VacationLateCreditIn(BaseModel):
    """«Aplica para llegadas tarde» en Vacaciones: el día elegido en el calendario."""

    period_start: date
    work_date: date


class HolidayIn(BaseModel):
    day: date
    name: str = Field(min_length=1, max_length=120)


class HolidayWorkersIn(BaseModel):
    employee_ids: list[int] = Field(max_length=5000)


class HolidayOut(ORM):
    id: int
    day: date
    name: str


class LateCreditOut(BaseModel):
    """Compensatorio aplicado a llegadas tarde."""

    holiday: HolidayOut
    minutes: int
    applied_date: date


class CompensatoryStatusOut(BaseModel):
    """Compensatorios del empleado: asuetos que marcó (ganados), los que no marcó (perdidos),
    los días compensatorio ya asignados y el saldo que le queda."""

    employee_id: int
    earned: list[HolidayOut]
    lost: list[HolidayOut]
    # Días tomados; un medio día (4 h) cuenta 0.5.
    taken: float
    available: list[HolidayOut]
    # Disponibles de los que ya se tomó medio día: les quedan 4 h.
    half_used: list[HolidayOut] = []
    # Medios días (4 h) tomados.
    half_days: list["CompensatoryHalfDayOut"] = []
    # Ganados que se pagaron en dinero («Pagado»): ya no se pueden tomar.
    paid: list[HolidayOut] = []
    # Dados de baja como ajuste de saldo (reinicio): no se tomaron ni se pagaron.
    adjusted: list[HolidayOut] = []
    # Aplicados a llegadas tarde: cuántos minutos descuentan y en qué quincena.
    late_applied: list["LateCreditOut"] = []
    balance: float


class BulkAssignIn(BaseModel):
    """Asigna un turno a varios empleados en un rango de fechas y días de la semana."""

    employee_ids: list[int] = Field(min_length=1, max_length=500)
    date_from: date
    date_to: date
    weekdays: list[int] = Field(default=[0, 1, 2, 3, 4, 5], description="0=lunes … 6=domingo")
    template_id: int | None = None
    start_time: time | None = None
    end_time: time | None = None
    break_minutes: int | None = Field(default=None, ge=0, le=480)
    tolerance_minutes: int | None = Field(default=None, ge=0, le=120)
    overwrite: bool = False
    notes: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _check(self):
        if self.date_to < self.date_from:
            raise ValueError("La fecha final es anterior a la inicial")
        if (self.date_to - self.date_from).days > 92:
            raise ValueError("El rango máximo es de 3 meses")
        if any(d < 0 or d > 6 for d in self.weekdays):
            raise ValueError("Días de semana inválidos")
        if self.template_id is None and (self.start_time is None or self.end_time is None):
            raise ValueError("Indique una plantilla de turno o la hora de inicio y fin")
        if self.template_id is None and self.start_time == self.end_time:
            raise ValueError("La hora de inicio y fin no pueden ser iguales")
        return self


class BulkAssignOut(BaseModel):
    created: int
    updated: int
    skipped: int


# ---------- Marcaciones ----------


class DeviceOut(ORM):
    id: int
    serial_number: str
    name: str
    location: str | None
    fingerprint_key: str | None


class LocalOut(DeviceOut):
    punches: int


class LocalesOut(BaseModel):
    devices: list[LocalOut]
    # Locales que conoce la planilla (columnas HUELLA), para elegir al importar un Excel.
    known: list[str]


class PunchEdit(BaseModel):
    punched_at: datetime


class PresenceIn(BaseModel):
    """«Sí se presentó» o «Repuso horario»: el día no tiene marcas en el reloj, se ponen las del horario."""

    employee_id: int
    date: date
    device_id: int
    badge: str = Field(min_length=1, max_length=32)
    reason: Literal["presente", "repuso"] = "presente"


class BadgeLinkIn(BaseModel):
    device_id: int
    badge: str = Field(min_length=1, max_length=32)
    employee_id: int


class CutDate(BaseModel):
    """Fecha de corte de Marcaciones: de date_from hasta date_to, incluidos."""

    date_from: date
    date_to: date


class LatenessOut(BaseModel):
    employee_id: int
    date: date
    shift_start: datetime
    check_in: datetime | None
    late_minutes: int
    late_seconds: int
    quincena_minutes: int
    counted_minutes: int
    swapped_from: date | None = None
    shift_end: datetime | None = None
    night_seconds: int = 0
    # Segundos de llegada tarde de este día cubiertos con un compensatorio («Aplica para llegadas tarde»).
    credited_seconds: int = 0


class ExcelTextOut(BaseModel):
    text: str


class ImportBatchOut(ORM):
    id: int
    original_filename: str
    uploaded_at: datetime
    total_lines: int
    inserted: int
    already_present: int
    double_taps: int
    invalid_lines: int
    unknown_badges: int
    date_from: date | None
    date_to: date | None
    device: DeviceOut
    uploaded_by: UserOut | None


class PunchOut(ORM):
    id: int
    badge: str
    punched_at: datetime
    original_punched_at: datetime | None
    device_id: int
    verify_mode: int
    work_code: int
    is_double_tap: bool
    manual: bool = False
    manual_reason: str | None = None
    employee: EmployeeBrief | None


class PunchLite(ORM):
    id: int
    punched_at: datetime
    is_double_tap: bool


class WorkDayOut(ORM):
    date: date
    shift: ShiftAssignmentOut | None
    punches: list[PunchLite]
    check_in: PunchLite | None
    day_off: ShiftDayOffOut | None


class EmployeeScheduleOut(BaseModel):
    employee_id: int
    date_from: date
    date_to: date
    last_crm_sync_at: datetime | None
    days: list[WorkDayOut]
    leave: LeaveTotals


class UnmappedBadge(BaseModel):
    badge: str
    punches: int
    first_seen: datetime
    last_seen: datetime


class DashboardSummary(BaseModel):
    employees_active: int
    employees_without_badge: int
    unmapped_badges: int
    punches_today: int
    last_import: ImportBatchOut | None
    shifts_today: int
