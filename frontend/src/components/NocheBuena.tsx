import { Guirnalda } from "./Guirnalda";

/** Escena del login en temporada navideña: noche verde pino, luna, bosque en dos planos y la
 *  guirnalda de luces arriba. Todo es SVG fijo (sin imágenes); solo se mueven los focos. */

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rndStars = seeded(20261224);
const STARS = Array.from({ length: 150 }, () => ({
  x: rndStars() * 1600,
  y: 90 + rndStars() * 470,
  r: 0.5 + rndStars() * 1.1,
  o: 0.25 + rndStars() * 0.6,
}));

/** Pino de tres pisos con la base centrada en (x, y). */
function pino(x: number, y: number, h: number) {
  const w = h * 0.42;
  const pisos = [0, 0.3, 0.55].map((f, i) => {
    const top = y - h + f * h;
    const base = y - h * (0.38 - i * 0.19);
    const ww = w * (0.55 + i * 0.25);
    return `M${x} ${top} L${x + ww} ${base} L${x - ww} ${base} Z`;
  });
  return pisos.join(" ") + ` M${x - h * 0.04} ${y - h * 0.02} h${h * 0.08} v${h * 0.06} h${-h * 0.08} Z`;
}

/** Línea de cresta suave y los pinos que crecen sobre ella. */
function bosque(seed: number, base: number, amp: number, n: number, hMin: number, hMax: number) {
  const rnd = seeded(seed);
  const cresta = (x: number) => base - amp * (0.5 + 0.5 * Math.sin(x / 260 + seed)) - amp * 0.35 * Math.sin(x / 97 + seed * 2);
  let tierra = `M0 900 L0 ${cresta(0)}`;
  for (let x = 20; x <= 1600; x += 20) tierra += ` L${x} ${cresta(x).toFixed(1)}`;
  tierra += " L1600 900 Z";
  const arboles = Array.from({ length: n }, (_, i) => {
    const x = (i + rnd() * 0.8) * (1600 / n);
    return pino(x, cresta(x) + 6, hMin + rnd() * (hMax - hMin));
  }).join(" ");
  return { tierra, arboles };
}

const LEJOS = bosque(3, 700, 70, 46, 46, 90);
const CERCA = bosque(7, 800, 60, 22, 110, 190);

export function NocheBuena() {
  return (
    <>
      <svg aria-hidden viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className="lg-bg">
        <defs>
          <linearGradient id="nb-cielo" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#030b08" />
            <stop offset="0.55" stopColor="#0a2219" />
            <stop offset="1" stopColor="#14382a" />
          </linearGradient>
          <radialGradient id="nb-luna">
            <stop offset="0" stopColor="#fff7e2" stopOpacity="0.5" />
            <stop offset="1" stopColor="#fff7e2" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="nb-nieve" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e9f1ec" stopOpacity="0.08" />
            <stop offset="0.25" stopColor="#e9f1ec" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect width="1600" height="900" fill="url(#nb-cielo)" />
        {STARS.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#f4f1e6" opacity={s.o} />
        ))}
        <circle cx="1290" cy="250" r="150" fill="url(#nb-luna)" />
        <circle cx="1290" cy="250" r="44" fill="#f3ecd7" />

        <path d={LEJOS.tierra} fill="#0c271d" />
        <path d={LEJOS.arboles} fill="#0c271d" />
        <path d={CERCA.tierra} fill="#06150f" />
        <path d={CERCA.tierra} fill="url(#nb-nieve)" />
        <path d={CERCA.arboles} fill="#06150f" />
      </svg>
      <Guirnalda className="lg-garland" arcos={5} focos={8} sag={60} />
    </>
  );
}
