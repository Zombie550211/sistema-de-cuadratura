import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { IconChevronLeft, IconFile } from "../components/Icons";
import { api } from "../lib/api";
import { fmtDate, fmtMinutes, fmtShortDay } from "../lib/format";
import { importarConRecarga } from "../lib/importarConRecarga";
import { downloadBlob } from "../lib/tableImage";
import type { PdfCell, PdfSection } from "../lib/tablePdf";
import { useAsync } from "../lib/useAsync";

/** Respuesta de GET /employees/{id}/record. */
interface Record_ {
  empleado: {
    id: number; nombre: string; user_code: string | null; cargo: string | null; area: string; equipo: string | null;
    estado: "activo" | "inactivo"; ingreso: string | null; baja: string | null; motivo_baja: string | null; dui: string | null;
    huella: string | null; huella_local: string | null;
  };
  desde: string;
  hasta: string;
  resumen: {
    dias_con_horario: number; dias_marcados: number; dias_tarde: number; minutos_tarde: number; no_se_presento: number;
    incapacidad: number; vacacion: number; compensatorio: number; libre: number; suspendido: number;
    compensatorios_ganados: number; compensatorios_saldo: number;
  };
  periodos: { fecha: string; tipo: "alta" | "baja" | "reingreso"; detalle: string; por?: string | null }[];
  huellas: { local: string; numero: string; desde: string; hasta: string | null; motivo: string | null }[];
  dias: {
    fecha: string; horario: string | null; origen_horario: string | null; ausencia: string | null; nota: string | null;
    marcas: { hora: string; local: string | null; manual: string | null; corregida: boolean }[];
    entrada: string | null; salida: string | null; tarde_minutos: number; no_se_presento: boolean;
  }[];
  compensatorios: { fecha: string; asueto: string; estado: string }[];
  compensatorios_tomados: { fecha: string; nota: string | null }[];
  vacaciones: { periodo: string; dias_trabajados: number; liquidado: boolean; nota: string | null }[];
  cambios: { fecha: string; accion: string; detalle: string | null; por: string | null }[];
  constancias: { fecha: string; tipo: string; salario: string }[];
}

const TABS = [
  ["dias", "Día a día"],
  ["periodos", "Altas y bajas"],
  ["huellas", "Huellas"],
  ["compensatorios", "Compensatorios"],
  ["vacaciones", "Vacaciones"],
  ["cambios", "Cambios en la ficha"],
] as const;
type Tab = (typeof TABS)[number][0];

const TIPO = { alta: "Ingreso", baja: "Baja", reingreso: "Reingreso" } as const;

function marcasTexto(d: Record_["dias"][number]) {
  return d.marcas
    .map((m) => `${m.hora}${m.local ? ` ${m.local}` : ""}${m.manual ? ` (${m.manual === "presente" ? "sí se presentó" : "repuso"})` : ""}${m.corregida ? " (corregida)" : ""}`)
    .join(" · ");
}

function estadoDia(d: Record_["dias"][number]): string {
  if (d.ausencia) return d.ausencia;
  if (d.no_se_presento) return "No se presentó";
  if (d.tarde_minutos) return `Tarde ${fmtMinutes(d.tarde_minutos)}`;
  if (d.marcas.length) return "A tiempo";
  return d.horario ? "Pendiente" : "—";
}

