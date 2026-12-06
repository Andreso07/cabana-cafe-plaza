import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FormReservaManual } from "@/components/FormReservaManual";
import { esAdmin } from "@/lib/admin";
import { leerConfig } from "@/lib/config";
import { formatoLargo, hoyEnColombia } from "@/lib/fechas";
import { precioManual } from "@/lib/reservaManual";
import { obtenerReserva } from "@/lib/store";
import { editarReservaPanel } from "../../../acciones";

/** Editar una reserva activa: el mismo formulario de la reserva manual, ya lleno, con su ventana de confirmación. */
export default async function EditarReserva({ params, searchParams }: PageProps<"/admin/editar/[codigo]">) {
  // Ver la nota en ../../page.tsx: layout y página corren en paralelo.
  if (!(await esAdmin())) redirect("/admin/entrar");
  const { codigo } = await params;
  const sp = await searchParams;
  const error = (Array.isArray(sp.error) ? sp.error[0] : sp.error)?.slice(0, 200);
  if (!/^CP-[A-Z0-9]{6}$/.test(codigo)) notFound();
  const [r, cfg] = await Promise.all([obtenerReserva(codigo), leerConfig()]);
  if (!r) notFound();
  const hoy = hoyEnColombia();
  const editable = r.estado === "pendiente" || r.estado === "confirmada";
  const base = r.total + r.descuento;
  // Si el descuento guardado no sale de un porcentaje redondo (p. ej. −$ 50.000), se muestra en pesos.
  const porcentaje = base ? Math.round((r.descuento * 100) / base) : 0;
  const esPorcentaje = r.descuento === 0 || precioManual(base, porcentaje, cfg.porcentajeAnticipo).total === r.total;

  return (
    <main className="space-y-4">
      <Link href="/admin#reservas" className="text-sm font-bold text-suave underline">← Volver a las reservas</Link>
      <h1 className="font-titulo text-[30px] font-extrabold leading-tight">Editar reserva {r.codigo}</h1>
      <p className="text-sm font-semibold text-suave">
        {r.nombre} · {formatoLargo(r.entrada)} → {formatoLargo(r.salida)} · {r.estado}. Cambia lo que necesites; antes de
        guardar verás cómo queda. Si mueves las fechas, se revisa que no choquen con otra reserva ni con un bloqueo.
      </p>
      {error && (
        <p role="alert" className="rounded-[16px] border-2 border-teja bg-teja/10 p-3 text-sm font-bold text-teja-oscura">⚠️ {error}</p>
      )}
      {editable ? (
        <FormReservaManual
          key={error ?? "editar"}
          accion={editarReservaPanel}
          cfg={{
            precios: cfg.precios, preciosGrupo: cfg.preciosGrupo, personasPrecioBase: cfg.personasPrecioBase,
            extraPorPersona: cfg.extraPorPersona, nochesCerradas: cfg.nochesCerradas, porcentajeAnticipo: cfg.porcentajeAnticipo,
            minNoches: cfg.minNoches, fechasEspeciales: cfg.fechasEspeciales, descuentos: cfg.descuentos,
          }}
          capacidad={cfg.capacidad}
          hoy={hoy}
          horario={{ checkIn: cfg.checkIn, checkOut: cfg.checkOut }}
          editar={{
            codigo: r.codigo,
            estado: r.estado as "pendiente" | "confirmada",
            entrada: r.entrada,
            salida: r.salida,
            huespedes: r.huespedes,
            nombre: r.nombre,
            telefono: r.telefono,
            documento: r.documento,
            email: r.email,
            base,
            porcentaje,
            monto: esPorcentaje ? undefined : r.descuento,
            // El nombre genérico («Descuento especial 10%») se rehace solo; uno propio se conserva.
            nombreDescuento: r.descuentoNombre && !r.descuentoNombre.startsWith("Descuento especial") ? r.descuentoNombre : "",
            anticipo: r.anticipo,
            horaLlegada: r.horaLlegada,
            horaSalida: r.horaSalida,
            bebes: r.bebes ?? 0,
            nota: r.notaAdmin && r.notaAdmin !== "Reserva manual" ? r.notaAdmin : "",
          }}
        />
      ) : (
        <p className="rounded-[16px] border-2 border-black/10 bg-white p-4 text-sm font-bold">
          Esta reserva está {r.estado}: ya no se puede editar. Si el huésped quiere venir, crea una reserva manual nueva.
        </p>
      )}
    </main>
  );
}
