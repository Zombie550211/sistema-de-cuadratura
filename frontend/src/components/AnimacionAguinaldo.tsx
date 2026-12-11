import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import { TZ } from "../lib/format";
import { AGUINALDO } from "../lib/temporada";

/** Animación «¡Hoy se paga el aguinaldo!» de Recursos Humanos.
 *  Sale una vez por cada inicio de sesión (auth.login deja la marca en sessionStorage) y solo el
 *  día AGUINALDO en hora de El Salvador; desde el día siguiente no hace nada.
 *  Para verla a propósito: cualquier página con ?aguinaldo=1. */

export const MARCA_AGUINALDO = "cuadratura_aguinaldo";
const DURACION_MS = 12000;

const FRASES = [
  "Gracias por un año lleno de trabajo y compromiso 💪",
  "Tu aguinaldo ya va en camino… ¡revisa tu cuenta! 💸",
  "Te lo ganaste con cada jornada de este año ✨",
  "De parte de todo Recursos Humanos: ¡felices fiestas! 🎄",
];
const COSAS = ["💵", "💰", "🪙", "💸", "🎉", "✨", "🎁", "🪙"];

function hoySv(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function debeSalir(): boolean {
  if (/[?&]aguinaldo=1/.test(window.location.search)) return true;
  let marca = false;
  try {
    marca = sessionStorage.getItem(MARCA_AGUINALDO) === "1";
    sessionStorage.removeItem(MARCA_AGUINALDO);
  } catch {
    /* sin sessionStorage */
  }
  return marca && hoySv() === AGUINALDO;
}

type Vars = CSSProperties & Record<`--${string}`, string | number>;

export function AnimacionAguinaldo({ nombre }: { nombre?: string }) {
  // Se decide una sola vez al montar (la marca se consume).
  const [visible, setVisible] = useState(() => debeSalir());
  const [saliendo, setSaliendo] = useState(false);
  const [frase, setFrase] = useState(0);
  const btn = useRef<HTMLButtonElement>(null);

  const lluvia = useMemo(
    () =>
      Array.from({ length: 110 }, (_, i) => {
        const billete = i < 70;
        const style: Vars = {
          "--x": `${(Math.random() * 100).toFixed(1)}vw`,
          "--d": `${((billete ? 3 : 2.5) + Math.random() * (billete ? 4 : 3)).toFixed(2)}s`,
          "--r": `${(Math.random() * (billete ? 5 : 4)).toFixed(2)}s`,
          "--s": (0.9 + Math.random() * 1.6).toFixed(2),
          "--g": `${(Math.random() * 720 - 360).toFixed(0)}deg`,
          "--h": Math.floor(Math.random() * 360),
        };
        return billete ? (
          <span key={i} className="ag-cae" style={style}>
            {COSAS[i % COSAS.length]}
          </span>
        ) : (
          <span key={i} className="ag-confeti" style={style} />
        );
      }),
    [],
  );

  const cerrar = () => {
    setSaliendo(true);
    window.setTimeout(() => setVisible(false), 600);
  };

  useEffect(() => {
    if (!visible) return;
    btn.current?.focus();
    const tFrase = window.setInterval(() => setFrase((f) => (f + 1) % FRASES.length), 2600);
    const tAuto = window.setTimeout(cerrar, DURACION_MS);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    document.addEventListener("keydown", tecla);
    return () => {
      window.clearInterval(tFrase);
      window.clearTimeout(tAuto);
      document.removeEventListener("keydown", tecla);
    };
  }, [visible]);

  if (!visible) return null;

  let idx = 0;
  const palabras = "¡HOY SE PAGA EL AGUINALDO!".split(" ");
  const primerNombre = (nombre || "").trim().split(/\s+/)[0];
  const saludo = primerNombre
    ? `¡${primerNombre.charAt(0).toUpperCase()}${primerNombre.slice(1).toLowerCase()}, Recursos Humanos te informa! 📣`
    : "¡Recursos Humanos informa! 📣";

  return (
    <div
      className={`ag-fondo${saliendo ? " ag-sale" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ag-titulo"
      onClick={(e) => e.target === e.currentTarget && cerrar()}
    >
      <div className="ag-lluvia" aria-hidden="true">
        {lluvia}
      </div>
      <div className="ag-caja">
        <div className="ag-rayos" />
        <div className="ag-bolsa" aria-hidden="true">
          💰
        </div>
        <div className="ag-saludo">{saludo}</div>
        <h2 className="ag-titulo" id="ag-titulo" aria-label="¡Hoy se paga el aguinaldo!">
          {palabras.map((p, w) => (
            <span key={w}>
              {w > 0 && " "}
              <span className="ag-palabra" aria-hidden="true">
                {[...p].map((l, j) => (
                  <span key={j} className="ag-letra" style={{ "--i": idx++ } as Vars}>
                    {l}
                  </span>
                ))}
              </span>
            </span>
          ))}
        </h2>
        <p key={frase} className={`ag-frase${frase ? " ag-frase-in" : ""}`}>
          {FRASES[frase]}
        </p>
        <button ref={btn} type="button" className="ag-btn" onClick={cerrar}>
          ¡Gracias, RRHH! 🎉
        </button>
      </div>
    </div>
  );
}
