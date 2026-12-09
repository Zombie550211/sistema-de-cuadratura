import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import {
  IconCake,
  IconCalendar,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconFile,
  IconSearch,
  IconSun,
  IconUsers,
} from "../components/Icons";
import { AttendanceChart, dailyEntryAvg, EntryTimes, entriesFrom, Headcount, LateRanking, Paperwork, Sparkline, clock } from "../components/HomeCharts";
import { Guirnalda } from "../components/Guirnalda";
import { Acebo, Arbolito, BolasColgantes, Baston, Campanas, CopeteNieve, FlorPascua, GorroNavidad, GuirnaldaPino, MunecoNieve, Regalo } from "../components/AdornosNavidad";
import { useNow } from "../components/LiveClock";
import {
  api,
  areaPath,
  DAY_OFF_LABEL,
  localName,
  type DashboardSummary,
  type DayOffKind,
  type Employee,
  type Lateness,
  type Page,
  type Punch,
  type ShiftDayOff,
} from "../lib/api";
import { useAuth } from "../lib/auth";
import { AGUINALDO, NAVIDAD } from "../lib/temporada";
import { addDays, fmtBirthday, fmtLongDate, fmtRange, TZ, today } from "../lib/format";
import { useAsync } from "../lib/useAsync";
import "../inicio.css";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MONTH_NAMES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
/** Días libres que se muestran en Inicio (no los libres de cada semana). */
const LEAVE_KINDS: DayOffKind[] = ["vacacion", "compensatorio", "incapacidad"];
/** Días de fiesta que el calendario resalta en temporada navideña. */
const FIESTAS = ["12-24", "12-25", "12-31", "01-01"];
const hourFmt = new Intl.DateTimeFormat("es-SV", { timeZone: TZ, hour: "numeric", hour12: false });

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const shortDate = (ymd: string) => `${Number(ymd.slice(8))} ${MONTHS[Number(ymd.slice(5, 7)) - 1]}`;
const areaLabel = (e: Employee) => ({ administrativo: "Administrativo", operativo: "Operativo", ventas: "Ventas" })[e.area] ?? e.area;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** Próxima fecha AAAA-MM-DD en que cae un día del año MM-DD, desde hoy. */
function nextOccurrence(mmdd: string, from: string) {
  const thisYear = `${from.slice(0, 4)}-${mmdd}`;
  return thisYear >= from ? thisYear : `${Number(from.slice(0, 4)) + 1}-${mmdd}`;
}

function agoLabel(days: number) {
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  if (days < 31) return `hace ${days} días`;
  const months = Math.floor(days / 30);
  return months < 12 ? `hace ${plural(months, "mes", "meses")}` : `hace ${plural(Math.floor(months / 12), "año", "años")}`;
}

interface HomeEvent {
  key: string;
  date: string;
  title: string;
  detail: string;
}

