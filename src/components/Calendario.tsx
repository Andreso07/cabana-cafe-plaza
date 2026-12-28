"use client";

import { useMemo, useState } from "react";
import { aDate, sumarDias, type Fecha } from "@/lib/fechas";
import { esFestivo } from "@/lib/festivos";
import { nocheCerrada, tipoNoche, type ConfigPrecios } from "@/lib/precios";

/**
 * Un comentario simpático sobre las fechas elegidas, para que elegir sea divertido. Mira qué noches
 * son (entre semana, fin de semana, puente, festivo, fecha especial) y cuántas.
 */
function mensajeEstadia(entrada: Fecha, noches: number, cfg: Parameters<typeof tipoNoche>[1]): string {
  const lista = Array.from({ length: noches }, (_, i) => sumarDias(entrada, i));
  const tipos = lista.map((f) => tipoNoche(f, cfg).tipo);
  if (tipos.includes("especial")) return "✨ ¡Fecha especial! Va a ser inolvidable.";
  if (tipos.includes("puente") || lista.some((f) => esFestivo(f))) return "🎉 ¡Plan de puente! A celebrar en la montaña.";
  if (noches >= 5) return `☕ ¡${noches} noches! Ya eres medio cafetero.`;
  if (tipos.every((t) => t === "semana")) {
    return noches === 1 ? "🌿 Una noche entre semana: el secreto mejor guardado." : "🌿 Escapada entre semana: pura tranquilidad.";
  }
  if (noches >= 3) return `😌 ¡${noches} noches! Así sí se descansa.`;
  if (noches === 2 && tipos.includes("viernes")) return "⛰️ Fin de semana en la montaña. ¡Buena elección!";
  if (noches === 1) return "🌙 Una noche para desconectarte.";
  return "🙌 ¡Qué buen plan!";
}

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
const DIAS = ["L", "M", "M", "J", "V", "S", "D"];
const NOMBRES_DIA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** «viernes 4» (y el mes si no es el mismo de `otra`: «viernes 31 de diciembre»). */
function diaClaro(f: Fecha, otra?: Fecha): string {
  const d = aDate(f);
  const base = `${NOMBRES_DIA[d.getUTCDay()]} ${d.getUTCDate()}`;
  return otra && otra.slice(0, 7) !== f.slice(0, 7) ? `${base} de ${MESES[d.getUTCMonth()].toLowerCase()}` : base;
}

type Props = {
  hoy: Fecha;
  ultimoDia: Fecha;
  ocupadas: Set<Fecha>;
  entrada: Fecha | null;
  salida: Fecha | null;
  cfg: ConfigPrecios;
  foco?: { fecha: Fecha; vez: number } | null;
  onCambio: (entrada: Fecha | null, salida: Fecha | null) => void;
};

function diasDelMes(anio: number, mes: number): (Fecha | null)[] {
  const primero = new Date(Date.UTC(anio, mes, 1));
  const total = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  const huecos = (primero.getUTCDay() + 6) % 7; // semana empieza en lunes
  const inicio = primero.toISOString().slice(0, 10);
  return [
    ...Array<null>(huecos).fill(null),
    ...Array.from({ length: total }, (_, i) => sumarDias(inicio, i)),
  ];
}

/**
 * Fines de semana libres de un mes: los que aún no pasan y tienen libres las noches del viernes y del
 * sábado. Son datos reales de la disponibilidad, para avisar con la verdad que quedan pocos.
 */
function finesLibres(anio: number, mes: number, hoy: Fecha, ultimoDia: Fecha, noDisponible: (f: Fecha) => boolean) {
  let total = 0;
  let libres = 0;
  for (const f of diasDelMes(anio, mes)) {
    if (!f || aDate(f).getUTCDay() !== 5 || f < hoy || f > ultimoDia) continue;
    total++;
    if (!noDisponible(f) && !noDisponible(sumarDias(f, 1))) libres++;
  }
  return { total, libres };
}

