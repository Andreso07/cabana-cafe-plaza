"use client";

import { useRef, useState } from "react";
import { LIMITES, textoHuespedes } from "@/config/cabana";
import { diasEntre, esFechaValida, formatoLargo } from "@/lib/fechas";
import { cotizar, pesos, type ConfigPrecios } from "@/lib/precios";
import { DESCUENTO_MANUAL_MAX, horaBonita, precioManual, type PrecioManual } from "@/lib/reservaManual";

const campo = "rounded-[12px] border-2 border-black/[0.06] bg-white px-3 py-2 text-sm font-semibold";

/** Lee un número como lo lee el servidor: «280.000», «$ 280 000» y «280000» valen lo mismo. */
function leerNumero(v: string): number | null {
  const crudo = v.replace(/[.\s$]/g, "").replace(",", ".");
  if (!crudo) return null;
  const n = Number(crudo);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

type Resumen = {
  entrada: string;
  salida: string;
  noches: number;
  huespedes: number;
  nombre: string;
  telefono: string;
  documento: string;
  email: string;
  precioEscrito: boolean;
  precio: PrecioManual;
  pagada: boolean;
  referencia: string;
  horas: string;
  nota: string;
  horaLlegada: string;
  horaSalida: string;
  bebes: number;
};

/**
 * Formulario de la reserva manual. Muestra las cuentas mientras se llena (precio, descuento, total y
 * anticipo) y, al tocar «Crear reserva», abre una tarjeta con TODOS los datos: solo se guarda si el
 * dueño confirma ahí. Las cuentas son las mismas que hace el servidor (lib/reservaManual.ts).
 */
export type ReservaAEditar = {
  codigo: string;
  estado: "pendiente" | "confirmada";
  entrada: string;
  salida: string;
  huespedes: number;
  nombre: string;
  telefono: string;
  documento: string;
  email: string;
  /** Precio antes del descuento. */
  base: number;
  porcentaje: number;
  /** Descuento en pesos, cuando el guardado no es un porcentaje redondo. */
  monto?: number;
  nombreDescuento?: string;
  anticipo: number;
  nota: string;
  horaLlegada?: string;
  horaSalida?: string;
  bebes?: number;
};

export function FormReservaManual({
  accion,
  cfg,
  capacidad,
  hoy,
  horario,
  editar,
}: {
  accion: (form: FormData) => Promise<void>;
  cfg: ConfigPrecios;
  capacidad: number;
  hoy: string;
  /** Horario general de la web, para lo que se ve cuando no se escribe otra hora. */
  horario: { checkIn: string; checkOut: string };
  /** Si viene, el formulario cambia esa reserva en vez de crear otra. */
  editar?: ReservaAEditar;
}) {
  const form = useRef<HTMLFormElement>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  const confirmado = useRef(false);
  const [entrada, setEntrada] = useState(editar?.entrada ?? "");
  const [salida, setSalida] = useState(editar?.salida ?? "");
  const [huespedes, setHuespedes] = useState(String(editar?.huespedes ?? 2));
  const [total, setTotal] = useState(editar ? String(editar.base) : "");
  const [descuento, setDescuento] = useState(editar?.porcentaje && !editar.monto ? String(editar.porcentaje) : "");
  const [descuentoPesos, setDescuentoPesos] = useState(editar?.monto ? String(editar.monto) : "");
  const [nombreDescuento, setNombreDescuento] = useState(editar?.nombreDescuento ?? "");
  const [anticipo, setAnticipo] = useState(editar ? String(editar.anticipo) : "");
  // Al editar, una llegada que ya pasó (huésped en casa) se puede dejar como está.
  const minimoLlegada = editar && editar.entrada < hoy ? editar.entrada : hoy;
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [guardando, setGuardando] = useState(false);

  const fechasOk = esFechaValida(entrada) && esFechaValida(salida) && salida > entrada;
  const personas = Math.min(Math.max(Number(huespedes) || 1, 1), capacidad);
  const web = fechasOk ? cotizar(entrada, salida, cfg, personas) : null;
  const base = leerNumero(total) ?? web?.subtotal ?? null;
  const precio = base
    ? precioManual(base, Number(descuento) || 0, cfg.porcentajeAnticipo, leerNumero(anticipo), leerNumero(descuentoPesos))
    : null;
  const dosDescuentos = Boolean(Number(descuento)) && leerNumero(descuentoPesos) !== null;
  const etiquetaDescuento = (p: PrecioManual) => nombreDescuento.trim() || (p.porcentaje ? `Descuento ${p.porcentaje} %` : "Descuento");

  function alEnviar(e: React.FormEvent<HTMLFormElement>) {
    // Segunda vuelta: el dueño ya confirmó en la tarjeta, se deja seguir hacia el servidor.
    if (confirmado.current) {
      confirmado.current = false;
      setGuardando(true);
      return;
    }
    e.preventDefault();
    if (!precio || !fechasOk || dosDescuentos) return;
    const d = new FormData(e.currentTarget);
    const t = (k: string) => String(d.get(k) ?? "").trim();
    setResumen({
      entrada,
      salida,
      noches: diasEntre(entrada, salida),
      huespedes: personas,
      nombre: t("nombre"),
      telefono: t("telefono"),
      documento: t("documento"),
      email: t("email"),
      precioEscrito: leerNumero(total) !== null,
      precio,
      pagada: d.get("pagada") === "si",
      referencia: t("referencia"),
      horas: t("horas") || (editar ? "" : "48"),
      nota: t("nota"),
      horaLlegada: t("horaLlegada") ? horaBonita(t("horaLlegada")) : horario.checkIn,
      horaSalida: t("horaSalida") ? horaBonita(t("horaSalida")) : horario.checkOut,
      bebes: Number(t("bebes")) || 0,
    });
    dialogo.current?.showModal();
  }

  return (
    <form
      ref={form}
      action={accion}
      onSubmit={alEnviar}
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end rounded-[20px] border-[3px] border-black/5 bg-white p-4"
    >
      {editar && <input type="hidden" name="codigo" value={editar.codigo} />}
      <label className="text-sm font-bold">Llegada<br /><input type="date" name="entrada" required min={minimoLlegada} value={entrada} onChange={(e) => setEntrada(e.target.value)} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">Salida<br /><input type="date" name="salida" required min={entrada || minimoLlegada} value={salida} onChange={(e) => setSalida(e.target.value)} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">Hora de llegada <span className="text-suave font-semibold">(vacío = {horario.checkIn})</span><br /><input type="time" name="horaLlegada" defaultValue={editar?.horaLlegada} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">Hora de salida <span className="text-suave font-semibold">(vacío = {horario.checkOut})</span><br /><input type="time" name="horaSalida" defaultValue={editar?.horaSalida} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">Personas<br /><input type="number" name="huespedes" required min={1} max={capacidad} value={huespedes} onChange={(e) => setHuespedes(e.target.value)} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">Bebés <span className="text-suave font-semibold">(menores de 2 años, no pagan ni desayunan)</span><br />
        <select name="bebes" defaultValue={editar?.bebes ?? 0} className={`${campo} w-full`}>
          {Array.from({ length: LIMITES.bebesMaximo + 1 }, (_, i) => <option key={i} value={i}>{i === 0 ? "Ninguno" : i}</option>)}
        </select>
      </label>
      <label className="text-sm font-bold">Nombre<br /><input name="nombre" required minLength={3} defaultValue={editar?.nombre} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">Celular<br /><input name="telefono" required inputMode="tel" placeholder="3001234567" defaultValue={editar?.telefono} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">Cédula <span className="text-suave font-semibold">(opcional)</span><br /><input name="documento" inputMode="numeric" defaultValue={editar?.documento} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">Correo <span className="text-suave font-semibold">(opcional)</span><br /><input name="email" type="email" defaultValue={editar?.email} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">Precio <span className="text-suave font-semibold">(vacío = el de la web)</span><br /><input name="total" inputMode="numeric" placeholder={web ? String(web.subtotal) : "Ej.: 280000"} value={total} onChange={(e) => setTotal(e.target.value)} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">Descuento % <span className="text-suave font-semibold">(opcional)</span><br /><input type="number" name="descuento" min={0} max={DESCUENTO_MANUAL_MAX} step={1} placeholder="Ej.: 10" value={descuento} onChange={(e) => setDescuento(e.target.value)} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">o Descuento en $ <span className="text-suave font-semibold">(opcional)</span><br /><input name="descuentoPesos" inputMode="numeric" placeholder="Ej.: 50000" value={descuentoPesos} onChange={(e) => setDescuentoPesos(e.target.value)} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">Nombre del descuento <span className="text-suave font-semibold">(lo ve el huésped)</span><br /><input name="descuentoNombre" maxLength={60} placeholder="Ej.: Descuento de diciembre" value={nombreDescuento} onChange={(e) => setNombreDescuento(e.target.value)} className={`${campo} w-full`} /></label>
      <label className="text-sm font-bold">Anticipo <span className="text-suave font-semibold">(vacío = {cfg.porcentajeAnticipo} %)</span><br /><input name="anticipo" inputMode="numeric" value={anticipo} onChange={(e) => setAnticipo(e.target.value)} className={`${campo} w-full`} /></label>
      {!editar ? (
        <>
          <label className="text-sm font-bold">Horas para pagar<br /><input type="number" name="horas" min={1} max={720} defaultValue={48} className={`${campo} w-full`} /></label>
          <label className="text-sm font-bold flex items-center gap-2 sm:col-span-2 lg:col-span-1">
            <input type="checkbox" name="pagada" value="si" className="accent-teja size-4" /> Ya pagó el anticipo
          </label>
          <label className="text-sm font-bold sm:col-span-2">Ref. del pago <span className="text-suave font-semibold">(opcional)</span><br /><input name="referencia" className={`${campo} w-full`} /></label>
        </>
      ) : editar.estado === "pendiente" ? (
        <label className="text-sm font-bold">Horas para pagar <span className="text-suave font-semibold">(vacío = no cambia)</span><br /><input type="number" name="horas" min={1} max={720} placeholder="Ej.: 48" className={`${campo} w-full`} /></label>
      ) : null}
      <label className="text-sm font-bold sm:col-span-2">Nota interna <span className="text-suave font-semibold">(solo la ves tú)</span><br /><input name="nota" maxLength={200} defaultValue={editar?.nota} placeholder="Ej.: llega el lunes; precio acordado por WhatsApp" className={`${campo} w-full`} /></label>

      {/* Las cuentas a la vista mientras se llena el formulario. */}
      <div className="sm:col-span-2 lg:col-span-4 rounded-[14px] bg-crema px-4 py-3 text-sm font-semibold">
        {!fechasOk ? (
          <span className="text-suave">Elige la llegada y la salida para ver el precio.</span>
        ) : dosDescuentos ? (
          <span className="font-bold text-teja-oscura">⚠️ Pon el descuento en % o en pesos, no en los dos.</span>
        ) : precio ? (
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <span>🌙 {diasEntre(entrada, salida)} {diasEntre(entrada, salida) === 1 ? "noche" : "noches"}</span>
            <span>Precio: {pesos(precio.base)}{leerNumero(total) === null && " (web)"}</span>
            {precio.descuento > 0 && <span className="text-teja-oscura">🎁 {etiquetaDescuento(precio)}: −{pesos(precio.descuento)}</span>}
            <span className="font-extrabold">Total: {pesos(precio.total)}</span>
            <span>Anticipo: {pesos(precio.anticipo)}</span>
          </span>
        ) : null}
      </div>

      <button disabled={guardando} className="rounded-full bg-teja text-white px-4 py-2.5 text-sm font-extrabold disabled:opacity-60 lg:col-start-4">
        {guardando ? "Guardando…" : editar ? "Guardar cambios" : "Crear reserva"}
      </button>

      <dialog
        ref={dialogo}
        onClick={(e) => e.target === dialogo.current && dialogo.current.close()}
        className="m-auto w-[min(94vw,460px)] rounded-[24px] border-[3px] border-teja bg-white p-0 text-tinta shadow-[0_12px_0_var(--teja)] backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
      >
        {resumen && (
          <div className="p-6">
            <p className="font-titulo text-xl font-extrabold">📋 {editar ? `¿Guardar los cambios de ${editar.codigo}?` : "¿Está todo bien?"}</p>
            <p className="text-sm font-semibold text-suave">{editar ? "Así va a quedar la reserva." : "Revisa antes de guardar la reserva."}</p>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="font-bold text-suave">Llega</dt><dd className="font-semibold">{formatoLargo(resumen.entrada)} · {resumen.horaLlegada}</dd>
              <dt className="font-bold text-suave">Sale</dt><dd className="font-semibold">{formatoLargo(resumen.salida)} · {resumen.horaSalida}</dd>
              <dt className="font-bold text-suave">Noches</dt><dd className="font-semibold">{resumen.noches}</dd>
              <dt className="font-bold text-suave">Personas</dt><dd className="font-semibold">{textoHuespedes(resumen.huespedes, resumen.bebes)}</dd>
              <dt className="font-bold text-suave">Nombre</dt><dd className="font-semibold">{resumen.nombre}</dd>
              <dt className="font-bold text-suave">Celular</dt><dd className="font-semibold">{resumen.telefono}</dd>
              {resumen.documento && (<><dt className="font-bold text-suave">Cédula</dt><dd className="font-semibold">{resumen.documento}</dd></>)}
              {resumen.email && (<><dt className="font-bold text-suave">Correo</dt><dd className="font-semibold break-all">{resumen.email}</dd></>)}
            </dl>
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 rounded-[14px] bg-crema px-4 py-3 text-sm">
              <dt className="font-semibold">Precio {resumen.precioEscrito ? "acordado" : "de la web"}</dt><dd className="font-semibold text-right">{pesos(resumen.precio.base)}</dd>
              {resumen.precio.descuento > 0 && (
                <><dt className="font-semibold text-teja-oscura">🎁 {etiquetaDescuento(resumen.precio)}</dt><dd className="font-semibold text-right text-teja-oscura">−{pesos(resumen.precio.descuento)}</dd></>
              )}
              <dt className="font-extrabold">Total</dt><dd className="font-extrabold text-right">{pesos(resumen.precio.total)}</dd>
              <dt className="font-semibold">Anticipo</dt><dd className="font-semibold text-right">{pesos(resumen.precio.anticipo)}</dd>
              <dt className="font-semibold">Saldo al llegar</dt><dd className="font-semibold text-right">{pesos(resumen.precio.total - resumen.precio.anticipo)}</dd>
            </dl>
            <p className="mt-3 text-sm font-semibold">
              {editar
                ? editar.estado === "confirmada"
                  ? "✅ Sigue confirmada (el pago registrado no cambia)."
                  : resumen.horas
                    ? `⏳ Sigue pendiente, con ${resumen.horas} horas desde ahora para pagar el anticipo.`
                    : "⏳ Sigue pendiente, con el mismo plazo para pagar."
                : resumen.pagada
                  ? `✅ Anticipo ya pagado${resumen.referencia ? ` · ref. ${resumen.referencia}` : ""}: queda confirmada.`
                  : `⏳ Queda apartada ${resumen.horas} horas mientras paga el anticipo.`}
            </p>
            {resumen.nota && <p className="mt-1 text-sm font-semibold text-suave">📝 {resumen.nota}</p>}
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              {/* El foco empieza en «Corregir»: un Enter distraído no guarda nada. */}
              <button
                type="button"
                autoFocus
                onClick={() => dialogo.current?.close()}
                className="rounded-full border-2 border-black/10 px-5 py-2.5 text-sm font-extrabold hover:border-black/30"
              >
                Corregir
              </button>
              <button
                type="button"
                onClick={() => {
                  dialogo.current?.close();
                  confirmado.current = true;
                  form.current?.requestSubmit();
                }}
                className="boton-goma rounded-full bg-teja px-5 py-2.5 text-sm font-extrabold text-white"
              >
                {editar ? "Sí, guardar cambios" : "Sí, crear reserva"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </form>
  );
}