/** Junta los días seguidos de una misma persona y tipo en un solo rango. */
function leaveRanges(days: ShiftDayOff[]) {
  const sorted = days
    .filter((d) => LEAVE_KINDS.includes(d.kind))
    .sort((a, b) => a.employee_id - b.employee_id || a.kind.localeCompare(b.kind) || a.work_date.localeCompare(b.work_date));
  const out: { employeeId: number; kind: DayOffKind; from: string; to: string }[] = [];
  for (const d of sorted) {
    const last = out[out.length - 1];
    if (last && last.employeeId === d.employee_id && last.kind === d.kind && addDays(last.to, 1) === d.work_date) last.to = d.work_date;
    else out.push({ employeeId: d.employee_id, kind: d.kind, from: d.work_date, to: d.work_date });
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

interface Task {
  key: string;
  count?: number;
  text: string;
  action: string;
  to: string;
  icon: typeof IconUsers;
  tone: "danger" | "warn" | "info";
}

/** Inicio, tema oscuro con acentos neón: saludo con la asistencia de hoy, cuatro indicadores, la
 *  asistencia del periodo, los pendientes con su acción, el calendario y los cumpleaños. */
export function Dashboard() {
  const { user, can } = useAuth();
  const now = today();
  const clockNow = useNow(60_000);
  const canEdit = can("admin", "rrhh");
  const firstName = user!.full_name.split(" ")[0];
  const hour = Number(hourFmt.format(clockNow));
  const greeting = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";

  const summary = useAsync(() => api.get<DashboardSummary>("/dashboard/summary"), []);
  const employees = useAsync(async () => {
    const list: Employee[] = [];
    for (let offset = 0; ; offset += 500) {
      const page = await api.get<Page<Employee>>("/employees", { status: "activo", limit: 500, offset });
      list.push(...page.items);
      if (list.length >= page.total || !page.items.length) break;
    }
    return list;
  }, []);
  const leave = useAsync(() => api.get<ShiftDayOff[]>("/schedules/days-off", { date_from: now, date_to: addDays(now, 30) }), [now]);
  // Turnos de hoy con su entrada: quién ya marcó, quién llegó tarde y quién falta.
  const attendance = useAsync(() => api.get<Lateness[]>("/attendance/lateness", { date_from: now, date_to: now }), [now]);

  const data = summary.data;
  const list = employees.data ?? [];
  const byId = useMemo(() => new Map(list.map((e) => [e.id, e])), [list]);
  const last = data?.last_import;
  // Periodo de las gráficas: el del último archivo del reloj (hasta 31 días), o las dos últimas semanas.
  const periodTo = last?.date_to ?? now;
  const periodFrom = last?.date_from && daysBetween(last.date_from, periodTo) <= 30 ? last.date_from : addDays(periodTo, last?.date_from ? -30 : -13);
  const period = useAsync(
    () => (summary.data ? api.get<Lateness[]>("/attendance/lateness", { date_from: periodFrom, date_to: periodTo }) : Promise.resolve(null)),
    [summary.data, periodFrom, periodTo],
  );
  const periodRows = period.data ?? [];
  const periodPunches = useAsync(
    () =>
      summary.data
        ? api.get<Page<Punch>>("/attendance/punches", { date_from: periodFrom, date_to: periodTo, include_double_taps: false, limit: 10000 })
        : Promise.resolve(null),
    [summary.data, periodFrom, periodTo],
  );
  const entries = useMemo(() => entriesFrom(periodPunches.data?.items ?? []), [periodPunches.data]);
  const entryTrend = useMemo(() => dailyEntryAvg(entries), [entries]);
  const avgEntry = entries.length ? entries.reduce((t, e) => t + e.minutes, 0) / entries.length : null;
  const hasLate = periodRows.some((l) => l.check_in && l.late_minutes > 0);

  const shiftsToday = attendance.data ?? [];
  const shifts = shiftsToday.length;
  const present = shiftsToday.filter((l) => l.check_in).length;
  const late = shiftsToday.filter((l) => l.check_in && l.late_minutes > 0).length;
  const coverageDays = last?.date_to ? daysBetween(last.date_to, now) : null;

  const hiredThisMonth = list.filter((e) => e.hire_date?.slice(0, 7) === now.slice(0, 7)).length;
  const birthdays = useMemo(
    () => list.filter((e) => e.birthday?.slice(0, 2) === now.slice(5, 7)).sort((a, b) => a.birthday!.localeCompare(b.birthday!)),
    [list, now],
  );
  const ranges = useMemo(() => leaveRanges(leave.data ?? []), [leave.data]);
  const leaveDays = leave.data ?? [];
  const onLeaveToday = new Set(leaveDays.filter((d) => d.work_date === now && LEAVE_KINDS.includes(d.kind)).map((d) => d.employee_id)).size;
  // Personas de vacación, compensatorio o incapacidad cada uno de los próximos 30 días.
  const leaveTrend = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i <= 30; i++) {
      const d = addDays(now, i);
      out.push(new Set(leaveDays.filter((x) => x.work_date === d && LEAVE_KINDS.includes(x.kind)).map((x) => x.employee_id)).size);
    }
    return out;
  }, [leaveDays, now]);

  // Próximos eventos: cumpleaños, aniversarios de ingreso y ausencias que empiezan en 30 días.
  const events = useMemo(() => {
    const out: HomeEvent[] = [];
    const limit = addDays(now, 30);
    for (const e of list) {
      if (e.birthday) {
        const date = nextOccurrence(e.birthday, now);
        if (date <= limit) out.push({ key: `c${e.id}`, date, title: `Cumpleaños de ${e.full_name}`, detail: e.position ?? areaLabel(e) });
      }
      if (e.hire_date && e.hire_date < now) {
        const date = nextOccurrence(e.hire_date.slice(5), now);
        const years = Number(date.slice(0, 4)) - Number(e.hire_date.slice(0, 4));
        if (years > 0 && date <= limit) out.push({ key: `a${e.id}`, date, title: `${plural(years, "año", "años")} en Connecting`, detail: e.full_name });
      }
    }
    for (const r of ranges) {
      if (r.from < now) continue;
      const name = byId.get(r.employeeId)?.full_name ?? `Empleado ${r.employeeId}`;
      out.push({
        key: `l${r.employeeId}${r.kind}${r.from}`,
        date: r.from,
        title: `${DAY_OFF_LABEL[r.kind]}: ${name}`,
        detail: r.from === r.to ? "Un día" : `Hasta el ${shortDate(r.to)}`,
      });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }, [list, ranges, byId, now]);

  // Pendientes reales, cada uno con lo que hay que hacer.
  const tasks: Task[] = [];
  if (coverageDays !== null && coverageDays > 1 && canEdit)
    tasks.push({ key: "import", text: `Las marcas llegan hasta el ${shortDate(last!.date_to!)}. Suba el archivo del reloj para ponerlas al día.`, action: "Importar archivo", to: "/marcaciones?importar=1", icon: IconFile, tone: "warn" });
  if (data?.unmapped_badges)
    tasks.push({ key: "badges", count: data.unmapped_badges, text: "IDs del reloj sin empleado: sus marcas no se cuentan a nadie.", action: "Vincular", to: `${areaPath("ventas")}?vincular=1`, icon: IconUsers, tone: "danger" });
  if (data?.employees_without_badge)
    tasks.push({ key: "nobadge", count: data.employees_without_badge, text: "empleados activos sin número de huella.", action: "Revisar", to: "/empleados", icon: IconUsers, tone: "info" });
  const noHire = list.filter((e) => !e.hire_date).length;
  if (noHire) tasks.push({ key: "hire", count: noHire, text: "sin fecha de ingreso: no se pueden calcular sus vacaciones.", action: "Completar fichas", to: "/empleados", icon: IconCalendar, tone: "info" });
  const loadingTasks = summary.loading || employees.loading;

  const todayLine =
    shifts > 0 && present > 0
      ? `Hoy ${plural(present, "persona", "personas")} de ${plural(shifts, "turno", "turnos")} ya marcaron; ${late} llegaron tarde.`
      : last?.date_to
        ? `Todavía no hay marcas de hoy: el reloj del local ${localName(last.device)} llega hasta el ${shortDate(last.date_to)} (${agoLabel(coverageDays ?? 0)}).`
        : "Todavía no se ha subido ningún archivo del reloj.";

  return (
    <div className={`page ix${NAVIDAD ? " ix-navidad" : ""}`}>
      <header className="ix-top">
        <EmployeeSearch employees={list} />
        <div className="ix-top-right">
          <a href="#pendientes" className="ix-bell" aria-label={`${plural(tasks.length, "pendiente", "pendientes")}`} title="Ir a pendientes">
            <BellIcon />
            {tasks.length > 0 && <span className="ix-bell-count">{tasks.length}</span>}
          </a>
          <span className="ix-chip">
            <IconCalendar width={16} height={16} />
            {fmtLongDate(now)}
          </span>
        </div>
      </header>

      <section className="ix-hero" aria-label="Saludo">
        {NAVIDAD && <GuirnaldaPino className="home-garland ix-nv-pino" arcos={4} sag={22} />}
        {NAVIDAD && <Guirnalda className="home-garland" arcos={4} focos={7} sag={22} />}
        <div className="ix-hello">
          <span className="ix-hello-badge" aria-hidden>
            <IconUsers />
            {NAVIDAD && <GorroNavidad className="ix-nv-gorro" />}
          </span>
          <div>
            <h1>
              {greeting}, {firstName}
            </h1>
            <p>{attendance.loading ? "Revisando la asistencia de hoy…" : todayLine}</p>
          </div>
        </div>
        {NAVIDAD && <BolasColgantes className="ix-nv-bolas" />}
        <figure className="ix-quote">
          <span className="ix-quote-icon" aria-hidden>
            {NAVIDAD ? <Arbolito size={60} /> : <BoltIcon />}
          </span>
          <blockquote>Las grandes cosas son hechas por equipos de personas.</blockquote>
        </figure>
      </section>

      {(summary.error || employees.error) && <div className="alert">{summary.error ?? employees.error}</div>}

      <div className="ix-kpis">
        <AguinaldoKpi />
        <Kpi icon={<IconUsers />} value={data?.employees_active} label="Empleados activos" badge={hiredThisMonth ? `+${hiredThisMonth} este mes` : undefined} to="/empleados" />
        <Kpi
          icon={<IconClock />}
          value={avgEntry === null ? undefined : clock(avgEntry)}
          label="Hora media de entrada"
          spark={<Sparkline values={entryTrend} label="Hora media de entrada por día del periodo" />}
        />
        <Kpi
          icon={<IconSun />}
          value={leave.data ? onLeaveToday : undefined}
          label="Ausentes hoy"
          spark={<Sparkline values={leaveTrend} label="Personas ausentes cada día de los próximos 30 días" />}
          to="/vacaciones"
        />
        <Kpi
          icon={<IconCalendar />}
          value={last?.date_from && last.date_to ? fmtRange([last.date_from, last.date_to]) : "—"}
          label={last ? `Último archivo del reloj, local ${localName(last.device)}` : "Aún no hay archivos del reloj"}
          to={last ? `/marcaciones?desde=${last.date_from}&hasta=${last.date_to}&local=${last.device.id}` : undefined}
          text
        />
      </div>

      <div className="ix-grid">
        <section className="ix-card" style={{ gridArea: "chart" }}>
          {NAVIDAD && <Acebo className="ix-nv-acebo" size={92} />}
          <div className="ix-head">
            <h2>
              <ChartIcon /> Asistencia del periodo
            </h2>
            <Link to={`/marcaciones?desde=${periodFrom}&hasta=${periodTo}`} className="ix-chip sm">
              {fmtRange([periodFrom, periodTo])}
            </Link>
          </div>
          <AttendanceChart entries={entries} lateness={periodRows} range={[periodFrom, periodTo]} loading={periodPunches.loading || summary.loading} />
        </section>

        <section className="ix-card" id="pendientes" style={{ gridArea: "tasks" }}>
          {NAVIDAD && <Baston className="ix-nv-baston" size={40} />}
          <div className="ix-head">
            <h2>
              <span className="ix-check" aria-hidden>
                <IconCheck />
              </span>
              Pendientes
            </h2>
            {!loadingTasks && <span className={`ix-pill${tasks.length ? "" : " calm"}`}>{tasks.length ? plural(tasks.length, "pendiente", "pendientes") : "Al día"}</span>}
          </div>
          {tasks.length ? (
            <ul className="ix-tasks qscroll">
              {tasks.map((t) => (
                <li key={t.key} className={`ix-task ${t.tone}`}>
                  <span className="ix-task-icon" aria-hidden>
                    <t.icon />
                  </span>
                  <p>
                    {t.count !== undefined && <b className="mono">{t.count}</b>} {t.text}
                  </p>
                  <Link to={t.to} className="ix-btn">
                    {t.action}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ix-empty">{loadingTasks ? "Cargando…" : "No hay pendientes. Las marcas están al día y cada huella tiene su empleado."}</p>
          )}
        </section>

        <section className="ix-card" style={{ gridArea: "late" }}>
          {NAVIDAD && <Campanas className="ix-nv-campanas" size={74} />}
          <div className="ix-head">
            <h2>
              <IconClock /> {hasLate ? "Más tiempo de llegada tarde" : "Hora de entrada"}
            </h2>
            <Link to={`/marcaciones?desde=${periodFrom}&hasta=${periodTo}`} className="ix-more">
              Ver detalle
            </Link>
          </div>
          {periodPunches.loading && !periodPunches.data ? (
            <p className="ix-empty">Cargando…</p>
          ) : hasLate ? (
            <LateRanking rows={periodRows} byId={byId} />
          ) : (
            <EntryTimes entries={entries} />
          )}
        </section>

        <section className="ix-card" style={{ gridArea: "area" }}>
          {NAVIDAD && <FlorPascua className="ix-nv-flor" size={86} />}
          <div className="ix-head">
            <h2>
              <IconUsers /> Planilla activa
            </h2>
            <span className="ix-count">{list.length ? `${list.length} personas` : ""}</span>
          </div>
          {employees.loading && !employees.data ? <p className="ix-empty">Cargando…</p> : <Headcount employees={list} />}
        </section>

        <section className="ix-card" style={{ gridArea: "docs" }}>
          {NAVIDAD && <MunecoNieve className="ix-nv-muneco" size={62} />}
          <div className="ix-head">
            <h2>
              <IconFile /> Expedientes
            </h2>
            <Link to="/empleados" className="ix-more">
              Ver empleados
            </Link>
          </div>
          {employees.loading && !employees.data ? <p className="ix-empty">Cargando…</p> : <Paperwork employees={list} />}
        </section>

        <section className="ix-card ix-cal" style={{ gridArea: "cal" }}>
          {NAVIDAD && <Acebo className="ix-nv-acebo" size={84} />}
          <MonthCalendar employees={list} events={events} loading={employees.loading || leave.loading} />
        </section>

        <section className="ix-card ix-bday" style={{ gridArea: "bday" }}>
          {NAVIDAD && <Regalo className="ix-nv-regalo" size={78} />}
          <div className="ix-head">
            <h2>
              <IconCake /> Cumpleaños de {MONTH_NAMES[Number(now.slice(5, 7)) - 1].toLowerCase()}
            </h2>
            {birthdays.length > 0 && <span className="ix-count">{birthdays.length}</span>}
          </div>
          <div className="ix-bdays qscroll">
            {birthdays.map((e) => {
              const isToday = e.birthday === now.slice(5);
              return (
                <Link key={e.id} to={`/empleados/${e.id}`} className={`ix-person${isToday ? " today" : ""}`}>
                  <span className="ix-avatar" aria-hidden>
                    {initials(e.full_name)}
                  </span>
                  <span className="ix-grow">
                    <b className="ix-ellipsis">{e.full_name}</b>
                    <small className="ix-ellipsis">{e.position ?? areaLabel(e)}</small>
                  </span>
                  <span className="ix-date">{isToday ? "Hoy" : fmtBirthday(e.birthday!)}</span>
                </Link>
              );
            })}
            {!birthdays.length && <p className="ix-empty">{employees.loading ? "Cargando…" : "Nadie cumple años este mes, o falta la fecha de cumpleaños en las fichas."}</p>}
          </div>
        </section>
      </div>
    </div>
  );
}

function Kpi({ icon, value, label, badge, spark, to, text }: { icon: React.ReactNode; value?: number | string; label: string; badge?: string; spark?: React.ReactNode; to?: string; text?: boolean }) {
  const body = (
    <>
      {NAVIDAD && <CopeteNieve />}
      <span className="ix-kpi-icon" aria-hidden>
        {icon}
      </span>
      <span className="ix-kpi-body">
        <b className={`mono${text ? " text" : ""}`}>{value ?? "—"}</b>
        <span>{label}</span>
      </span>
      {badge && <span className="ix-kpi-badge">{badge}</span>}
      {spark && <span className="ix-kpi-spark">{spark}</span>}
      {text && to && <IconChevronRight className="ix-kpi-go" aria-hidden />}
    </>
  );
  return to ? (
    <Link to={to} className="ix-kpi">
      {body}
    </Link>
  ) : (
    <div className="ix-kpi">{body}</div>
  );
}

/** Cuenta regresiva al aguinaldo. Se actualiza sola cada segundo y desaparece pasado el día. */
function AguinaldoKpi() {
  const now = useNow(1000);
  const inicio = Date.parse(`${AGUINALDO}T00:00:00-06:00`); // El Salvador: UTC-6 todo el año
  const falta = inicio - now.getTime();
  if (falta <= -86_400_000) return null;
  const fecha = new Intl.DateTimeFormat("es-SV", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date(inicio + 6 * 3_600_000));
  const dos = (n: number) => String(n).padStart(2, "0");
  let valor: string;
  if (falta <= 0) valor = "¡Hoy!";
  else {
    const s = Math.floor(falta / 1000);
    const d = Math.floor(s / 86_400);
    valor = `${d > 0 ? `${d} ${d === 1 ? "día" : "días"} ` : ""}${dos(Math.floor((s % 86_400) / 3600))}:${dos(Math.floor((s % 3600) / 60))}:${dos(s % 60)}`;
  }
  return (
    <div className="ix-kpi ix-kpi-aguinaldo" role="timer" aria-live="off">
      {NAVIDAD && <CopeteNieve />}
      <span className="ix-kpi-icon" aria-hidden>
        <Regalo size={30} />
      </span>
      <span className="ix-kpi-body">
        <b className="mono">{valor}</b>
        <span>{falta <= 0 ? "Hoy se entrega el aguinaldo" : `Para el aguinaldo · ${fecha}`}</span>
      </span>
    </div>
  );
}

/** Buscador de empleados activos por nombre o número de huella; abre la ficha. */
function EmployeeSearch({ employees }: { employees: Employee[] }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const term = fold(q.trim());
  const hits = term ? employees.filter((e) => fold(e.full_name).includes(term) || String(e.badge_number ?? "") === term).slice(0, 7) : [];
  const go = (e: Employee) => {
    setQ("");
    setOpen(false);
    navigate(`/empleados/${e.id}`);
  };

  return (
    <div
      className="ix-search"
      ref={box}
      onBlur={(ev) => {
        if (!box.current?.contains(ev.relatedTarget as Node)) setOpen(false);
      }}
    >
      <IconSearch aria-hidden />
      <input
        type="search"
        value={q}
        placeholder="Buscar empleado por nombre o huella…"
        aria-label="Buscar empleado"
        role="combobox"
        aria-expanded={open && hits.length > 0}
        aria-controls="ix-search-list"
        onChange={(e) => {
          setQ(e.target.value);
          setSel(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setSel((s) => Math.min(hits.length - 1, s + 1));
          else if (e.key === "ArrowUp") setSel((s) => Math.max(0, s - 1));
          else if (e.key === "Enter" && hits[sel]) go(hits[sel]);
          else if (e.key === "Escape") setOpen(false);
          else return;
          e.preventDefault();
        }}
      />
      {open && term && (
        <ul className="ix-search-list" id="ix-search-list" role="listbox">
          {hits.map((e, i) => (
            <li key={e.id} role="option" aria-selected={i === sel}>
              <button type="button" className={i === sel ? "on" : ""} onMouseEnter={() => setSel(i)} onClick={() => go(e)}>
                <span className="ix-avatar sm" aria-hidden>
                  {initials(e.full_name)}
                </span>
                <span className="ix-grow">
                  <b className="ix-ellipsis">{e.full_name}</b>
                  <small className="ix-ellipsis">{e.position ?? areaLabel(e)}</small>
                </span>
                {e.badge_number && <small className="mono">#{e.badge_number}</small>}
              </button>
            </li>
          ))}
          {!hits.length && <li className="ix-search-none">Ningún empleado activo coincide con «{q.trim()}».</li>}
        </ul>
      )}
    </div>
  );
}

/** Calendario del mes con hoy marcado y un punto en los días con cumpleaños o aniversario de
 *  ingreso; debajo, los próximos eventos en una línea de tiempo. */
function MonthCalendar({ employees, events, loading }: { employees: Employee[]; events: HomeEvent[]; loading: boolean }) {
  const now = today();
  const [month, setMonth] = useState(now.slice(0, 7));
  const lead = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  const daysInMonth = Number(addDays(`${addDays(`${month}-28`, 4).slice(0, 8)}01`, -1).slice(8));
  const marked = useMemo(() => {
    const set = new Set<string>();
    for (const e of employees) {
      if (e.birthday?.slice(0, 2) === month.slice(5)) set.add(`${month}-${e.birthday.slice(3)}`);
      if (e.hire_date && e.hire_date.slice(5, 7) === month.slice(5) && e.hire_date.slice(0, 7) < month) set.add(`${month}-${e.hire_date.slice(8)}`);
    }
    return set;
  }, [employees, month]);
  const shift = (n: number) => setMonth(addDays(`${month}-15`, n * 30).slice(0, 7));
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];

  return (
    <>
      <div className="ix-head">
        <h2>
          <IconCalendar /> Calendario
        </h2>
        <span className="ix-cal-nav">
          {month !== now.slice(0, 7) && (
            <button type="button" className="ix-btn" onClick={() => setMonth(now.slice(0, 7))}>
              Hoy
            </button>
          )}
          <button type="button" className="ix-icon-btn" onClick={() => shift(-1)} aria-label="Mes anterior">
            <IconChevronLeft />
          </button>
          <button type="button" className="ix-icon-btn" onClick={() => shift(1)} aria-label="Mes siguiente">
            <IconChevronRight />
          </button>
        </span>
      </div>
      <p className="ix-cal-month" aria-live="polite">
        {MONTH_NAMES[Number(month.slice(5)) - 1]} {month.slice(0, 4)}
      </p>
      <div className="ix-cal-grid">
        {["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"].map((d) => (
          <span key={d} className="ix-cal-dow" aria-hidden>
            {d}
          </span>
        ))}
        {cells.map((d, i) =>
          d ? (
            <span
              key={d}
              className={`ix-cal-day${d === now ? " today" : ""}${marked.has(d) ? " marked" : ""}${d < now ? " past" : ""}${NAVIDAD && FIESTAS.includes(d.slice(5)) ? " fiesta" : ""}`}
              title={marked.has(d) ? "Cumpleaños o aniversario de ingreso" : undefined}
            >
              {Number(d.slice(8))}
            </span>
          ) : (
            <span key={`x${i}`} />
          ),
        )}
      </div>
      <h3 className="ix-events-title">Próximos eventos</h3>
      <ol className="ix-events qscroll">
        {events.map((ev) => (
          <li key={ev.key}>
            <span className="ix-event-date">{shortDate(ev.date)}</span>
            <span className="ix-grow">
              <span className="ix-ellipsis">{ev.title}</span>
              <small className="ix-ellipsis">{ev.detail}</small>
            </span>
          </li>
        ))}
        {!events.length && <li className="ix-empty">{loading ? "Cargando…" : "Sin cumpleaños, aniversarios ni ausencias en los próximos 30 días."}</li>}
      </ol>
    </>
  );
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0" />
    </svg>
  );
}

function BoltIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M13 2 3 14h9l-1 8 10-12h-9z" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  );
}