function avisoFines(mes: string, { total, libres }: { total: number; libres: number }): string | null {
  if (total === 0) return null;
  if (libres === 0) return `📅 ${mes}: los fines de semana ya están reservados. ¡Mira entre semana! 🌿`;
  if (libres === 1) return `🔥 ${mes}: ¡queda 1 solo fin de semana libre!`;
  if (libres === 2) return `🔥 ${mes}: ¡quedan solo 2 fines de semana libres!`;
  return `📅 ${mes}: quedan ${libres} fines de semana libres`;
}

/** Cuántos meses hay de `hoy` a `f`, dentro de lo que muestra el calendario (0 a 11). */
function mesesDesde(hoy: Fecha, f: Fecha): number {
  const a = aDate(hoy);
  const b = aDate(f);
  const meses = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  return Math.max(0, Math.min(11, meses));
}

/** Mes del primer día en que se puede llegar; el actual si no queda ninguno. */
function primerMesLibre(hoy: Fecha, ultimoDia: Fecha, ocupadas: Set<Fecha>, cfg: ConfigPrecios): number {
  for (let f = hoy; f <= ultimoDia; f = sumarDias(f, 1)) {
    if (!ocupadas.has(f) && !nocheCerrada(f, cfg)) return mesesDesde(hoy, f);
  }
  return 0;
}

/** Flecha para cambiar de mes: círculo naranja en el celular, con el nombre del mes en pantallas grandes. */
function BotonMes({ haciaAtras = false, mes, disabled, onClick }: {
  haciaAtras?: boolean; mes: string; disabled: boolean; onClick: () => void;
}) {
  const flecha = (
    <svg viewBox="0 0 24 24" className="size-6 md:size-5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={haciaAtras ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
    </svg>
  );
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={haciaAtras ? "Mes anterior" : "Mes siguiente"}
      className="flex h-11 min-w-11 items-center justify-center gap-1 rounded-full bg-teja text-sm font-extrabold text-white shadow-[0_3px_0_var(--teja-oscura)] active:translate-y-0.5 disabled:bg-linea disabled:text-black/30 disabled:shadow-none md:px-4"
    >
      {haciaAtras && flecha}
      <span className="hidden md:inline">{mes}</span>
      {!haciaAtras && flecha}
    </button>
  );
}

