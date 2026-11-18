import { useState } from "react";

import { IconChevronLeft, IconChevronRight } from "./Icons";
import { Modal } from "./Modal";
import { addDays, fmtLongDate, today } from "../lib/format";

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Quincena (del 1 al 15 o del 16 a fin de mes) del día AAAA-MM-DD, como texto: «16–30 nov 2026». */
export function quincenaLabel(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const [from, to] = d <= 15 ? [1, 15] : [16, last];
  return `${from}–${to} ${SHORT[m - 1]} ${y}`;
}

export const fmtHours = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};

/** «Aplica para llegadas tarde»: calendario para elegir el día. Las horas se restan de las
 *  llegadas tarde de la quincena de ese día (en orden de fecha, hasta donde alcancen). */
export function AplicaTardanzaModal({
  title,
  what,
  hours,
  taken = [],
  onApply,
  onClose,
}: {
  title: string;
  /** Qué se aplica, p. ej. «Día de los Difuntos (02/11/2026)» o «1 día de vacación del período 2026–2027». */
  what: string;
  /** Texto de las horas que descuenta, p. ej. «8 h» o «las horas que marcó ese día (hasta 8 h)». */
  hours: string;
  /** Días ya aplicados (no se pueden elegir otra vez). */
  taken?: string[];
  onApply: (day: string) => Promise<void>;
  onClose: () => void;
}) {
  const now = today();
  const [month, setMonth] = useState(now.slice(0, 7));
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lead = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  const daysInMonth = Number(addDays(`${addDays(`${month}-28`, 4).slice(0, 8)}01`, -1).slice(8));
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  const shift = (n: number) => setMonth(addDays(`${month}-15`, n * 30).slice(0, 7));
  const sameQuincena = (d: string) => day !== null && d.slice(0, 7) === day.slice(0, 7) && (Number(d.slice(8)) <= 15) === (Number(day.slice(8)) <= 15);

  async function apply() {
    if (!day) return;
    setBusy(true);
    setError(null);
    try {
      await onApply(day);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal title={title} subtitle={`${what} · descuenta ${hours} de sus llegadas tarde.`} onClose={onClose} small>
      <div className="at-cal">
        <div className="month-cal-head">
          <button type="button" className="icon-btn" onClick={() => shift(-1)} aria-label="Mes anterior">
            <IconChevronLeft width={18} height={18} />
          </button>
          <b aria-live="polite">
            {MONTHS[Number(month.slice(5)) - 1]} {month.slice(0, 4)}
          </b>
          <button type="button" className="icon-btn" onClick={() => shift(1)} aria-label="Mes siguiente">
            <IconChevronRight width={18} height={18} />
          </button>
        </div>
        <div className="month-cal-grid" role="grid" aria-label="Elija el día">
          {["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"].map((d) => (
            <span key={d} className="month-cal-dow" aria-hidden>
              {d}
            </span>
          ))}
          {cells.map((d, i) =>
            d ? (
              <button
                key={d}
                type="button"
                className={`month-cal-day${d === day ? " on" : ""}${d === now ? " today" : ""}${sameQuincena(d) && d !== day ? " at-q" : ""}${taken.includes(d) ? " taken" : ""}`}
                disabled={taken.includes(d)}
                aria-pressed={d === day}
                aria-label={fmtLongDate(d)}
                title={taken.includes(d) ? "Ya está aplicado a llegadas tarde" : undefined}
                onClick={() => setDay(d)}
              >
                {Number(d.slice(8))}
              </button>
            ) : (
              <span key={`x${i}`} />
            ),
          )}
        </div>
        <p className="at-note">
          {day ? (
            <>
              <b>{fmtLongDate(day)}</b>: se descuenta de las llegadas tarde de la quincena del <b>{quincenaLabel(day)}</b>, en orden de fecha. Lo que
              sobre no pasa a otra quincena.
            </>
          ) : (
            "Elija el día. Las horas se descuentan de las llegadas tarde de la quincena de ese día."
          )}
        </p>
      </div>
      {error && <div className="alert">{error}</div>}
      <div className="modal-foot">
        <button type="button" className="btn ghost" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="btn" disabled={!day || busy} onClick={apply}>
          {busy ? "Aplicando…" : "Aplicar a llegadas tarde"}
        </button>
      </div>
    </Modal>
  );
}
