import Link from "next/link";
import { redirect } from "next/navigation";
import { BotonConfirmar } from "@/components/BotonConfirmar";
import { FormReservaManual } from "@/components/FormReservaManual";
import { horarioDe } from "@/lib/reservaManual";
import { textoHuespedes, type Config } from "@/config/cabana";
import { esAdmin } from "@/lib/admin";
import { leerConfig } from "@/lib/config";
import { diasEntre, formatoLargo, hoyEnColombia, sumarDias } from "@/lib/fechas";
import { pesos } from "@/lib/precios";
import { ganadorasDeTodas } from "@/lib/regalos";
import {
  buscarReservas,
  listarBloqueos,
  obtenerReserva,
  POR_PAGINA,
  reservasQueLlegan,
  resumen,
  type Reserva,
  type EstadoReserva,
  type FiltroReservas,
} from "@/lib/store";
import { URL_SITIO } from "@/lib/sitio";
import { bloquear, cancelar, desbloquear, marcarPagada, nuevaReservaManual } from "../acciones";

const ETIQUETA: Record<EstadoReserva, string> = {
  pendiente: "bg-sol/30 text-[#7a4e00]",
  confirmada: "bg-cafe/15 text-cafe",
  cancelada: "bg-black/10 text-black/60",
  expirada: "bg-black/5 text-black/40",
};

const VISTAS = { proximas: "Próximas", pasadas: "Pasadas", todas: "Todas" } as const;
const ESTADOS = ["todos", "pendiente", "confirmada", "expirada", "cancelada"] as const;

const boton = "rounded-full px-3 py-1 text-xs font-extrabold";
const DIAS_LLEGADAS = 7; // hoy y los 6 siguientes
const campo = "rounded-[12px] border-2 border-black/[0.06] bg-white px-3 py-2 text-sm font-semibold";

