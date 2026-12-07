"use client";

import { marcarEnClarity } from "@/lib/clarity";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LIMITES, textoHuespedes } from "@/config/cabana";
import { formatoLargo, hoyEnColombia, sumarDias } from "@/lib/fechas";
import {
  cotizar,
  descuentoDeTarjeta,
  etiquetaDescuento,
  nocheCerrada,
  pesos,
  valorDescuento,
  type CodigoAplicable,
  type ConfigPrecios,
} from "@/lib/precios";
import { Calendario } from "./Calendario";
import { useReserva } from "./EstadoReserva";

/** Lo que el formulario necesita de la configuración; el servidor se lo pasa. */
export type ConfigReserva = ConfigPrecios & {
  capacidad: number;
  horasApartado: number;
  checkIn: string;
  checkOut: string;
  requisitos: string;
  nombre: string; // para el mensaje de «Compartir con mi grupo»
  lugar: string;
};

/** Fechas que llegan en un enlace compartido (?llegada=2026-12-12&salida=2026-12-14), si son válidas. */
function fechasDelEnlace(): { llegada: string; salida: string } | null {
  const p = new URLSearchParams(window.location.search);
  const llegada = p.get("llegada") ?? "";
  const salida = p.get("salida") ?? "";
  const fecha = /^\d{4}-\d{2}-\d{2}$/;
  if (!fecha.test(llegada) || !fecha.test(salida) || salida <= llegada) return null;
  if (Number.isNaN(Date.parse(llegada)) || Number.isNaN(Date.parse(salida))) return null;
  return { llegada, salida };
}

const campo =
  "mt-1 w-full rounded-[14px] border-2 border-black/[0.06] bg-crema px-3.5 py-2.5 font-semibold outline-none focus:border-teja focus:bg-white";