export function Calendario({ hoy, ultimoDia, ocupadas, entrada, salida, cfg, foco, onCambio }: Props) {
  // Abre en el primer mes con un día de llegada libre: con el mes actual todo cerrado, en el celular
  // parecía que no había cupo. Solo al cargar; después manda quien toca las flechas.
  const [desplazamiento, setDesplazamiento] = useState(() => primerMesLibre(hoy, ultimoDia, ocupadas, cfg));
  const [aviso, setAviso] = useState<string | null>(null);

  // Cuando un plan elige fechas (`foco` cambia), el calendario abre en el mes de la llegada.
  // Se ajusta durante el render, no en un efecto. Un clic del cliente no mueve el calendario.
  const [focoVisto, setFocoVisto] = useState(foco?.vez ?? 0);
  if (foco && foco.vez !== focoVisto) {
    setFocoVisto(foco.vez);
    setDesplazamiento(mesesDesde(hoy, foco.fecha));
  }

  const meses = useMemo(() => {
    const base = aDate(hoy);
    return [0, 1].map((i) => {
      const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + desplazamiento + i, 1));
      return { anio: d.getUTCFullYear(), mes: d.getUTCMonth() };
    });
  }, [hoy, desplazamiento]);

  const maxDesplazamiento = 11;
  /** Nombre del mes que está `n` meses después del primero que se ve. */
  const mesVecino = (n: number) => MESES[(meses[0].mes + n + 12) % 12];

  // Una noche sin servicio (los lunes) no puede ser la de LLEGADA, pero sí una del medio: quien
  // llegó el domingo puede quedarse el lunes. Una noche reservada no se puede tomar nunca.
  const cerrada = (f: Fecha) => !ocupadas.has(f) && nocheCerrada(f, cfg);
  const noDisponible = (f: Fecha) => ocupadas.has(f) || nocheCerrada(f, cfg);

  function nochesLibres(desde: Fecha, hasta: Fecha) {
    for (let f = desde; f < hasta; f = sumarDias(f, 1)) {
      if (ocupadas.has(f) || (f === desde && nocheCerrada(f, cfg))) return false;
    }
    return true;
  }

  function clic(f: Fecha) {
    setAviso(null);
    // Un día después de la llegada siempre se toma como salida, aunque ya hubiera una: así se puede
    // alargar la estadía (martes→miércoles y luego tocar el jueves) sin empezar de nuevo.
    if (!entrada || f <= entrada) {
      if (noDisponible(f)) {
        setAviso(
          cerrada(f)
            ? "Los lunes no se puede llegar, salvo festivos. Si llegas el domingo, sí puedes quedarte esa noche."
            : "Esa noche ya está ocupada.",
        );
        return;
      }
      onCambio(f, null);
      return;
    }
    if (!nochesLibres(entrada, f)) {
      // No se puede salir ese día: hay noches ocupadas en medio. Si ese día está libre,
      // lo más probable es que la persona quiera empezar ahí; se toma como nueva llegada.
      if (!noDisponible(f)) {
        onCambio(f, null);
        setAviso("Había noches no disponibles en medio, así que empezamos de nuevo desde este día.");
      } else {
        setAviso("Hay noches no disponibles en medio. Elige otra fecha de salida.");
      }
      return;
    }
    onCambio(entrada, f);
  }

  // Aviso de fines de semana libres de los meses a la vista (en el celular solo se ve el primero).
  const avisos = entrada
    ? []
    : meses.map(({ anio, mes }) => avisoFines(MESES[mes], finesLibres(anio, mes, hoy, ultimoDia, noDisponible)));

  return (
    <div>
      {avisos.some(Boolean) && (
        <div className="mb-3 flex flex-wrap justify-center gap-2">
          {avisos.map(
            (texto, i) =>
              texto && (
                <p
                  key={i}
                  className={`aviso-fines rounded-full px-3 py-1.5 text-xs font-extrabold ${
                    texto.startsWith("🔥") ? "bg-teja/10 text-teja-oscura" : "bg-cafe/10 text-cafe"
                  } ${i === 1 ? "hidden md:block" : ""}`}
                >
                  {texto}
                </p>
              ),
          )}
        </div>
      )}
      <div className="mb-3 flex justify-center">
        {/* En Clarity la gente bajaba por la página sin tocar el calendario: el aviso se ve como un
            botón naranja que salta (igual que «El más elegido») hasta que las dos fechas están puestas. */}
        {entrada && salida ? (
          <p className="whitespace-nowrap text-[13px] font-black rounded-full px-4 py-2 bg-libre text-libre-texto border border-black/5">
            ✅ Fechas elegidas
          </p>
        ) : (
          <p
            key={entrada ? "salida" : "llegada"}
            className="insignia-salta whitespace-nowrap text-[13px] font-black rounded-full px-4 py-2 bg-teja text-white shadow-[0_3px_0_var(--teja-oscura)]"
          >
            👇 {!entrada ? "Toca el día de llegada" : "Ahora toca el día de salida"}
          </p>
        )}
      </div>
      {/* Las flechas eran un «‹ ›» suelto que no se veía. En el celular van a los lados del mes; en
          pantallas grandes, donde hay dos meses, llevan el nombre del mes al que van. */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <BotonMes haciaAtras mes={mesVecino(-1)} disabled={desplazamiento === 0} onClick={() => setDesplazamiento((d) => Math.max(0, d - 1))} />
        <p className="font-titulo text-xl font-extrabold md:hidden" aria-live="polite">
          {MESES[meses[0].mes]} {meses[0].anio}
        </p>
        <BotonMes mes={mesVecino(2)} disabled={desplazamiento >= maxDesplazamiento} onClick={() => setDesplazamiento((d) => Math.min(maxDesplazamiento, d + 1))} />
      </div>

      {/* El calendario funciona por noches: el día de salida no se duerme. Se dice con palabras para
          que nadie crea que marcar «4 y 5» son dos noches. */}
      {entrada && !salida && (
        <p className="mb-3 rounded-[14px] bg-sol/20 px-3 py-2 text-center text-xs font-bold">
          Ahora toca el día en que te vas. Ej.: para dormir viernes y sábado, toca el domingo.
        </p>
      )}
      {entrada && salida && (() => {
        const noches = Math.round((aDate(salida).getTime() - aDate(entrada).getTime()) / 86_400_000);
        return (
          <div className="mb-3 rounded-[14px] bg-cafe/10 px-3 py-2 text-center">
            {/* La clave hace que el mensaje vuelva a «saltar» cada vez que cambian las fechas. */}
            <p key={`${entrada}-${salida}`} className="mensaje-pop mb-1 text-base font-extrabold">
              {mensajeEstadia(entrada, noches, cfg)}
            </p>
            <p className="text-sm font-extrabold text-cafe">
              🌙 {noches} {noches === 1 ? "noche" : "noches"}: llegas el {diaClaro(entrada)} y te vas el {diaClaro(salida, entrada)}
            </p>
            <p className="mt-0.5 text-xs font-semibold text-suave">
              ¿Una noche más? Toca otro día de salida.{" "}
              <button type="button" onClick={() => { setAviso(null); onCambio(null, null); }} className="font-extrabold text-teja underline">
                Borrar fechas
              </button>
            </p>
          </div>
        );
      })()}

      <div className="grid gap-6 md:grid-cols-2">
        {meses.map(({ anio, mes }, i) => (
          <div key={`${anio}-${mes}`} className={i === 1 ? "hidden md:block" : ""}>
            <h3 className="hidden md:block text-center font-titulo font-extrabold text-lg mb-2">
              {MESES[mes]} {anio}
            </h3>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-black text-black/30 mb-1">
              {DIAS.map((d, j) => (
                <span key={j}>{d}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {(() => {
                // Mientras no hay llegada, los días libres dan saltitos en ola («¡escógeme!»). Cada uno
                // lleva su turno en la ola; cuenta solo los libres de este mes.
                let turno = 0;
                return diasDelMes(anio, mes).map((f, j) => {
                if (!f) return <span key={j} />;
                const pasado = f < hoy || f > ultimoDia;
                const ocupada = ocupadas.has(f);
                const sinServicio = cerrada(f);
                const esEntrada = f === entrada;
                const esSalida = f === salida;
                const enRango = entrada && salida && f > entrada && f < salida;
                // El día de salida puede ser una noche ocupada: se sale antes de que llegue el siguiente.
                const puedeSerSalida = Boolean(entrada && f > entrada && nochesLibres(entrada, f));
                const deshabilitado = pasado || ((ocupada || sinServicio) && !puedeSerSalida);
                const festivo = esFestivo(f);
                const noche = tipoNoche(f, cfg);
                const especial = noche.tipo === "especial";

                // Verde = libre, rojo = reservado. La selección va en teja y el rango en amarillo
                // para no confundirse con ninguno de los dos.
                let clase = "bg-libre border-libre-borde text-libre-texto hover:border-libre-texto";
                // Llegada rellena y salida solo con borde: a la vista no parecen dos noches.
                if (esEntrada) clase = "bg-teja text-white border-teja shadow-[0_3px_0_var(--teja-oscura)] dia-pop";
                else if (esSalida) clase = "bg-white text-teja border-teja border-dashed dia-pop";
                else if (enRango) clase = "bg-sol/30 border-sol dia-ola";
                else if (pasado) clase = "bg-black/[0.03] border-transparent text-black/20";
                else if (ocupada && puedeSerSalida) clase = "bg-ocupado border-ocupado-borde text-ocupado-texto hover:border-ocupado-texto";
                else if (ocupada) clase = "bg-ocupado border-ocupado-borde text-ocupado-texto line-through";
                // Lunes sin servicio: gris, no rojo (no está reservado), pero sí sirve como día de salida.
                else if (sinServicio && puedeSerSalida) clase = "bg-black/[0.04] border-black/10 text-black/50 hover:border-black/30";
                else if (sinServicio) clase = "bg-black/[0.04] border-transparent text-black/30";
                const invita = !entrada && !deshabilitado && !ocupada && !sinServicio;
                if (invita) clase += " dia-invita";

                return (
                  <button
                    key={f}
                    type="button"
                    disabled={deshabilitado}
                    onClick={() => clic(f)}
                    className={`dia-cal relative aspect-square rounded-[12px] border-2 flex flex-col items-center justify-center text-sm font-extrabold transition-colors disabled:cursor-not-allowed ${clase}`}
                    // Las noches se pintan una tras otra, como una ola que va de la llegada a la salida.
                    style={
                      enRango
                        ? { animationDelay: `${Math.min((Date.parse(f) - Date.parse(entrada)) / 86_400_000, 14) * 45}ms` }
                        : invita
                          ? { animationDelay: `${1 + Math.min(turno++, 30) * 0.07}s` }
                          : undefined
                    }
                    // Empieza por el número que se ve en el botón («1 de noviembre de 2026»), para que
                    // quien maneja la web por voz pueda decir «uno» y el lector lea una fecha clara.
                    aria-label={`${Number(f.slice(8))} de ${MESES[Number(f.slice(5, 7)) - 1].toLowerCase()} de ${f.slice(0, 4)}${ocupada ? ", ocupado" : ""}${sinServicio ? ", sin servicio" : ""}${festivo ? ", festivo" : ""}${especial ? `, ${noche.nombre}` : ""}`}
                    title={especial ? noche.nombre : undefined}
                    aria-pressed={esEntrada || esSalida}
                  >
                    <span className={festivo && !esEntrada && !esSalida ? "text-teja-oscura font-semibold" : ""}>
                      {Number(f.slice(8))}
                    </span>
                    {(esEntrada || esSalida) && (
                      <span className="text-[9px] leading-none font-black uppercase tracking-wide">{esEntrada ? "llega" : "sale"}</span>
                    )}
                    {especial && !pasado && !ocupada && !sinServicio && !esEntrada && !esSalida && (
                      <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-sol" aria-hidden />
                    )}
                  </button>
                );
                });
              })()}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-4 text-xs font-bold text-suave">
        <span className="flex items-center gap-1"><span className="size-3 rounded bg-libre border border-libre-borde" /> Disponible</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded bg-ocupado border border-ocupado-borde" /> Reservado</span>
        {cfg.nochesCerradas.length > 0 && (
          <span className="flex items-center gap-1"><span className="size-3 rounded bg-black/[0.08]" /> Lunes: no se llega (sí se queda)</span>
        )}
        <span className="flex items-center gap-1"><span className="size-3 rounded bg-teja" /> Llegada</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded bg-sol/30 border border-sol" /> Noches</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded bg-white border border-dashed border-teja" /> Salida (no se duerme)</span>
        <span className="flex items-center gap-1"><span className="text-teja font-semibold">15</span> Festivo</span>
        {cfg.fechasEspeciales.length > 0 && (
          <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-sol" /> Fecha especial</span>
        )}
      </div>
      {aviso && <p className="mt-2 text-sm text-teja-oscura" role="alert">{aviso}</p>}
    </div>
  );
}
