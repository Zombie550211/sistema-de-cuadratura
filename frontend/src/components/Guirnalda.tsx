import { useId, type CSSProperties } from "react";

/** Guirnalda de luces cálidas colgando en arcos. Es lo único que se mueve en el tema navideño:
 *  cada foco respira con un retraso propio, así la luz recorre la guirnalda. */

const W = 1600;
const COLORES = ["#ffd27a", "#e8423f", "#ffe9b8", "#d4a64a", "#e8423f", "#ffd27a", "#fff1d0"];

/** Punto de un arco colgante entre (x0, y) y (x1, y) con caída `sag` (parábola, a la vista igual que la catenaria). */
const enArco = (x0: number, x1: number, y: number, sag: number, t: number) => ({
  x: x0 + (x1 - x0) * t,
  y: y + 4 * sag * t * (1 - t),
});

export function Guirnalda({ className, arcos = 5, focos = 7, sag = 46, y = 8 }: {
  className?: string;
  arcos?: number;
  focos?: number;
  sag?: number;
  y?: number;
}) {
  const halo = `gz-halo-${useId().replace(/:/g, "")}`;
  const ancho = W / arcos;
  const cables: string[] = [];
  const bulbs: { x: number; y: number; a: number; c: string; i: number }[] = [];
  let i = 0;
  for (let k = 0; k < arcos; k++) {
    const x0 = k * ancho;
    const x1 = x0 + ancho;
    const s = sag * (k % 2 ? 0.82 : 1);
    cables.push(`M${x0} ${y} Q${(x0 + x1) / 2} ${y + 2 * s} ${x1} ${y}`);
    for (let j = 1; j <= focos; j++) {
      const t = j / (focos + 1);
      const p = enArco(x0, x1, y, s, t);
      // El foco cuelga perpendicular al cable: se inclina según la pendiente en ese punto.
      const slope = (4 * s * (1 - 2 * t)) / ancho;
      bulbs.push({ ...p, a: (Math.atan(slope) * 180) / Math.PI, c: COLORES[i % COLORES.length], i: i++ });
    }
  }

  return (
    <svg aria-hidden className={`gz ${className ?? ""}`} viewBox={`0 0 ${W} ${y + 2 * sag + 40}`} preserveAspectRatio="xMidYMin slice">
      <defs>
        <radialGradient id={halo}>
          <stop offset="0" stopColor="#fff3d6" stopOpacity="0.9" />
          <stop offset="0.35" stopColor="#ffcf73" stopOpacity="0.35" />
          <stop offset="1" stopColor="#ffcf73" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g fill="none" className="gz-cable" strokeWidth="2.2">
        {cables.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      {bulbs.map((b) => (
        <g key={b.i} transform={`translate(${b.x} ${b.y}) rotate(${b.a})`}>
          <circle className="gz-halo" r="26" cy="16" fill={`url(#${halo})`} style={{ "--d": `${(b.i * 0.37) % 4}s` } as CSSProperties} />
          <rect x="-3.2" y="0" width="6.4" height="6" rx="1.2" fill="#3b4a40" />
          <ellipse className="gz-bulb" cx="0" cy="14" rx="5.4" ry="9" fill={b.c} style={{ "--d": `${(b.i * 0.37) % 4}s` } as CSSProperties} />
          <ellipse cx="-1.8" cy="10.5" rx="1.4" ry="3" fill="#fff" opacity="0.55" />
        </g>
      ))}
    </svg>
  );
}
