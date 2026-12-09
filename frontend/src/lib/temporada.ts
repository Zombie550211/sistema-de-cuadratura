/** Tema de temporada. La Navidad se activa sola del 15 de noviembre al 6 de enero (hora de El Salvador);
 *  fuera de esas fechas el sistema vuelve a su diseño de siempre sin tocar código. */
import { TZ } from "./format";

function navidadActiva(d: Date): boolean {
  const [m, day] = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, month: "numeric", day: "numeric" })
    .formatToParts(d)
    .filter((p) => p.type !== "literal")
    .map((p) => Number(p.value));
  return (m === 11 && day >= 15) || m === 12 || (m === 1 && day <= 6);
}

export const NAVIDAD = navidadActiva(new Date());

if (NAVIDAD && typeof document !== "undefined") document.documentElement.dataset.tema = "navidad";

/** Día de entrega del aguinaldo (hora de El Salvador). Inicio muestra la cuenta regresiva hasta
 *  ese día, "¡Hoy!" durante el día y la oculta desde el día siguiente. Cámbiala cada año. */
export const AGUINALDO = "2026-12-11";
