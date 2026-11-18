import { useId, type CSSProperties } from "react";

/* Adornos navideños con volumen (Inicio). Todo es SVG con degradados: luz arriba a la izquierda,
 * sombra abajo a la derecha y un brillo especular, así se ven en 3D sin WebGL. Lo único que se
 * mueve son las bolas (se mecen) y la nevada; ambas usan solo transform, que no gasta CPU. */

const useUid = () => useId().replace(/:/g, "");

const TONOS = {
  rojo: ["#ff8a8a", "#d42a35", "#5c0a12"],
  oro: ["#fff1c2", "#d9a93f", "#5e3f09"],
  verde: ["#9ff0c8", "#17865a", "#04301d"],
  plata: ["#ffffff", "#b9c6cf", "#3d4a52"],
} as const;
type Tono = keyof typeof TONOS;

/** Bola de árbol: esfera con banda decorativa, tapa metálica y brillo. */
export function Esfera({ tono = "rojo", size = 56, style }: { tono?: Tono; size?: number; style?: CSSProperties }) {
  const id = useUid();
  const [luz, base, sombra] = TONOS[tono];
  return (
    <svg viewBox="0 0 100 118" width={size} height={size * 1.18} style={style} aria-hidden className="nv3-esfera">
      <defs>
        <radialGradient id={`e${id}`} cx="0.36" cy="0.32" r="0.75">
          <stop offset="0" stopColor={luz} />
          <stop offset="0.35" stopColor={base} />
          <stop offset="1" stopColor={sombra} />
        </radialGradient>
        <radialGradient id={`r${id}`} cx="0.5" cy="1" r="0.6">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`t${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#7a5a1c" />
          <stop offset="0.4" stopColor="#ffe7a6" />
          <stop offset="0.7" stopColor="#c9952e" />
          <stop offset="1" stopColor="#5e3f09" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="12" r="6" fill="none" stroke="#d9a93f" strokeWidth="3" />
      <circle cx="50" cy="72" r="42" fill={`url(#e${id})`} />
      {/* Banda que sigue la curvatura de la esfera. */}
      <path d="M10 66 Q50 86 90 66" fill="none" stroke="#ffe7a6" strokeOpacity="0.75" strokeWidth="5" />
      <path d="M12 80 Q50 98 88 80" fill="none" stroke="#ffe7a6" strokeOpacity="0.35" strokeWidth="2.5" />
      <circle cx="50" cy="72" r="42" fill={`url(#r${id})`} />
      <ellipse cx="34" cy="52" rx="11" ry="7" fill="#fff" opacity="0.75" transform="rotate(-35 34 52)" />
      <circle cx="44" cy="44" r="2.6" fill="#fff" opacity="0.9" />
      <rect x="38" y="17" width="24" height="15" rx="3" fill={`url(#t${id})`} />
      <path d="M40 22h20M40 27h20" stroke="#5e3f09" strokeOpacity="0.45" strokeWidth="1.2" />
    </svg>
  );
}

/** Racimo de bolas colgando de hilos, meciéndose cada una a su ritmo. */
export function BolasColgantes({ className }: { className?: string }) {
  const bolas: { tono: Tono; hilo: number; size: number; d: number }[] = [
    { tono: "plata", hilo: 18, size: 34, d: 0.6 },
    { tono: "oro", hilo: 40, size: 44, d: 0 },
    { tono: "verde", hilo: 24, size: 40, d: 2.3 },
    { tono: "rojo", hilo: 66, size: 58, d: 1.1 },
  ];
  return (
    <div className={`nv3-bolas ${className ?? ""}`} aria-hidden>
      {bolas.map((b, i) => (
        <span key={i} className="nv3-colgante" style={{ "--d": `${b.d}s` } as CSSProperties}>
          <i style={{ height: b.hilo }} />
          <Esfera tono={b.tono} size={b.size} />
        </span>
      ))}
    </div>
  );
}

/** Arbolito de tres pisos con luz lateral, bolitas y estrella brillante. */
export function Arbolito({ size = 72 }: { size?: number }) {
  const id = useUid();
  const bolita = (cx: number, cy: number, c: string) => (
    <g key={`${cx}-${cy}`}>
      <circle cx={cx} cy={cy} r="3.6" fill={c} />
      <circle cx={cx - 1.1} cy={cy - 1.2} r="1.1" fill="#fff" opacity="0.85" />
    </g>
  );
  return (
    <svg viewBox="0 0 100 124" width={size} height={size * 1.24} aria-hidden className="nv3-arbol">
      <defs>
        <linearGradient id={`a${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#3fd18f" />
          <stop offset="0.5" stopColor="#14814f" />
          <stop offset="1" stopColor="#063a22" />
        </linearGradient>
        <linearGradient id={`b${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#a8703a" />
          <stop offset="1" stopColor="#4a2a10" />
        </linearGradient>
        <radialGradient id={`s${id}`}>
          <stop offset="0" stopColor="#fff3c4" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffd36b" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="50" cy="118" rx="30" ry="4" fill="#000" opacity="0.35" />
      <rect x="43" y="100" width="14" height="16" rx="2" fill={`url(#b${id})`} />
      <path d="M50 52 L86 104 Q50 112 14 104 Z" fill={`url(#a${id})`} />
      <path d="M50 34 L78 80 Q50 88 22 80 Z" fill={`url(#a${id})`} />
      <path d="M50 16 L70 56 Q50 63 30 56 Z" fill={`url(#a${id})`} />
      {/* Bordes nevados de cada piso. */}
      <path d="M14 104 Q50 112 86 104" fill="none" stroke="#eef6f2" strokeOpacity="0.55" strokeWidth="2" />
      <path d="M22 80 Q50 88 78 80" fill="none" stroke="#eef6f2" strokeOpacity="0.5" strokeWidth="2" />
      <path d="M30 56 Q50 63 70 56" fill="none" stroke="#eef6f2" strokeOpacity="0.45" strokeWidth="2" />
      {bolita(36, 98, "#e8423f")}
      {bolita(62, 100, "#ffd27a")}
      {bolita(48, 76, "#ffd27a")}
      {bolita(64, 74, "#e8423f")}
      {bolita(40, 52, "#8fd3ff")}
      {bolita(56, 50, "#e8423f")}
      <circle cx="50" cy="15" r="16" fill={`url(#s${id})`} className="nv3-brillo" />
      <path d="M50 4 l3.2 6.6 7.2 1 -5.2 5 1.3 7.2 -6.5 -3.4 -6.5 3.4 1.3 -7.2 -5.2 -5 7.2 -1z" fill="#ffd36b" stroke="#fff3c4" strokeWidth="1" />
    </svg>
  );
}

/** Ramita de acebo: dos hojas con nervadura y tres bayas con brillo. */
export function Acebo({ size = 64, className }: { size?: number; className?: string }) {
  const id = useUid();
  const hoja = "M0 0 C6 -6 10 -4 14 -9 C16 -4 21 -4 24 -8 C25 -3 30 -2 34 -5 C33 1 38 3 40 4 C34 6 33 11 28 12 C27 8 21 9 18 12 C16 8 11 9 8 11 C8 6 3 4 0 0 Z";
  const baya = (cx: number, cy: number) => (
    <g key={`${cx}-${cy}`}>
      <circle cx={cx} cy={cy} r="6" fill={`url(#y${id})`} />
      <circle cx={cx - 2} cy={cy - 2.2} r="1.6" fill="#fff" opacity="0.85" />
    </g>
  );
  return (
    <svg viewBox="0 0 100 70" width={size} height={size * 0.7} aria-hidden className={className}>
      <defs>
        <linearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3cc985" />
          <stop offset="1" stopColor="#0a4a2c" />
        </linearGradient>
        <radialGradient id={`y${id}`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ff9a9a" />
          <stop offset="0.45" stopColor="#d42a35" />
          <stop offset="1" stopColor="#5c0a12" />
        </radialGradient>
      </defs>
      <g transform="translate(48 34) rotate(-160)">
        <path d={hoja} fill={`url(#h${id})`} stroke="#063a22" strokeWidth="0.8" />
        <path d="M2 1 Q20 3 38 4" stroke="#9ff0c8" strokeOpacity="0.6" strokeWidth="1" fill="none" />
      </g>
      <g transform="translate(52 34) rotate(-15)">
        <path d={hoja} fill={`url(#h${id})`} stroke="#063a22" strokeWidth="0.8" />
        <path d="M2 1 Q20 3 38 4" stroke="#9ff0c8" strokeOpacity="0.6" strokeWidth="1" fill="none" />
      </g>
      {baya(44, 38)}
      {baya(56, 38)}
      {baya(50, 28)}
    </svg>
  );
}

/** Caja de regalo en perspectiva isométrica con cinta y moño. */
export function Regalo({ size = 84, className }: { size?: number; className?: string }) {
  const id = useUid();
  return (
    <svg viewBox="0 0 100 112" width={size} height={size * 1.12} aria-hidden className={className}>
      <defs>
        <linearGradient id={`l${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#c62a35" />
          <stop offset="1" stopColor="#8f1520" />
        </linearGradient>
        <linearGradient id={`d${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#6e0e18" />
          <stop offset="1" stopColor="#4a0810" />
        </linearGradient>
        <linearGradient id={`c${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#ffe7a6" />
          <stop offset="1" stopColor="#b58322" />
        </linearGradient>
      </defs>
      <ellipse cx="50" cy="104" rx="40" ry="6" fill="#000" opacity="0.35" />
      {/* Caras: izquierda (luz), derecha (sombra) y tapa. */}
      <path d="M10 46 L50 66 L50 104 L10 84 Z" fill={`url(#l${id})`} />
      <path d="M50 66 L90 46 L90 84 L50 104 Z" fill={`url(#d${id})`} />
      <path d="M50 26 L90 46 L50 66 L10 46 Z" fill="#e0414b" />
      <path d="M50 26 L90 46 L50 66 L10 46 Z" fill="#fff" opacity="0.08" />
      {/* Cinta en las tres caras. */}
      <path d="M27 54.5 L33 57.5 L33 95.5 L27 92.5 Z" fill={`url(#c${id})`} />
      <path d="M67 57.5 L73 54.5 L73 92.5 L67 95.5 Z" fill="#a8761c" />
      <path d="M27 54.5 L67 34.5 L73 37.5 L33 57.5 Z" fill="#ffd77a" />
      <path d="M27 37.5 L33 34.5 L73 54.5 L67 57.5 Z" fill="#f2c55c" />
      {/* Moño. */}
      <path d="M50 46 C36 30 26 38 34 44 C38 47 46 47 50 46 Z" fill="#ffd77a" stroke="#b58322" strokeWidth="1" />
      <path d="M50 46 C64 30 74 38 66 44 C62 47 54 47 50 46 Z" fill="#f2c55c" stroke="#b58322" strokeWidth="1" />
      <ellipse cx="50" cy="46" rx="5" ry="3.5" fill="#ffe7a6" stroke="#b58322" strokeWidth="1" />
      <ellipse cx="40" cy="38" rx="3" ry="1.5" fill="#fff" opacity="0.6" transform="rotate(-30 40 38)" />
    </svg>
  );
}

/** Copete de nieve para el borde superior de una tarjeta: masa con goteos y sombra por debajo. */
export function CopeteNieve({ className }: { className?: string }) {
  const id = useUid();
  return (
    <svg viewBox="0 0 400 22" preserveAspectRatio="none" aria-hidden className={`nv3-nieve ${className ?? ""}`}>
      <defs>
        <linearGradient id={`n${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#e6f0ee" />
          <stop offset="1" stopColor="#a9c2bc" />
        </linearGradient>
      </defs>
      <path
        d="M0 0 H400 V6 C390 7 386 14 380 13 C373 12 372 7 360 8 C344 9 340 16 330 15 C322 14 320 8 300 8 C284 8 282 18 272 17 C264 16 266 9 248 9 C230 9 228 13 214 12 C202 11 200 7 182 8 C168 9 164 19 154 18 C146 17 148 9 128 9 C110 9 108 14 94 13 C80 12 82 7 64 8 C50 9 46 16 38 15 C30 14 30 8 18 8 C8 8 6 11 0 10 Z"
        fill={`url(#n${id})`}
      />
      <path d="M0 2 H400" stroke="#fff" strokeWidth="2" opacity="0.9" />
    </svg>
  );
}

/** Nevada suave sobre la página: dos capas de copos (cerca y lejos) que bajan a distinta
 *  velocidad. Cada capa es un solo elemento que se desplaza con transform, así el navegador mueve
 *  dos imágenes en lugar de decenas de copos sueltos. */
export function Nevada() {
  return (
    <div className="nv3-nevada" aria-hidden>
      <i className="nv3-capa lejos" />
      <i className="nv3-capa cerca" />
    </div>
  );
}

/* ---------- Más adornos ---------- */

/** Guirnalda de pino que sigue los mismos arcos que la de luces (misma geometría que Guirnalda):
 *  agujas en tres verdes (sombra, medio, luz), lazos rojos de terciopelo y piñas en las uniones, y
 *  bolitas en el punto más bajo de cada arco. Es estática. */
export function GuirnaldaPino({ arcos = 4, sag = 22, y = 8, className }: { arcos?: number; sag?: number; y?: number; className?: string }) {
  const id = useUid();
  const W = 1600;
  const ancho = W / arcos;
  const capas: string[] = ["", "", ""];
  let semilla = 7;
  const rnd = () => ((semilla = (semilla * 9301 + 49297) % 233280) / 233280);
  const uniones: number[] = [];
  const bajos: { x: number; y: number }[] = [];
  for (let k = 0; k < arcos; k++) {
    const x0 = k * ancho;
    const s = sag * (k % 2 ? 0.82 : 1);
    uniones.push(x0);
    bajos.push({ x: x0 + ancho / 2, y: y + s + 6 });
    for (let t = 0; t <= 1; t += 0.006) {
      const px = x0 + ancho * t;
      const py = y + 4 * s * t * (1 - t);
      for (let c = 0; c < 3; c++) {
        const ang = (rnd() * 2 - 1) * Math.PI;
        const len = 7 + rnd() * 9;
        const oy = c === 2 ? -3 : c === 0 ? 3 : 0;
        capas[c] += `M${px.toFixed(1)} ${(py + oy).toFixed(1)}l${(Math.cos(ang) * len).toFixed(1)} ${(Math.sin(ang) * len * 0.8).toFixed(1)}`;
      }
    }
  }
  uniones.push(W);
  return (
    <svg aria-hidden className={`gz ${className ?? ""}`} viewBox={`0 0 ${W} ${y + 2 * sag + 40}`} preserveAspectRatio="xMidYMin slice">
      <defs>
        <radialGradient id={`lz${id}`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ff7b84" />
          <stop offset="0.5" stopColor="#c21f2c" />
          <stop offset="1" stopColor="#5c0a12" />
        </radialGradient>
        <radialGradient id={`pb${id}`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff1c2" />
          <stop offset="0.4" stopColor="#d9a93f" />
          <stop offset="1" stopColor="#5e3f09" />
        </radialGradient>
        <linearGradient id={`pc${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#a8703a" />
          <stop offset="1" stopColor="#3e2310" />
        </linearGradient>
      </defs>
      <path d={capas[0]} stroke="#062a19" strokeWidth="2.6" strokeLinecap="round" />
      <path d={capas[1]} stroke="#13704a" strokeWidth="2.2" strokeLinecap="round" />
      <path d={capas[2]} stroke="#3fbf82" strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
      {bajos.map((b) => (
        <g key={b.x} transform={`translate(${b.x} ${b.y})`}>
          <circle r="7" fill={`url(#pb${id})`} />
          <circle cx="-2.2" cy="-2.4" r="1.8" fill="#fff" opacity="0.85" />
        </g>
      ))}
      {uniones.map((x) => (
        <g key={x} transform={`translate(${x} ${y + 4})`}>
          {/* Piñas detrás del lazo. */}
          <ellipse cx="-10" cy="16" rx="5" ry="9" fill={`url(#pc${id})`} transform="rotate(20 -10 16)" />
          <ellipse cx="10" cy="17" rx="5" ry="9" fill={`url(#pc${id})`} transform="rotate(-20 10 17)" />
          {/* Lazo: dos orejas, dos colas y el nudo. */}
          <path d="M0 0 C-10 -14 -26 -8 -20 4 C-16 10 -6 6 0 0 Z" fill={`url(#lz${id})`} />
          <path d="M0 0 C10 -14 26 -8 20 4 C16 10 6 6 0 0 Z" fill={`url(#lz${id})`} />
          <path d="M-2 2 L-12 26 L-6 23 L-3 28 Z" fill="#9e1824" />
          <path d="M2 2 L12 26 L6 23 L3 28 Z" fill="#7d121c" />
          <ellipse rx="5" ry="4.5" fill={`url(#lz${id})`} />
          <ellipse cx="-14" cy="-4" rx="3" ry="1.4" fill="#fff" opacity="0.4" transform="rotate(-30 -14 -4)" />
        </g>
      ))}
    </svg>
  );
}

/** Gorro de Santa con borde de peluche y pompón. */
export function GorroNavidad({ className }: { className?: string }) {
  const id = useUid();
  return (
    <svg viewBox="0 0 100 84" aria-hidden className={className}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff5a64" />
          <stop offset="0.55" stopColor="#c21f2c" />
          <stop offset="1" stopColor="#6a0b14" />
        </linearGradient>
        <linearGradient id={`f${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#b9cbc6" />
        </linearGradient>
        <radialGradient id={`p${id}`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#a9bfb9" />
        </radialGradient>
      </defs>
      <path d="M12 62 C16 32 40 6 70 8 C86 9 94 22 90 38 C84 30 76 28 68 32 C60 42 64 54 88 62 Z" fill={`url(#g${id})`} />
      <path d="M26 50 C32 30 48 16 66 14" fill="none" stroke="#fff" strokeOpacity="0.25" strokeWidth="4" strokeLinecap="round" />
      <path d="M8 60 Q14 54 22 58 Q30 52 38 58 Q46 52 54 58 Q62 52 70 58 Q78 52 86 58 Q94 56 92 66 Q94 76 84 74 Q76 80 68 74 Q60 80 52 74 Q44 80 36 74 Q28 80 20 74 Q8 78 8 68 Z" fill={`url(#f${id})`} />
      <circle cx="90" cy="40" r="10" fill={`url(#p${id})`} />
    </svg>
  );
}

/** Bastón de caramelo con franjas y brillo. */
export function Baston({ size = 56, className }: { size?: number; className?: string }) {
  const d = "M18 112 V40 A17 17 0 0 1 52 40 V48";
  return (
    <svg viewBox="0 0 70 120" width={size} height={size * 1.71} aria-hidden className={className}>
      <path d={d} transform="translate(3 3)" fill="none" stroke="#000" strokeOpacity="0.3" strokeWidth="14" strokeLinecap="round" />
      <path d={d} fill="none" stroke="#f4f7f6" strokeWidth="14" strokeLinecap="round" />
      <path d={d} fill="none" stroke="#d42a35" strokeWidth="14" strokeDasharray="7 9" />
      <path d={d} transform="translate(4 0)" fill="none" stroke="#000" strokeOpacity="0.18" strokeWidth="5" />
      <path d={d} transform="translate(-3.5 0)" fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="3" />
    </svg>
  );
}

/** Dos campanas doradas con lazo rojo. */
export function Campanas({ size = 80, className }: { size?: number; className?: string }) {
  const id = useUid();
  const campana = "M0 -26 C-14 -26 -16 -10 -18 6 C-19 14 -24 16 -24 21 H24 C24 16 19 14 18 6 C16 -10 14 -26 0 -26 Z";
  const una = (x: number, rot: number) => (
    <g transform={`translate(${x} 54) rotate(${rot})`}>
      <circle cy="25" r="5.5" fill="#8a6a2a" />
      <path d={campana} fill={`url(#c${id})`} />
      <path d="M-24 21 H24" stroke="#5e3f09" strokeWidth="2.5" />
      <path d="M-8 -18 C-12 -8 -13 4 -14 12" stroke="#fff" strokeOpacity="0.55" strokeWidth="3" fill="none" strokeLinecap="round" />
    </g>
  );
  return (
    <svg viewBox="0 0 110 90" width={size} height={size * 0.82} aria-hidden className={`nv3-campanas ${className ?? ""}`}>
      <defs>
        <radialGradient id={`c${id}`} cx="0.35" cy="0.3" r="0.85">
          <stop offset="0" stopColor="#fff1c2" />
          <stop offset="0.4" stopColor="#d9a93f" />
          <stop offset="1" stopColor="#5e3f09" />
        </radialGradient>
        <radialGradient id={`r${id}`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ff7b84" />
          <stop offset="0.5" stopColor="#c21f2c" />
          <stop offset="1" stopColor="#5c0a12" />
        </radialGradient>
      </defs>
      {una(36, 16)}
      {una(74, -16)}
      <path d="M55 22 C44 6 30 12 36 22 C40 28 50 26 55 22 Z" fill={`url(#r${id})`} />
      <path d="M55 22 C66 6 80 12 74 22 C70 28 60 26 55 22 Z" fill={`url(#r${id})`} />
      <path d="M53 24 L46 44 L51 41 L53 46 Z" fill="#9e1824" />
      <path d="M57 24 L64 44 L59 41 L57 46 Z" fill="#7d121c" />
      <ellipse cx="55" cy="22" rx="5" ry="4.5" fill={`url(#r${id})`} />
    </svg>
  );
}

/** Muñeco de nieve con sombrero de copa, bufanda y nariz de zanahoria. */
export function MunecoNieve({ size = 70, className }: { size?: number; className?: string }) {
  const id = useUid();
  return (
    <svg viewBox="0 0 100 130" width={size} height={size * 1.3} aria-hidden className={className}>
      <defs>
        <radialGradient id={`n${id}`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#e3eeeb" />
          <stop offset="1" stopColor="#8faaa3" />
        </radialGradient>
        <linearGradient id={`b${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#e8423f" />
          <stop offset="1" stopColor="#7d121c" />
        </linearGradient>
      </defs>
      <ellipse cx="50" cy="126" rx="34" ry="4" fill="#000" opacity="0.35" />
      <path d="M22 78 L4 62 M10 67 L4 70 M78 78 L96 60 M90 66 L97 68" stroke="#5a3a1c" strokeWidth="3" strokeLinecap="round" />
      <circle cx="50" cy="98" r="28" fill={`url(#n${id})`} />
      <circle cx="50" cy="56" r="20" fill={`url(#n${id})`} />
      <circle cx="50" cy="88" r="2.6" fill="#1b2a22" />
      <circle cx="50" cy="100" r="2.6" fill="#1b2a22" />
      <path d="M30 70 Q50 80 70 70 L70 76 Q50 86 30 76 Z" fill={`url(#b${id})`} />
      <path d="M60 76 L66 96 L58 95 Z" fill="#b4232f" />
      <circle cx="43" cy="52" r="2.4" fill="#1b2a22" />
      <circle cx="57" cy="52" r="2.4" fill="#1b2a22" />
      <path d="M50 57 L66 61 L50 61 Z" fill="#ef7d1a" />
      <path d="M43 65 Q50 69 57 65" stroke="#1b2a22" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeDasharray="0.1 3.4" />
      <rect x="30" y="36" width="40" height="5" rx="2" fill="#141c18" />
      <rect x="36" y="12" width="28" height="26" rx="3" fill="#1d2722" />
      <rect x="36" y="31" width="28" height="5" fill="#c21f2c" />
      <path d="M40 15 V33" stroke="#fff" strokeOpacity="0.15" strokeWidth="3" />
    </svg>
  );
}

/** Flor de pascua: brácteas rojas en dos coronas, hojas verdes detrás y centro dorado. */
export function FlorPascua({ size = 80, className }: { size?: number; className?: string }) {
  const id = useUid();
  const petalo = "M0 0 C8 -10 10 -28 0 -40 C-10 -28 -8 -10 0 0 Z";
  return (
    <svg viewBox="-50 -50 100 100" width={size} height={size} aria-hidden className={className}>
      <defs>
        <linearGradient id={`p${id}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#6a0b14" />
          <stop offset="0.5" stopColor="#c21f2c" />
          <stop offset="1" stopColor="#ff6b74" />
        </linearGradient>
        <linearGradient id={`h${id}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#063a22" />
          <stop offset="1" stopColor="#3cc985" />
        </linearGradient>
      </defs>
      {[20, 92, 164, 236, 308].map((a) => (
        <path key={`h${a}`} d={petalo} transform={`rotate(${a}) scale(1.05 1.15)`} fill={`url(#h${id})`} />
      ))}
      {[0, 72, 144, 216, 288].map((a) => (
        <path key={`a${a}`} d={petalo} transform={`rotate(${a})`} fill={`url(#p${id})`} />
      ))}
      {[36, 108, 180, 252, 324].map((a) => (
        <path key={`b${a}`} d={petalo} transform={`rotate(${a}) scale(0.7)`} fill={`url(#p${id})`} stroke="#5c0a12" strokeWidth="0.6" />
      ))}
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <circle key={`c${a}`} cx={Math.cos((a * Math.PI) / 180) * 4} cy={Math.sin((a * Math.PI) / 180) * 4} r="2.4" fill="#ffd36b" stroke="#8a6a2a" strokeWidth="0.6" />
      ))}
      <circle r="2.4" fill="#9ccc4a" />
    </svg>
  );
}

/** Destellos dorados que titilan en el fondo (solo opacidad y escala). */
const DESTELLOS = Array.from({ length: 22 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 91.17 + n * 37.71) * 24634.6345) % 1 + 1) % 1;
  return { x: r(1) * 100, y: r(2) * 100, s: 8 + r(3) * 10, d: -r(4) * 4 };
});

export function Destellos() {
  return (
    <div className="nv3-destellos" aria-hidden>
      {DESTELLOS.map((d, i) => (
        <svg key={i} viewBox="-10 -10 20 20" style={{ left: `${d.x}%`, top: `${d.y}%`, width: d.s, height: d.s, animationDelay: `${d.d}s` }}>
          <path d="M0 -10 C1 -2 2 -1 10 0 C2 1 1 2 0 10 C-1 2 -2 1 -10 0 C-2 -1 -1 -2 0 -10 Z" fill="#ffe7a6" />
        </svg>
      ))}
    </div>
  );
}
