import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { AREAS, DOCS, type Employee, type Lateness, type Punch } from "../lib/api";
import { addDays, fmtHms, fmtLongDate, localDate, TZ } from "../lib/format";

/* Gráficas de Inicio (tema oscuro neón). Colores de serie validados con el validador de la skill
 * dataviz contra la superficie #0d1f19: verde #0ea574 / naranja #d4760a / azul #5b8def (banda de
 * luz, croma, CVD ≥ 10). Los textos nunca van en el color de la serie. */

const weekday = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
export const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

/** Entrada de cada persona por día: su primera marca válida (las demás no cuentan). */
export interface Entry {
  date: string;
  key: string;
  minutes: number;
}

const hm = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });

export function entriesFrom(punches: Punch[]): Entry[] {
  const first = new Map<string, Entry>();
  for (const p of punches) {
    if (p.is_double_tap) continue;
    const date = localDate(p.punched_at);
    const who = p.employee ? `e${p.employee.id}` : `b${p.device_id}-${p.badge}`;
    const [h, m] = hm.format(new Date(p.punched_at)).split(":").map(Number);
    const minutes = h * 60 + m;
    const k = `${date}|${who}`;
    const prev = first.get(k);
    if (!prev || minutes < prev.minutes) first.set(k, { date, key: who, minutes });
  }
  return [...first.values()];
}