/** Enlace de WhatsApp al celular del huésped, con el número en formato internacional. */
function whatsappDe(telefono: string, texto?: string): string {
  const numero = telefono.replace(/\D/g, "").replace(/^(\d{10})$/, "57$1");
  return `https://wa.me/${numero}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;
}

/** «hoy», «mañana» o «el lun, 16 nov 2026», según cuándo llega. */
function cuandoLlega(entrada: string, hoy: string): string {
  if (entrada === hoy) return "hoy";
  if (entrada === sumarDias(hoy, 1)) return "mañana";
  return `el ${formatoLargo(entrada)}`;
}

function recordatorio(r: Reserva, cfg: Config, hoy: string): string {
  const nombre = r.nombre.split(" ")[0];
  const saldo = r.total - r.anticipo;
  const h = horarioDe(r, cfg);
  return [
    `Hola ${nombre}, te escribimos de ${cfg.nombre}.`,
    `Te recordamos que te esperamos ${
      r.entrada === hoy || r.entrada === sumarDias(hoy, 1) ? `${cuandoLlega(r.entrada, hoy)}, ${formatoLargo(r.entrada)}` : cuandoLlega(r.entrada, hoy)
    }. La entrada es desde las ${h.llegada} y la salida el ${formatoLargo(r.salida)} hasta las ${h.salida.replace(/\.$/, "")}.`,
    r.estado === "pendiente"
      ? `Aún no hemos confirmado tu pago de ${pesos(r.anticipo)} para separar. Si ya lo hiciste, envíanos el comprobante por aquí.`
      : saldo > 0
        ? `El saldo por pagar al llegar es de ${pesos(saldo)}.`
        : "",
    `Cómo llegar: ${cfg.comoLlegar}`,
    cfg.mapsUrl,
    `Tu código de reserva es ${r.codigo}. ¡Buen viaje!`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Mensaje para mandarle al huésped la reserva manual que se acaba de crear. */
function mensajeReservaManual(r: Reserva, cfg: Config, cambio = false): string {
  const nombre = r.nombre.split(" ")[0];
  // Igual que en la página de la reserva: precio, descuento con su nombre y total.
  const cuentas =
    r.descuento > 0
      ? `Precio: ${pesos(r.total + r.descuento)}. ${r.descuentoNombre ?? "Descuento"}: −${pesos(r.descuento)}. Total: ${pesos(r.total)}.`
      : `Total: ${pesos(r.total)}.`;
  const h = horarioDe(r, cfg);
  return [
    `Hola ${nombre}, te escribimos de ${cfg.nombre}.`,
    `Tu reserva ${cambio ? "quedó actualizada" : "quedó registrada"}: llegas el ${formatoLargo(r.entrada)} a las ${h.llegada} y sales el ${formatoLargo(r.salida)} a las ${h.salida.replace(/\.$/, "")}. Huéspedes: ${textoHuespedes(r.huespedes, r.bebes)}.`,
    r.estado === "pendiente"
      ? `${cuentas} Para separar, el anticipo es de ${pesos(r.anticipo)}.`
      : `${cuentas} Ya recibimos tu anticipo de ${pesos(r.anticipo)}; el saldo de ${pesos(r.total - r.anticipo)} lo pagas al llegar.`,
    `Aquí ves tu reserva: ${URL_SITIO}/reserva/${r.codigo}`,
    `Tu código es ${r.codigo}. ¡Te esperamos!`,
  ].join("\n\n");
}

/** Llegadas de los próximos días, agrupadas por fecha. Mañana va resaltado: es cuando conviene el recordatorio. */
function ProximasLlegadas({ reservas, hoy, dias, cfg }: { reservas: Reserva[]; hoy: string; dias: number; cfg: Config }) {
  const manana = sumarDias(hoy, 1);
  const porDia = new Map<string, Reserva[]>();
  for (const r of reservas) porDia.set(r.entrada, [...(porDia.get(r.entrada) ?? []), r]);
  return (
    <section className="rounded-[20px] border-[3px] border-black/5 bg-white p-4">
      <h2 className="font-extrabold">🛎️ Próximas llegadas · {dias} días</h2>
      {porDia.size === 0 ? (
        <p className="mt-1 text-sm font-semibold text-suave">Nadie llega en los próximos {dias} días.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {[...porDia].map(([fecha, lista]) => (
            <div
              key={fecha}
              className={`rounded-[14px] p-3 ${fecha === manana ? "border-2 border-sol bg-sol/10" : "border-2 border-black/5"}`}
            >
              <p className="text-xs font-black tracking-widest uppercase text-suave">
                {fecha === hoy ? "Hoy" : fecha === manana ? "Mañana · envía el recordatorio" : ""} {fecha === hoy || fecha === manana ? "·" : ""}{" "}
                {formatoLargo(fecha)}
              </p>
              <ul className="mt-2 space-y-3">
                {lista.map((r) => {
                  const n = diasEntre(r.entrada, r.salida);
                  return (
                    <li key={r.codigo} className="text-sm">
                      <p className="font-bold">
                        {r.nombre} · {textoHuespedes(r.huespedes, r.bebes, true)} · {n} {n === 1 ? "noche" : "noches"}
                        {r.estado === "pendiente" && <span className={`${boton} ml-2 ${ETIQUETA.pendiente}`}>sin pagar</span>}
                      </p>
                      <p className="text-xs font-semibold text-suave">
                        {r.codigo} · sale {formatoLargo(r.salida)} · saldo al llegar {pesos(r.total - r.anticipo)}
                      </p>
                      <a
                        href={whatsappDe(r.telefono, recordatorio(r, cfg, hoy))}
                        target="_blank"
                        rel="noopener"
                        className="mt-1 inline-block rounded-full bg-[#15803d] text-white px-3 py-1.5 text-xs font-extrabold"
                      >
                        💬 Enviar recordatorio
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Cifra({ titulo, valor, detalle, tono }: { titulo: string; valor: string; detalle?: string; tono?: string }) {
  return (
    <div className={`rounded-[20px] border-[3px] border-black/5 bg-white p-4 ${tono ?? ""}`}>
      <p className="text-[11px] font-black tracking-widest text-suave uppercase">{titulo}</p>
      <p className="font-titulo text-[28px] font-extrabold leading-tight">{valor}</p>
      {detalle && <p className="text-xs font-bold text-suave">{detalle}</p>}
    </div>
  );
}

export default async function Panel({ searchParams }: PageProps<"/admin">) {
  // El layout también lo comprueba, pero Next ejecuta layout y página en paralelo:
  // sin esto, una visita sin sesión consultaría las reservas antes de ser redirigida.
  if (!(await esAdmin())) redirect("/admin/entrar");
  const sp = await searchParams;
  const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const vista = (uno(sp.vista) in VISTAS ? uno(sp.vista) : "proximas") as FiltroReservas["vista"];
  const estado = ((ESTADOS as readonly string[]).includes(uno(sp.estado)) ? uno(sp.estado) : "todos") as FiltroReservas["estado"];
  const q = uno(sp.q);
  const pagina = Math.max(1, Number(uno(sp.pagina)) || 1);

  const hoy = hoyEnColombia();
  const [cifras, { reservas, total }, bloqueos, llegadas, cfg] = await Promise.all([
    resumen(),
    buscarReservas({ vista, estado, q, pagina }),
    listarBloqueos(),
    reservasQueLlegan(hoy, sumarDias(hoy, DIAS_LLEGADAS - 1)),
    leerConfig(),
  ]);
  // Reservas que ganaron el regalo de una promoción (las primeras N pagadas).
  const ganadoras = await ganadorasDeTodas(cfg.descuentos).catch(() => new Map());
  // Resultado del formulario de reserva manual.
  const creada = /^CP-[A-Z0-9]{6}$/.test(uno(sp.creada)) ? await obtenerReserva(uno(sp.creada)) : undefined;
  const errorManual = uno(sp.error).slice(0, 200);
  // Resultado de «Editar»: la reserva tal como quedó, para avisarle al huésped del cambio.
  const editada = /^CP-[A-Z0-9]{6}$/.test(uno(sp.editada)) ? await obtenerReserva(uno(sp.editada)) : undefined;
  const ocupacion = cifras.diasDelMes ? Math.round((cifras.nochesOcupadasMes / cifras.diasDelMes) * 100) : 0;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const enlace = (cambios: Record<string, string | number>) => {
    const p = new URLSearchParams({ vista, estado, q, pagina: String(pagina), ...Object.fromEntries(Object.entries(cambios).map(([k, v]) => [k, String(v)])) });
    return `/admin?${p.toString()}`;
  };

  return (
    <main className="space-y-10">
      <section>
        <h1 className="font-titulo text-[34px] font-extrabold leading-tight">Tablero</h1>
        <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
          <Cifra titulo="Próximas confirmadas" valor={String(cifras.proximasConfirmadas)} detalle="Reservas por llegar" />
          <Cifra
            titulo="Por confirmar"
            valor={String(cifras.pendientes)}
            detalle={cifras.pagosReportados > 0 ? `${cifras.pagosReportados} con comprobante por verificar` : "Esperando pago"}
            tono={cifras.pagosReportados > 0 ? "border-teja bg-teja/5" : cifras.pendientes > 0 ? "border-sol bg-sol/10" : ""}
          />
          <Cifra
            titulo="Ocupación del mes"
            valor={`${ocupacion}%`}
            detalle={`${cifras.nochesOcupadasMes} de ${cifras.diasDelMes} noches`}
          />
          <Cifra titulo="Ventas del mes" valor={pesos(cifras.ingresosMes)} detalle={`Anticipos recibidos: ${pesos(cifras.anticiposMes)}`} />
        </div>
      </section>

      <ProximasLlegadas reservas={llegadas} hoy={hoy} dias={DIAS_LLEGADAS} cfg={cfg} />

      {cifras.conNotas.length > 0 && (
        <section className="rounded-[20px] border-[3px] border-teja bg-teja/5 p-4 text-sm space-y-1">
          <h2 className="font-extrabold">⚠️ Requieren atención</h2>
          {cifras.conNotas.map((r) => (
            <p key={r.codigo} className="font-semibold"><strong>{r.codigo}</strong> ({r.nombre}): {r.notas}</p>
          ))}
        </section>
      )}

      <section id="reservas" className="scroll-mt-20">
        {editada && (
          <div className="mb-4 rounded-[16px] border-2 border-cafe bg-cafe/10 p-4 text-sm font-semibold space-y-2">
            <p className="font-extrabold">
              ✅ Reserva {editada.codigo} actualizada · {editada.nombre} · {formatoLargo(editada.entrada)} → {formatoLargo(editada.salida)} ·{" "}
              {pesos(editada.total)}
            </p>
            <a
              href={whatsappDe(editada.telefono, mensajeReservaManual(editada, cfg, true))}
              target="_blank"
              rel="noopener"
              className="inline-block rounded-full bg-[#15803d] text-white px-3 py-1.5 text-xs font-extrabold"
            >
              💬 Avisarle del cambio por WhatsApp
            </a>
          </div>
        )}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-titulo text-2xl font-extrabold">Reservas</h2>
          <form className="flex flex-wrap gap-2 items-center" action="/admin">
            <select name="vista" defaultValue={vista} className={campo}>
              {Object.entries(VISTAS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
            <select name="estado" defaultValue={estado} className={campo}>
              {ESTADOS.map((e) => <option key={e} value={e}>{e === "todos" ? "Todos los estados" : e}</option>)}
            </select>
            <input name="q" defaultValue={q} placeholder="Nombre, cédula, código…" className={`${campo} w-48`} />
            <button className="rounded-full bg-teja text-white px-4 py-2 text-sm font-extrabold">Buscar</button>
          </form>
        </div>
        <p className="mt-2 text-xs font-bold text-suave">{total} {total === 1 ? "reserva" : "reservas"}</p>

        <div className="mt-3 overflow-x-auto rounded-[20px] border-[3px] border-black/5 bg-white">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-suave border-b-2 border-black/5">
              <tr>
                <th className="py-3 px-3">Código</th>
                <th className="px-3">Fechas</th>
                <th className="px-3">Huésped</th>
                <th className="px-3">Valor</th>
                <th className="px-3">Estado</th>
                <th className="px-3" />
              </tr>
            </thead>
            <tbody>
              {reservas.length === 0 && (
                <tr><td colSpan={6} className="py-8 px-3 text-center font-semibold text-suave">No hay reservas con esos filtros.</td></tr>
              )}
              {reservas.map((r) => {
                const n = diasEntre(r.entrada, r.salida);
                const enCasa = r.estado === "confirmada" && r.entrada <= hoy && r.salida > hoy;
                const porVerificar = Boolean(r.pagoReportado) && (r.estado === "pendiente" || r.estado === "expirada");
                return (
                  <tr key={r.codigo} className={`border-b border-black/5 align-top ${porVerificar ? "bg-sol/10" : ""}`}>
                    <td className="py-3 px-3 font-mono text-xs">{r.codigo}</td>
                    <td className="py-3 px-3 font-semibold whitespace-nowrap">
                      {formatoLargo(r.entrada)}<br />→ {formatoLargo(r.salida)}
                      <span className="block text-xs text-suave">{n} {n === 1 ? "noche" : "noches"}{enCasa && " · 🏡 hospedados"}</span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-bold">{r.nombre}</span> · {textoHuespedes(r.huespedes, r.bebes, true)}
                      {(r.documento || r.email) && (
                        <span className="block text-xs text-suave">{[r.documento && `CC ${r.documento}`, r.email].filter(Boolean).join(" · ")}</span>
                      )}
                      {(r.horaLlegada || r.horaSalida) && (
                        <span className="block text-xs font-bold text-cafe">🕒 {horarioDe(r, cfg).llegada} → {horarioDe(r, cfg).salida}</span>
                      )}
                      {r.notaAdmin && (
                        <span className="mt-0.5 block rounded-lg bg-cafe/10 px-2 py-0.5 text-xs font-bold text-cafe">✍️ {r.notaAdmin}</span>
                      )}
                      <a
                        href={whatsappDe(r.telefono)}
                        target="_blank"
                        rel="noopener"
                        className="text-xs font-bold text-cafe underline"
                      >
                        💬 {r.telefono}
                      </a>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="font-bold">{pesos(r.total)}</span>
                      <span className="block text-xs text-suave">separa {pesos(r.anticipo)}</span>
                      {r.descuento > 0 && <span className="block text-xs text-cafe">🎁 −{pesos(r.descuento)}</span>}
                      {r.codigoDescuento && (
                        <span className="block text-xs font-bold text-cafe">🤝 Código {r.codigoDescuento}</span>
                      )}
                      {ganadoras.has(r.codigo) && (
                        <span className="mt-0.5 inline-block rounded-full bg-[#111] px-2 py-0.5 text-[11px] font-extrabold text-white">
                          🎁 Ganó regalo {ganadoras.get(r.codigo)?.nombre}
                        </span>
                      )}
                      {r.pago && <span className="block text-xs text-suave">{r.pago.proveedor}: {r.pago.id}</span>}
                      {porVerificar && r.pagoReportado && (
                        <span className="mt-1 block rounded-lg bg-sol/30 px-2 py-1 text-xs font-bold text-[#7a4e00]">
                          🧾 Comprobante del cliente:
                          <span className="block font-mono text-sm select-all">{r.pagoReportado.referencia}</span>
                          <span className="block font-semibold">
                            {new Date(r.pagoReportado.fecha).toLocaleString("es-CO", {
                              timeZone: "America/Bogota", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
                            })}{" "}
                            · búscalo en tu Nequi por {pesos(r.anticipo)}
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3"><span className={`${boton} ${ETIQUETA[r.estado]}`}>{r.estado}</span></td>
                    <td className="py-3 px-3 space-y-2 min-w-48">
                      {(r.estado === "pendiente" || r.estado === "expirada") && (
                        <form action={marcarPagada} className="flex gap-1">
                          <input type="hidden" name="codigo" value={r.codigo} />
                          <input
                            name="referencia"
                            placeholder="Ref. del pago"
                            defaultValue={r.pagoReportado?.referencia}
                            className={`${campo} w-28 py-1 text-xs`}
                          />
                          <button className={`${boton} bg-cafe text-white`}>Pagada</button>
                        </form>
                      )}
                      {(r.estado === "pendiente" || r.estado === "confirmada") && (
                        <Link href={`/admin/editar/${r.codigo}`} className={`${boton} inline-block border-2 border-teja text-teja-oscura`}>
                          ✏️ Editar
                        </Link>
                      )}
                      {r.estado !== "cancelada" && (
                        <form action={cancelar}>
                          <input type="hidden" name="codigo" value={r.codigo} />
                          <BotonConfirmar
                            pregunta={`¿Cancelar la reserva ${r.codigo} de ${r.nombre}? Las fechas quedarán libres.`}
                            className={`${boton} border-2 border-black/10`}
                          >
                            Cancelar
                          </BotonConfirmar>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {paginas > 1 && (
          <div className="mt-3 flex gap-2 items-center text-sm font-bold">
            {pagina > 1 && <Link href={enlace({ pagina: pagina - 1 })} className="underline">← Anterior</Link>}
            <span className="text-suave">Página {pagina} de {paginas}</span>
            {pagina < paginas && <Link href={enlace({ pagina: pagina + 1 })} className="underline">Siguiente →</Link>}
          </div>
        )}
      </section>

      <section id="manual" className="scroll-mt-20">
        <h2 className="font-titulo text-2xl font-extrabold">Nueva reserva manual</h2>
        <p className="text-sm font-semibold text-suave mb-3">
          Para excepciones que la web no permite: llegar un lunes, un precio que acordaste por WhatsApp, más noches
          de las normales. Ocupa las fechas igual que una reserva de la web y no se monta sobre otra.
        </p>
        {creada && (
          <div className="mb-4 rounded-[16px] border-2 border-cafe bg-cafe/10 p-4 text-sm font-semibold space-y-2">
            <p className="font-extrabold">
              ✅ Reserva {creada.codigo} creada · {creada.nombre} · {formatoLargo(creada.entrada)} → {formatoLargo(creada.salida)} ·{" "}
              {pesos(creada.total)}{creada.descuento > 0 && ` con −${pesos(creada.descuento)} de descuento`} ({creada.estado === "confirmada" ? "anticipo pagado" : `debe separar ${pesos(creada.anticipo)}`})
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href={whatsappDe(creada.telefono, mensajeReservaManual(creada, cfg))}
                target="_blank"
                rel="noopener"
                className="rounded-full bg-[#15803d] text-white px-3 py-1.5 text-xs font-extrabold"
              >
                💬 Mandársela por WhatsApp
              </a>
              <a href={`/reserva/${creada.codigo}`} target="_blank" className="rounded-full border-2 border-black/10 px-3 py-1.5 text-xs font-extrabold">
                Ver la reserva ↗
              </a>
            </div>
          </div>
        )}
        {errorManual && (
          <p role="alert" className="mb-4 rounded-[16px] border-2 border-teja bg-teja/10 p-3 text-sm font-bold text-teja-oscura">
            ⚠️ {errorManual}
          </p>
        )}
        {/* La «key» vuelve a montar el formulario después de guardar o de un error (limpia el «Guardando…»). */}
        <FormReservaManual
          key={creada?.codigo ?? errorManual ?? "nueva"}
          accion={nuevaReservaManual}
          cfg={{
            precios: cfg.precios, preciosGrupo: cfg.preciosGrupo, personasPrecioBase: cfg.personasPrecioBase,
            extraPorPersona: cfg.extraPorPersona, nochesCerradas: cfg.nochesCerradas, porcentajeAnticipo: cfg.porcentajeAnticipo,
            minNoches: cfg.minNoches, fechasEspeciales: cfg.fechasEspeciales, descuentos: cfg.descuentos,
          }}
          capacidad={cfg.capacidad}
          hoy={hoy}
          horario={{ checkIn: cfg.checkIn, checkOut: cfg.checkOut }}
        />
      </section>

      <section id="bloquear" className="scroll-mt-24">
        <h2 className="font-titulo text-2xl font-extrabold">Bloquear fechas</h2>
        <p className="text-sm font-semibold text-suave mb-3">
          Para mantenimiento, uso propio o reservas que te hacen por fuera de la web.
        </p>
        <form action={bloquear} className="flex flex-wrap gap-2 items-end">
          <label className="text-sm font-bold">Desde<br /><input type="date" name="desde" required min={hoy} className={campo} /></label>
          <label className="text-sm font-bold">Hasta (incluido)<br /><input type="date" name="hasta" min={hoy} className={campo} /></label>
          <label className="text-sm font-bold">Motivo<br /><input name="motivo" placeholder="Mantenimiento" className={campo} /></label>
          <button className="rounded-full bg-teja text-white px-4 py-2 text-sm font-extrabold">Bloquear</button>
        </form>
        <ul className="mt-4 space-y-2 text-sm font-semibold">
          {bloqueos.length === 0 && <li className="text-suave">No hay fechas bloqueadas.</li>}
          {bloqueos.map((b) => (
            <li key={b.id} className="flex gap-3 items-center">
              <span>🔒 {formatoLargo(b.desde)} → {formatoLargo(b.hasta)} · {b.motivo}</span>
              <form action={desbloquear}>
                <input type="hidden" name="id" value={b.id} />
                <button className="underline text-suave text-xs">Quitar</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