export function Reservar({ conWompi, cfg }: { conWompi: boolean; cfg: ConfigReserva }) {
  const router = useRouter();
  // Disponibilidad y fechas elegidas viven en <ProveedorReserva>: los planes también las usan.
  const { disp, ocupadas, errorCarga, cargar, entrada, salida, elegir, elegirDesdePlan, foco } = useReserva();
  const [huespedes, setHuespedes] = useState(2);
  // Menores de 2 años: no pagan ni cuentan en la capacidad; se registran para saber que vienen.
  const [bebes, setBebes] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avisoEnlace, setAvisoEnlace] = useState<string | null>(null);

  // Código de colaborador: el servidor dice si vale y cuánto; aquí solo se muestra el precio.
  const [abrirCodigo, setAbrirCodigo] = useState(false);
  const [textoCodigo, setTextoCodigo] = useState("");
  const [codigo, setCodigo] = useState<CodigoAplicable | null>(null);
  const [errorCodigo, setErrorCodigo] = useState<string | null>(null);
  const [validando, setValidando] = useState(false);

  async function aplicarCodigo(texto: string) {
    const limpio = texto.trim();
    if (!limpio) return;
    setValidando(true);
    setErrorCodigo(null);
    try {
      const r = await fetch("/api/codigo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo: limpio }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        setCodigo(j as CodigoAplicable);
        setTextoCodigo((j as CodigoAplicable).codigo);
      } else {
        setCodigo(null);
        setErrorCodigo(j.error ?? "No se pudo revisar el código.");
      }
    } catch {
      setErrorCodigo("No hay conexión. Revisa tu internet e intenta de nuevo.");
    } finally {
      setValidando(false);
    }
  }

  // Enlace de colaborador: cabana…/?codigo=LAURA10 deja el código puesto.
  useEffect(() => {
    const deLaDireccion = new URLSearchParams(window.location.search).get("codigo");
    if (deLaDireccion) {
      // La dirección solo existe en el navegador: leerla al renderizar no coincidiría con el HTML
      // del servidor. Se lee una vez al montar.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAbrirCodigo(true);
      setTextoCodigo(deLaDireccion.toUpperCase().slice(0, 20));
      void aplicarCodigo(deLaDireccion);
    }
  }, []);

  // Enlace compartido por alguien del grupo: cuando ya se sabe qué está ocupado, se marcan esas
  // fechas si siguen libres. Si no, se avisa. Una sola vez por visita.
  const enlaceRevisado = useRef(false);
  useEffect(() => {
    if (!disp || enlaceRevisado.current) return;
    enlaceRevisado.current = true;
    const f = fechasDelEnlace();
    if (!f) return;
    let libres = f.llegada >= disp.hoy && Date.parse(f.salida) - Date.parse(f.llegada) <= 30 * 86_400_000;
    for (let d = f.llegada; libres && d < f.salida; d = sumarDias(d, 1)) {
      // Un lunes sin servicio solo impide LLEGAR ese día; como noche del medio sí vale.
      if (ocupadas.has(d) || (d === f.llegada && nocheCerrada(d, cfg))) libres = false;
    }
    if (libres) {
      elegirDesdePlan(f.llegada, f.salida);
      document.getElementById("reservar")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAvisoEnlace("😕 Las fechas que te compartieron ya no están disponibles. Elige otras en el calendario.");
    }
  }, [disp, ocupadas, cfg, elegirDesdePlan]);

  /** Abre WhatsApp con un mensaje para mandarle a la pareja o al grupo, con el enlace a esas fechas. */
  function compartir() {
    if (!cot || !entrada || !salida) return;
    const enlace = `${window.location.origin}/?llegada=${entrada}&salida=${salida}#reservar`;
    const noches = cot.noches.length;
    const texto = [
      `¿Nos vamos? 🏡☕ ${cfg.nombre}, en ${cfg.lugar}`,
      `📅 Del ${formatoLargo(entrada)} al ${formatoLargo(salida)} (${noches} ${noches === 1 ? "noche" : "noches"})`,
      `👥 ${textoHuespedes(huespedes, bebes)} · ${pesos(cot.total)} en total`,
      `Mira las fechas aquí: ${enlace}`,
    ].join("\n");
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
  }

  const cot = entrada && salida ? cotizar(entrada, salida, cfg, huespedes, codigo) : null;
  const muyCorta = cot ? cot.noches.length < cot.minNoches : false;
  const desde = Math.min(cfg.precios.semana, cfg.precios.viernes, cfg.precios.finDeSemana);
  // Con un descuento vigente para todos los planes (como en las tarjetas), el «Desde» va tachado.
  const rebajaDesde = descuentoDeTarjeta(cfg.descuentos, desde, hoyEnColombia());
  const desdeConRebaja = rebajaDesde ? desde - valorDescuento(rebajaDesde, desde) : desde;

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    marcarEnClarity("Envió la reserva");
    if (!entrada || !salida) return;
    setEnviando(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    try {
      const r = await fetch("/api/reservas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entrada,
          salida,
          huespedes,
          bebes,
          ...(codigo ? { codigo: codigo.codigo } : {}),
          nombre: f.get("nombre"),
          documento: f.get("documento"),
          email: f.get("email"),
          telefono: f.get("telefono"),
          aceptaDatos: f.get("aceptaDatos") === "on",
          aceptaTerminos: f.get("aceptaTerminos") === "on",
        }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(json.error ?? "No se pudo crear la reserva. Intenta de nuevo.");
        if (r.status === 409) {
          elegir(null, null);
          void cargar();
        }
        return;
      }
      marcarEnClarity("Reserva creada");
      router.push(`/reserva/${json.codigo}`);
    } catch {
      setError("No hay conexión. Revisa tu internet e intenta de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  if (errorCarga) {
    return (
      <p className="text-teja-oscura">
        No pudimos cargar el calendario.{" "}
        <button className="underline" onClick={() => void cargar()}>Reintentar</button>
      </p>
    );
  }
  if (!disp) return <p className="text-suave">Cargando disponibilidad…</p>;

  return (
    <div className="grid gap-6 md:gap-8 lg:grid-cols-[1fr_380px] items-start">
      <div className="rounded-[24px] border-[3px] border-black/5 bg-white p-4 sm:p-5">
        <Calendario
          hoy={disp.hoy}
          ultimoDia={sumarDias(disp.hoy, LIMITES.diasMaximosAdelante)}
          ocupadas={ocupadas}
          cfg={cfg}
          entrada={entrada}
          salida={salida}
          foco={foco}
          onCambio={(a, b) => {
            elegir(a, b);
            setError(null);
          }}
        />
      </div>

      {/* Sin fechas, la tarjeta se agita de vez en cuando para invitar a elegirlas; con fechas, da un salto. */}
      <div
        className={`rounded-[28px] border-[3px] border-teja bg-white p-5 sm:p-6 shadow-[0_12px_0_var(--teja)] lg:sticky lg:top-24 ${cot ? "tarjeta-lista" : "tarjeta-agitada"}`}
      >
        <p className="text-[11px] font-black tracking-widest text-teja-oscura">TU RESERVA</p>
        {!cot ? (
          <div className="mt-2 text-suave">
            <p className="font-titulo text-[28px] font-extrabold text-tinta leading-none">
              Desde{" "}
              {rebajaDesde && <s className="text-lg text-suave decoration-teja decoration-2">{pesos(desde)}</s>}{" "}
              <span className={rebajaDesde ? "text-teja" : ""}>{pesos(desdeConRebaja)}</span>{" "}
              <span className="text-base font-sans font-bold text-suave">/ noche</span>
            </p>
            {rebajaDesde && (
              <p className="mt-2 inline-block rounded-full bg-teja/10 px-2.5 py-0.5 text-xs font-extrabold text-teja-oscura">
                🎁 {rebajaDesde.nombre}: {etiquetaDescuento(rebajaDesde)}{rebajaDesde.monto ? " por reserva" : ""}
              </p>
            )}
            {avisoEnlace && (
              <p className="mt-3 rounded-[14px] bg-teja/10 px-3 py-2 text-sm font-bold text-teja-oscura" role="alert">
                {avisoEnlace}
              </p>
            )}
            <p className="mt-3 text-sm font-semibold">
              📅 Elige en el calendario el día de llegada y el de salida para ver el total y llenar tus datos.
            </p>
          </div>
        ) : (
          <form onSubmit={enviar} className="mt-2 flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-[14px] bg-libre border-2 border-libre-borde px-3 py-2">
                <p className="text-[10px] font-black tracking-widest text-libre-texto/80">LLEGADA</p>
                <p className="font-extrabold">{formatoLargo(entrada!)}</p>
                <p className="text-xs font-semibold text-suave">desde las {cfg.checkIn}</p>
              </div>
              <div className="rounded-[14px] bg-libre border-2 border-libre-borde px-3 py-2">
                <p className="text-[10px] font-black tracking-widest text-libre-texto/80">SALIDA</p>
                <p className="font-extrabold">{formatoLargo(salida!)}</p>
                <p className="text-xs font-semibold text-suave">hasta las {cfg.checkOut}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => elegir(null, null)}
              className="-mt-1 self-start text-xs font-bold text-suave underline"
            >
              Cambiar fechas
            </button>
            <label className="text-sm font-bold">
              Huéspedes
              <select
                name="huespedes"
                className={campo}
                value={huespedes}
                onChange={(e) => setHuespedes(Number(e.target.value))}
              >
                {Array.from({ length: cfg.capacidad }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {i + 1} {i === 0 ? "persona" : "personas"}
                  </option>
                ))}
              </select>
              <span className="block text-xs font-semibold text-suave mt-1">
                {cfg.extraPorPersona > 0
                  ? `El precio es para ${cfg.personasPrecioBase} personas; cada persona más suma ${pesos(cfg.extraPorPersona)} por noche.`
                  : `Hasta ${cfg.personasPrecioBase} personas, precio de pareja; desde ${cfg.personasPrecioBase + 1}, precio de grupo.`}{" "}
                Los bebés menores de 2 años no pagan (ni incluyen desayuno).
              </span>
            </label>
            <label className="text-sm font-bold">
              Bebés menores de 2 años <span className="font-semibold text-suave">(no pagan ni incluyen desayuno)</span>
              <select name="bebes" className={campo} value={bebes} onChange={(e) => setBebes(Number(e.target.value))}>
                {Array.from({ length: LIMITES.bebesMaximo + 1 }, (_, i) => (
                  <option key={i} value={i}>
                    {i === 0 ? "Ninguno" : `${i} ${i === 1 ? "bebé" : "bebés"}`}
                  </option>
                ))}
              </select>
            </label>
            <div className="text-sm">
              {!abrirCodigo ? (
                <button type="button" onClick={() => setAbrirCodigo(true)} className="text-xs font-bold text-suave underline">
                  ¿Tienes un código de descuento?
                </button>
              ) : codigo ? (
                <p className="flex items-center justify-between gap-2 rounded-[14px] bg-libre border-2 border-libre-borde px-3 py-2 text-xs font-bold">
                  <span>✅ Código <strong>{codigo.codigo}</strong>: −{codigo.porcentaje}%</span>
                  <button
                    type="button"
                    className="underline text-suave"
                    onClick={() => {
                      setCodigo(null);
                      setTextoCodigo("");
                    }}
                  >
                    Quitar
                  </button>
                </p>
              ) : (
                <div>
                  <span className="text-xs font-bold">Código de descuento</span>
                  <div className="mt-1 flex gap-2">
                    <input
                      value={textoCodigo}
                      onChange={(e) => setTextoCodigo(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void aplicarCodigo(textoCodigo);
                        }
                      }}
                      maxLength={20}
                      autoCapitalize="characters"
                      spellCheck={false}
                      placeholder="Ej. LAURA10"
                      aria-label="Código de descuento"
                      className={`${campo} mt-0 uppercase`}
                    />
                    <button
                      type="button"
                      disabled={validando || !textoCodigo.trim()}
                      onClick={() => void aplicarCodigo(textoCodigo)}
                      className="shrink-0 rounded-full bg-tinta text-white text-xs font-extrabold px-4 disabled:opacity-50"
                    >
                      {validando ? "…" : "Aplicar"}
                    </button>
                  </div>
                  {errorCodigo && <p className="mt-1 text-xs font-bold text-teja-oscura" role="alert">{errorCodigo}</p>}
                </div>
              )}
            </div>
            <ul className="text-sm font-semibold bg-crema rounded-[16px] border-2 border-dashed border-teja/20 px-3 py-2">
              {cot.noches.map((n) => (
                <li key={n.fecha} className="flex justify-between gap-2">
                  <span>
                    {formatoLargo(n.fecha)}
                    {n.nombre && <span className="ml-1 text-[11px] font-extrabold text-teja">· {n.nombre}</span>}
                  </span>
                  <span className="shrink-0">{pesos(n.precio)}</span>
                </li>
              ))}
            </ul>
            <div className="text-sm space-y-1">
              {cot.descuento && (
                <>
                  <p className="flex justify-between text-suave">
                    <span>Subtotal</span>
                    <span>{pesos(cot.subtotal)}</span>
                  </p>
                  <p className="flex justify-between font-bold text-cafe">
                    <span>🎁 {cot.descuento.nombre} ({cot.descuento.etiqueta})</span>
                    <span>−{pesos(cot.descuento.valor)}</span>
                  </p>
                  {cot.codigoParcial && (
                    <p className="text-xs text-suave">El código no aplica en puentes, fechas especiales ni festivos.</p>
                  )}
                </>
              )}
              {cot.codigoSinEfecto && <p className="text-xs font-semibold text-suave">ℹ️ {cot.codigoSinEfecto}</p>}
              <p className="flex justify-between font-bold">
                <span>Total ({cot.noches.length} {cot.noches.length === 1 ? "noche" : "noches"})</span>
                {/* Con descuento, el total sin rebaja va tachado al lado: que no se lea el precio de la noche como lo que se paga. */}
                <span>
                  {cot.descuento && <s className="mr-1.5 text-sm text-suave decoration-teja decoration-2">{pesos(cot.subtotal)}</s>}
                  <span className={cot.descuento ? "text-teja" : ""}>{pesos(cot.total)}</span>
                </span>
              </p>
              {cot.descuento && (
                <p className="text-right text-xs font-extrabold text-cafe">🎉 Ahorras {pesos(cot.descuento.valor)}</p>
              )}
              <p className="flex justify-between text-teja-oscura font-semibold">
                <span>Pagas hoy ({cfg.porcentajeAnticipo}%)</span>
                <span>{pesos(cot.anticipo)}</span>
              </p>
              <p className="flex justify-between text-suave">
                <span>Al llegar</span>
                <span>{pesos(cot.saldo)}</span>
              </p>
            </div>

            {/* Muchas escapadas se deciden entre dos o más: se manda el plan al grupo antes de reservar. */}
            <button
              type="button"
              onClick={compartir}
              className="boton-whatsapp flex items-center justify-center gap-2 rounded-full bg-[#15803d] px-4 py-2.5 text-sm font-extrabold text-white"
            >
              <span aria-hidden>💬</span> Compartir con mi pareja o grupo
            </button>

            {muyCorta ? (
              <p className="text-sm text-teja-oscura" role="alert">
                La estadía mínima es de {cot.minNoches} noches.
              </p>
            ) : (
              <>
                <label className="text-sm font-bold">
                  Nombre completo
                  <input name="nombre" data-clarity-mask="true" required minLength={3} autoComplete="name" className={campo} />
                </label>
                <label className="text-sm font-bold">
                  Número de documento
                  <input name="documento" data-clarity-mask="true" required minLength={5} inputMode="numeric" className={campo} />
                </label>
                <label className="text-sm font-bold">
                  Correo
                  <input name="email" data-clarity-mask="true" type="email" required autoComplete="email" className={campo} />
                </label>
                <label className="text-sm font-bold">
                  Celular (WhatsApp)
                  <input name="telefono" data-clarity-mask="true" type="tel" required autoComplete="tel" className={campo} />
                </label>
                <label className="text-xs text-suave flex gap-2 items-start">
                  <input type="checkbox" name="aceptaDatos" required className="mt-0.5 accent-teja" />
                  <span>
                    Autorizo el tratamiento de mis datos según la{" "}
                    <Link href="/privacidad" target="_blank" className="underline">política de datos</Link>.
                  </span>
                </label>
                <label className="text-xs text-suave flex gap-2 items-start">
                  <input type="checkbox" name="aceptaTerminos" required className="mt-0.5 accent-teja" />
                  <span>
                    Acepto las{" "}
                    <Link href="/condiciones" target="_blank" className="underline">condiciones de reserva y cancelación</Link>.
                  </span>
                </label>
                {cfg.requisitos && (
                  <p className="rounded-[14px] bg-crema border-2 border-dashed border-black/10 px-3 py-2 text-xs font-semibold">
                    📲 {cfg.requisitos.replace(/\.$/, "")} y el comprobante de pago los envías <strong>por WhatsApp</strong> después
                    de reservar. Aquí no tienes que subir nada.
                  </p>
                )}
                {error && <p className="text-sm text-teja-oscura" role="alert">{error}</p>}
                <button
                  type="submit"
                  disabled={enviando}
                  className="boton-goma mt-1 font-titulo rounded-full bg-teja text-white font-extrabold text-base py-3.5 disabled:opacity-60"
                >
                  {enviando ? "Apartando fechas…" : "Reservar y pagar →"}
                </button>
                <p className="text-xs text-suave text-center">
                  {conWompi
                    ? `Apartamos tus fechas ${LIMITES.minutosApartadoWompi} minutos mientras pagas con Nequi, PSE o tarjeta.`
                    : `Apartamos tus fechas ${cfg.horasApartado} horas mientras pagas por Bre-B (desde Nequi o tu banco).`}
                </p>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