export const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(Math.round(minutes % 60)).padStart(2, "0")}`;

/** Hora media de entrada de cada día del periodo (para la mini gráfica del indicador). */
export function dailyEntryAvg(entries: Entry[]): number[] {
  const by = new Map<string, number[]>();
  for (const e of entries) by.set(e.date, [...(by.get(e.date) ?? []), e.minutes]);
  return [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([, m]) => m.reduce((t, x) => t + x, 0) / m.length);
}

/** Mini gráfica de línea sin ejes, solo para dar la tendencia de un indicador. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return null;
  const w = 120;
  const h = 36;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 3 - ((v - lo) / (hi - lo || 1)) * (h - 8)]);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg className="ix-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <polygon points={`0,${h} ${line} ${w},${h}`} className="ix-spark-area" />
      <polyline points={line} className="ix-spark-line" />
    </svg>
  );
}

interface DayStat {
  date: string;
  people: number;
  onTime: number;
  late: number;
  noShift: number;
  missing: number;
}

/** Anillo de porcentaje (puntualidad). */
function Ring({ value, label }: { value: number | null; label: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="ix-ring" role="img" aria-label={value === null ? `${label}: sin datos` : `${label}: ${value}%`}>
      <svg viewBox="0 0 128 128" aria-hidden>
        <circle cx="64" cy="64" r={r} className="ix-ring-track" />
        {value !== null && <circle cx="64" cy="64" r={r} className="ix-ring-fill" strokeDasharray={`${(value / 100) * c} ${c}`} />}
      </svg>
      <b>{value === null ? "—" : `${value}%`}</b>
    </div>
  );
}

/** Asistencia del periodo: puntualidad en anillo, dos cifras y las personas que marcaron cada día
 *  (a tiempo / tarde / sin turno asignado). */
export function AttendanceChart({ entries, lateness, range, loading }: { entries: Entry[]; lateness: Lateness[]; range: [string, string]; loading: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const days = useMemo<DayStat[]>(() => {
    const byDate = new Map<string, DayStat>();
    for (let d = range[0]; d <= range[1]; d = addDays(d, 1)) byDate.set(d, { date: d, people: 0, onTime: 0, late: 0, noShift: 0, missing: 0 });
    for (const e of entries) {
      const s = byDate.get(e.date);
      if (s) s.people++;
    }
    for (const l of lateness) {
      const s = byDate.get(l.date);
      if (!s) continue;
      if (!l.check_in) s.missing++;
      else if (l.late_minutes > 0) s.late++;
      else s.onTime++;
    }
    for (const s of byDate.values()) s.noShift = Math.max(0, s.people - s.onTime - s.late);
    return [...byDate.values()];
  }, [entries, lateness, range]);
  const peak = Math.max(1, ...days.map((d) => d.people));
  const step = peak <= 10 ? 5 : peak <= 40 ? 10 : peak <= 100 ? 20 : 50;
  const max = Math.ceil(peak / step) * step;
  const ticks = [max, max / 2, 0];
  const worked = days.filter((d) => d.people);
  const totalPeople = worked.reduce((t, d) => t + d.people, 0);
  const avg = worked.length ? Math.round(totalPeople / worked.length) : 0;
  const least = worked.reduce<DayStat | null>((b, d) => (!b || d.people < b.people ? d : b), null);
  const avgEntry = entries.length ? entries.reduce((t, e) => t + e.minutes, 0) / entries.length : 0;
  const withShift = days.reduce((t, d) => t + d.onTime + d.late, 0);
  const late = days.reduce((t, d) => t + d.late, 0);
  const missing = days.reduce((t, d) => t + d.missing, 0);
  const shown = hover !== null ? days[hover] : null;
  const dense = days.length > 16;

  return (
    <div className="ix-att">
      <div className="ix-att-ring">
        <Ring value={withShift ? pct(withShift - late, withShift) : null} label="Puntualidad" />
        <b>Puntualidad</b>
        <small>{withShift ? `${late} tarde, ${missing} turnos sin marca` : "Sin turnos asignados"}</small>
      </div>

      <dl className="ix-att-figs">
        <div>
          <dt>Personas por día</dt>
          <dd className="mono">{worked.length ? avg : "—"}</dd>
          <dd className="ix-att-note">{least ? `Máx: ${peak}, mín: ${least.people}` : "Sin marcas"}</dd>
        </div>
        <div>
          <dt>Hora media de entrada</dt>
          <dd className="mono">{entries.length ? clock(avgEntry) : "—"}</dd>
          <dd className="ix-att-note">
            {entries.length} entradas en {worked.length} días
          </dd>
        </div>
      </dl>

      <div className="ix-att-chart">
        <div className="ix-legend" aria-hidden>
          {withShift > 0 && (
            <>
              <span><i className="ix-sw s1" /> A tiempo</span>
              <span><i className="ix-sw s2" /> Tarde</span>
            </>
          )}
          <span><i className={`ix-sw ${withShift ? "s3" : "s1"}`} /> {withShift ? "Sin turno" : "Personas que marcaron"}</span>
        </div>

        {loading && !entries.length ? (
          <div className="ix-nodata">Cargando…</div>
        ) : !entries.length ? (
          <div className="ix-nodata">No hay marcas en este periodo. Suba el archivo del reloj para verlas aquí.</div>
        ) : (
          <div className="ix-plot" onMouseLeave={() => setHover(null)}>
            <div className="ix-yaxis" aria-hidden>
              {ticks.map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
            <div className="ix-bars">
              <div className="ix-gridlines" aria-hidden>
                {ticks.map((t) => (
                  <i key={t} />
                ))}
              </div>
              <div className="ix-cols" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
                {days.map((d, i) => (
                  <button
                    key={d.date}
                    type="button"
                    className={`ix-col${hover === i ? " on" : ""}${weekday(d.date) % 6 === 0 ? " weekend" : ""}`}
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    aria-label={`${fmtLongDate(d.date)}: ${d.people} personas marcaron`}
                  >
                    <span className="ix-stack">
                      <span className="ix-track" style={{ height: `${(d.people / max) * 100}%` }}>
                        {d.people > 0 && <span className="ix-cap" aria-hidden />}
                        {d.noShift > 0 && <span className={`ix-seg ${withShift ? "s3" : "s1"}`} style={{ flexGrow: d.noShift }} />}
                        {d.late > 0 && <span className="ix-seg s2" style={{ flexGrow: d.late }} />}
                        {d.onTime > 0 && <span className="ix-seg s1" style={{ flexGrow: d.onTime }} />}
                      </span>
                    </span>
                    <span className="ix-x">{!dense || i % 2 === 0 ? Number(d.date.slice(8)) : ""}</span>
                  </button>
                ))}
              </div>
              {shown && (
                <div className="ix-tip" style={{ left: `${((hover! + 0.5) / days.length) * 100}%` }} role="status">
                  <b>{fmtLongDate(shown.date)}</b>
                  <span>Marcaron <em>{shown.people}</em></span>
                  {shown.onTime + shown.late + shown.missing > 0 && (
                    <>
                      <span><i className="ix-sw s1" /> A tiempo <em>{shown.onTime}</em></span>
                      <span><i className="ix-sw s2" /> Tarde <em>{shown.late}</em></span>
                      <span>Turnos sin marca <em>{shown.missing}</em></span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {entries.length > 0 && (
          <details className="ix-table">
            <summary>Ver como tabla</summary>
            <div className="table-wrap">
              <table className="table dense">
                <thead>
                  <tr>
                    <th>Día</th>
                    <th className="num">Marcaron</th>
                    <th className="num">A tiempo</th>
                    <th className="num">Tarde</th>
                    <th className="num">Turnos sin marca</th>
                  </tr>
                </thead>
                <tbody>
                  {worked.map((d) => (
                    <tr key={d.date}>
                      <td>{fmtLongDate(d.date)}</td>
                      <td className="num">{d.people}</td>
                      <td className="num">{d.onTime}</td>
                      <td className="num">{d.late}</td>
                      <td className="num">{d.missing}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

/** A qué hora entra la gente: entradas del periodo por franja de 30 minutos (un solo tono). Se
 *  muestra en lugar del ranking cuando nadie llegó tarde. */
export function EntryTimes({ entries }: { entries: Entry[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const buckets = useMemo(() => {
    if (!entries.length) return [];
    const mins = entries.map((e) => e.minutes).sort((a, b) => a - b);
    // Recorta el 2 % de los extremos para que una marca suelta de madrugada no aplaste la gráfica.
    const lo = Math.floor(mins[Math.floor(mins.length * 0.02)] / 30) * 30;
    const hi = Math.floor(mins[Math.ceil(mins.length * 0.98) - 1] / 30) * 30;
    const out: { from: number; n: number }[] = [];
    for (let m = lo; m <= hi; m += 30) out.push({ from: m, n: 0 });
    for (const m of mins) {
      const i = Math.min(out.length - 1, Math.max(0, Math.floor((m - lo) / 30)));
      out[i].n++;
    }
    return out;
  }, [entries]);
  if (!buckets.length) return <p className="ix-empty">No hay entradas en este periodo.</p>;
  const max = Math.max(...buckets.map((b) => b.n));
  const peak = buckets.find((b) => b.n === max)!;
  const shown = hover !== null ? buckets[hover] : null;

  return (
    <div className="ix-he">
      <p className="ix-he-peak">
        <b className="mono">{clock(peak.from)}</b> es la franja con más entradas ({pct(peak.n, entries.length)}%).
      </p>
      <div className="ix-he-plot" onMouseLeave={() => setHover(null)}>
        {buckets.map((b, i) => (
          <button
            key={b.from}
            type="button"
            className={`ix-he-col${hover === i ? " on" : ""}`}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            aria-label={`De ${clock(b.from)} a ${clock(b.from + 30)}: ${b.n} entradas`}
          >
            <span style={{ height: `${(b.n / max) * 100}%` }} />
          </button>
        ))}
        {shown && (
          <div className="ix-tip" style={{ left: `${((hover! + 0.5) / buckets.length) * 100}%` }} role="status">
            <b>
              {clock(shown.from)} – {clock(shown.from + 30)}
            </b>
            <span>Entradas <em>{shown.n}</em></span>
          </div>
        )}
      </div>
      <div className="ix-he-axis" aria-hidden>
        <span>{clock(buckets[0].from)}</span>
        <span>{clock(buckets[Math.floor(buckets.length / 2)].from)}</span>
        <span>{clock(buckets[buckets.length - 1].from + 30)}</span>
      </div>
    </div>
  );
}

/** Quién acumula más tiempo de llegada tarde en el periodo, en orden. */
export function LateRanking({ rows, byId }: { rows: Lateness[]; byId: Map<number, Employee> }) {
  const top = useMemo(() => {
    const acc = new Map<number, { seconds: number; days: number }>();
    for (const l of rows) {
      if (!l.check_in || l.late_minutes <= 0) continue;
      const a = acc.get(l.employee_id) ?? { seconds: 0, days: 0 };
      a.seconds += l.late_seconds;
      a.days++;
      acc.set(l.employee_id, a);
    }
    return [...acc].sort((a, b) => b[1].seconds - a[1].seconds).slice(0, 20);
  }, [rows]);
  const max = Math.max(1, ...top.map(([, a]) => a.seconds));

  if (!top.length) return <p className="ix-empty">Nadie llegó tarde en este periodo.</p>;
  return (
    <ol className="ix-rank qscroll">
      {top.map(([id, a], i) => {
        const e = byId.get(id);
        return (
          <li key={id}>
            <Link to={`/empleados/${id}`} className="ix-rank-row" title={`${fmtHms(a.seconds)} de llegada tarde`}>
              <span className="ix-rank-n mono">{i + 1}</span>
              <span className="ix-ellipsis">{e?.full_name ?? `Empleado ${id}`}</span>
              <span className="ix-bar warm" aria-hidden>
                <i style={{ transform: `scaleX(${a.seconds / max})` }} />
              </span>
              <span className="ix-rank-val">
                <b className="mono">{fmtHms(a.seconds)}</b>
                <small>
                  {a.days} {a.days === 1 ? "día" : "días"}
                </small>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/** Plantilla activa por área: cantidad y porcentaje de cada una, y una barra 100 %. */
export function Headcount({ employees }: { employees: Employee[] }) {
  const total = employees.length;
  const byArea = AREAS.map((a, i) => ({ ...a, n: employees.filter((e) => e.area === a.area).length, slot: i + 1 }));
  if (!total) return <p className="ix-empty">No hay empleados activos.</p>;
  return (
    <div className="ix-hh">
      <ul className="ix-hh-legend">
        {byArea.map((a) => (
          <li key={a.area}>
            <Link to={`/empleados/${a.slug}`}>
              <i className={`ix-dot s${a.slot}`} />
              <span>{a.label}</span>
              <b className="mono">{a.n}</b>
              <small className="mono">{pct(a.n, total)}%</small>
            </Link>
          </li>
        ))}
      </ul>
      <div className="ix-hh-bar" role="img" aria-label={byArea.map((a) => `${a.label}: ${a.n}`).join(", ")}>
        {byArea
          .filter((a) => a.n)
          .map((a) => (
            <span key={a.area} className={`ix-seg s${a.slot}`} style={{ flexGrow: a.n }} title={`${a.label}: ${a.n}`} />
          ))}
      </div>
    </div>
  );
}

/** Expediente: qué parte de la plantilla lo tiene completo y cuánto falta de cada documento. */
export function Paperwork({ employees }: { employees: Employee[] }) {
  const total = employees.length;
  const complete = employees.filter((e) => DOCS.every(([k]) => e[k])).length;
  if (!total) return <p className="ix-empty">No hay empleados activos.</p>;
  return (
    <div className="ix-hp">
      <div className="ix-hp-main">
        <div className="ix-hp-head">
          <b className="mono">{pct(complete, total)}%</b>
          <span>
            de la plantilla tiene el expediente completo ({complete} de {total})
          </span>
        </div>
        <span className="ix-bar thick" aria-hidden>
          <i style={{ transform: `scaleX(${complete / total})` }} />
        </span>
      </div>
      <ul className="ix-hp-list">
        {DOCS.map(([k, label]) => {
          const missing = employees.filter((e) => !e[k]).length;
          return (
            <li key={k}>
              <span>{label}</span>
              <b className="mono">{pct(total - missing, total)}%</b>
              <small>{missing ? `faltan ${missing}` : "completo"}</small>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