/** Ruta /empleados/:id/record: todo el record laboral del empleado, del día 1 a la baja (o a hoy). */
export function RecordLaboralPage() {
  const { id } = useParams();
  const rec = useAsync(() => api.get<Record_>(`/employees/${id}/record`), [id]);
  const [tab, setTab] = useState<Tab>("dias");
  const [soloIncidencias, setSoloIncidencias] = useState(false);
  const [exportando, setExportando] = useState(false);

  const dias = useMemo(() => {
    const todos = [...(rec.data?.dias ?? [])].reverse(); // lo más reciente arriba
    return soloIncidencias ? todos.filter((d) => d.ausencia || d.no_se_presento || d.tarde_minutos) : todos;
  }, [rec.data, soloIncidencias]);

  if (rec.error) return <div className="page"><div className="alert">{rec.error}</div></div>;
  const r = rec.data;
  if (!r) {
    return (
      <div className="center-screen" style={{ minHeight: 240 }}>
        <div className="spinner" />
      </div>
    );
  }
  const e = r.empleado;
  const s = r.resumen;

  async function exportar() {
    if (!r) return;
    setExportando(true);
    try {
      const { marcacionesPdf } = await importarConRecarga(() => import("../lib/tablePdf"));
      const c = (text: string | number | null | undefined, extra: Partial<PdfCell> = {}): PdfCell => ({ text: text == null || text === "" ? "—" : String(text), ...extra });
      const resumen: PdfSection = {
        title: "",
        subtitle: [e.cargo, e.equipo, e.user_code, e.dui ? `DUI ${e.dui}` : null].filter(Boolean).join(" · "),
        columns: ["Concepto", "Valor"],
        rows: [
          [c("Estado"), c(e.estado === "activo" ? "Activo" : `Inactivo${e.motivo_baja ? ` — ${e.motivo_baja}` : ""}`, { danger: e.estado !== "activo" })],
          [c("Ingreso"), c(e.ingreso && fmtDate(e.ingreso))],
          [c("Baja"), c(e.baja && fmtDate(e.baja))],
          [c("Huella asignada"), c(e.huella && e.huella_local ? `${e.huella_local} · ${e.huella}${e.estado === "activo" ? "" : " (pasiva)"}` : null)],
          [c("Días con horario"), c(s.dias_con_horario)],
          [c("Días con marcas"), c(s.dias_marcados)],
          [c("Llegadas tarde"), c(`${s.dias_tarde} días`, { sub: `Total ${fmtMinutes(s.minutos_tarde)}` })],
          [c("No se presentó"), c(s.no_se_presento, { danger: s.no_se_presento > 0 })],
          [c("Incapacidad / Vacación / Compensatorio"), c(`${s.incapacidad} / ${s.vacacion} / ${s.compensatorio} días`)],
          [c("Compensatorios ganados (saldo)"), c(`${s.compensatorios_ganados} (saldo ${s.compensatorios_saldo})`)],
        ],
      };
      const detalles: PdfSection[] = [
        { title: "Altas, bajas y reingresos", columns: ["Fecha", "Movimiento", "Detalle", "Registrado por"],
          rows: r.periodos.map((p) => [c(fmtDate(p.fecha)), c(TIPO[p.tipo], { danger: p.tipo === "baja" }), c(p.detalle), c(p.por)]) },
        { title: "Historial de huellas", columns: ["Local", "Huella", "Desde", "Hasta", "Motivo"],
          rows: r.huellas.map((h) => [c(h.local), c(h.numero), c(fmtDate(h.desde)), c(h.hasta ? fmtDate(h.hasta) : "Vigente"), c(h.motivo)]) },
        { title: "Día a día", subtitle: `${fmtDate(r.desde)} – ${fmtDate(r.hasta)}`,
          columns: ["Fecha", "Horario", "Entrada", "Salida", "Estado", "Marcas", "Nota"],
          rows: [...r.dias].map((d) => [
            c(`${fmtShortDay(d.fecha)} ${fmtDate(d.fecha)}`), c(d.horario), c(d.entrada), c(d.salida),
            c(estadoDia(d), { danger: d.no_se_presento || d.tarde_minutos > 0, muted: !!d.ausencia }), c(marcasTexto(d) || null), c(d.nota),
          ]) },
        { title: "Compensatorios", columns: ["Asueto", "Fecha", "Estado"],
          rows: [...r.compensatorios.map((x) => [c(x.asueto), c(fmtDate(x.fecha)), c(x.estado)]),
            ...r.compensatorios_tomados.map((x) => [c("Día compensatorio tomado"), c(fmtDate(x.fecha)), c(x.nota)])] },
        { title: "Vacaciones", columns: ["Periodo", "Días trabajados", "Liquidado", "Nota"],
          rows: r.vacaciones.map((v) => [c(fmtDate(v.periodo)), c(v.dias_trabajados), c(v.liquidado ? "Sí" : "No"), c(v.nota)]) },
        { title: "Cambios en la ficha", columns: ["Fecha", "Acción", "Detalle", "Por"],
          rows: r.cambios.map((x) => [c(x.fecha), c(x.accion), c(x.detalle), c(x.por)]) },
      ].filter((sec) => sec.rows.length);
      const blob = await marcacionesPdf({
        title: `Record laboral — ${e.nombre}`,
        period: `Del ${fmtDate(r.desde)} al ${fmtDate(r.hasta)}`,
        summary: resumen,
        details: detalles,
        footer: "Record laboral generado por el sistema de asistencia. Incluye horarios, marcaciones, ausencias, compensatorios, vacaciones y cambios de la ficha.",
      });
      downloadBlob(blob, `record-laboral-${e.nombre.toLowerCase().replace(/\s+/g, "-")}.pdf`);
    } catch (err) {
      alert(`No se pudo exportar: ${(err as Error).message}`);
    } finally {
      setExportando(false);
    }
  }

  return (
    <div className="page">
      <Link to={`/empleados/${e.id}`} className="back-link">
        <IconChevronLeft width={16} height={16} /> Ficha de {e.nombre}
      </Link>

      <div className="card">
        <div className="card-head">
          <div>
            <h1 style={{ margin: 0 }}>Record laboral</h1>
            <div className="muted">
              {e.nombre} · {[e.cargo, e.equipo].filter(Boolean).join(" · ")} · del {fmtDate(r.desde)} al {fmtDate(r.hasta)}
            </div>
            <div className="ids" style={{ marginTop: 8 }}>
              <span className={`badge${e.estado === "activo" ? "" : " danger"}`}>{e.estado}</span>
              {e.huella && e.huella_local && (
                <span className={`badge${e.estado === "activo" ? " accent" : ""}`}>
                  Huella {e.huella_local} · {e.huella}{e.estado === "activo" ? "" : " (pasiva)"}
                </span>
              )}
              {e.motivo_baja && <span className="badge">{e.motivo_baja}</span>}
            </div>
          </div>
          <button className="btn" onClick={exportar} disabled={exportando}>
            <IconFile /> {exportando ? "Exportando…" : "Exportar PDF"}
          </button>
        </div>
      </div>

      <div className="stats six">
        <Stat label="Días con horario" value={s.dias_con_horario} />
        <Stat label="Días con marcas" value={s.dias_marcados} />
        <Stat label="Llegadas tarde" value={s.dias_tarde} hint={`Total ${fmtMinutes(s.minutos_tarde)}`} />
        <Stat label="No se presentó" value={s.no_se_presento} />
        <Stat label="Incapacidad · Vacación" value={`${s.incapacidad} · ${s.vacacion}`} hint="días" />
        <Stat label="Compensatorios" value={s.compensatorios_ganados} hint={`${s.compensatorio} tomados · saldo ${s.compensatorios_saldo}`} />
      </div>

      <div className="card">
        <div className="card-head" style={{ flexWrap: "wrap", gap: 8 }}>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            {TABS.map(([key, label]) => (
              <button key={key} className={`btn sm${tab === key ? "" : " ghost"}`} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>
          {tab === "dias" && (
            <label className="row" style={{ gap: 6 }}>
              <input type="checkbox" checked={soloIncidencias} onChange={(ev) => setSoloIncidencias(ev.target.checked)} />
              <span className="caption">Solo incidencias (tarde, ausencias, no se presentó)</span>
            </label>
          )}
        </div>
        <div className="table-wrap">
          <table className="table dense">
            {tab === "dias" && (
              <>
                <thead><tr><th>Fecha</th><th>Horario</th><th>Entrada</th><th>Salida</th><th>Estado</th><th>Marcas</th><th>Nota</th></tr></thead>
                <tbody>
                  {dias.map((d) => (
                    <tr key={d.fecha}>
                      <td className="mono">{fmtShortDay(d.fecha)} {fmtDate(d.fecha)}</td>
                      <td className="mono">{d.horario ?? "—"}</td>
                      <td className="mono">{d.entrada ?? "—"}</td>
                      <td className="mono">{d.salida ?? "—"}</td>
                      <td>
                        <span className={`badge${d.no_se_presento || d.tarde_minutos ? " danger" : d.ausencia ? "" : d.marcas.length ? " accent" : ""}`}>{estadoDia(d)}</span>
                      </td>
                      <td className="caption">{marcasTexto(d) || "—"}</td>
                      <td className="caption">{d.nota ?? ""}</td>
                    </tr>
                  ))}
                  {!dias.length && <tr><td colSpan={7} className="muted">Sin días que mostrar</td></tr>}
                </tbody>
              </>
            )}
            {tab === "periodos" && (
              <>
                <thead><tr><th>Fecha</th><th>Movimiento</th><th>Detalle</th><th>Registrado por</th></tr></thead>
                <tbody>
                  {r.periodos.map((p, i) => (
                    <tr key={i}>
                      <td className="mono">{fmtDate(p.fecha)}</td>
                      <td><span className={`badge${p.tipo === "baja" ? " danger" : " accent"}`}>{TIPO[p.tipo]}</span></td>
                      <td>{p.detalle}</td>
                      <td className="caption">{p.por ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </>
            )}
            {tab === "huellas" && (
              <>
                <thead><tr><th>Local</th><th>Huella</th><th>Desde</th><th>Hasta</th><th>Motivo</th></tr></thead>
                <tbody>
                  {r.huellas.map((h, i) => (
                    <tr key={i}>
                      <td>{h.local}</td>
                      <td className="mono">{h.numero}</td>
                      <td className="mono">{fmtDate(h.desde)}</td>
                      <td>{h.hasta ? <span className="mono">{fmtDate(h.hasta)}</span> : <span className="badge accent">Vigente</span>}</td>
                      <td className="caption">{h.motivo ?? "—"}</td>
                    </tr>
                  ))}
                  {!r.huellas.length && <tr><td colSpan={5} className="muted">Sin huella asignada</td></tr>}
                </tbody>
              </>
            )}
            {tab === "compensatorios" && (
              <>
                <thead><tr><th>Asueto trabajado</th><th>Fecha</th><th>Estado</th></tr></thead>
                <tbody>
                  {r.compensatorios.map((x, i) => (
                    <tr key={i}><td>{x.asueto}</td><td className="mono">{fmtDate(x.fecha)}</td><td>{x.estado}</td></tr>
                  ))}
                  {r.compensatorios_tomados.map((x, i) => (
                    <tr key={`t${i}`}><td>Día compensatorio tomado</td><td className="mono">{fmtDate(x.fecha)}</td><td className="caption">{x.nota ?? ""}</td></tr>
                  ))}
                  {!r.compensatorios.length && !r.compensatorios_tomados.length && <tr><td colSpan={3} className="muted">Sin compensatorios</td></tr>}
                </tbody>
              </>
            )}
            {tab === "vacaciones" && (
              <>
                <thead><tr><th>Periodo</th><th className="num">Días trabajados</th><th>Liquidado</th><th>Nota</th></tr></thead>
                <tbody>
                  {r.vacaciones.map((v, i) => (
                    <tr key={i}><td className="mono">{fmtDate(v.periodo)}</td><td className="num">{v.dias_trabajados}</td><td>{v.liquidado ? "Sí" : "No"}</td><td className="caption">{v.nota ?? ""}</td></tr>
                  ))}
                  {!r.vacaciones.length && <tr><td colSpan={4} className="muted">Sin periodos de vacaciones</td></tr>}
                </tbody>
              </>
            )}
            {tab === "cambios" && (
              <>
                <thead><tr><th>Fecha</th><th>Acción</th><th>Detalle</th><th>Por</th></tr></thead>
                <tbody>
                  {[...r.cambios].reverse().map((x, i) => (
                    <tr key={i}><td className="mono">{x.fecha}</td><td>{x.accion}</td><td className="caption">{x.detalle ?? "—"}</td><td className="caption">{x.por ?? "—"}</td></tr>
                  ))}
                  {!r.cambios.length && <tr><td colSpan={4} className="muted">Sin cambios registrados</td></tr>}
                </tbody>
              </>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="stat">
      <div className="bar" />
      <span className="label">{label}</span>
      <span className="value mono">{value}</span>
      {hint && <span className="stat-foot"><span className="caption">{hint}</span></span>}
    </div>
  );
}
