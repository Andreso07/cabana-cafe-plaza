import { aDate, type Fecha } from "@/lib/fechas";
import type { Config } from "@/config/cabana";

/** El aviso se ve si está prendido y no ha llegado el día de regreso (sin fecha: hasta que se apague). */
export function avisoObraVisible(aviso: Config["avisoObra"], hoy: Fecha): boolean {
  return aviso.activo && (!aviso.regreso || hoy < aviso.regreso);
}

/** «2 de enero» */
export function diaDeRegreso(f: Fecha): string {
  return new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", day: "numeric", month: "long" }).format(aDate(f));
}

/** Franja bajo la barra: la cabaña está en arreglos, pero se puede reservar para después. */
export function FranjaObra({ aviso, conLuces }: { aviso: Config["avisoObra"]; conLuces: boolean }) {
  return (
    // Con temporada, las luces cuelgan de la barra: el texto baja un poco para que no lo tapen.
    <div className={`bg-sol text-tinta px-4 pb-3 text-center text-[15px] leading-snug font-bold ${conLuces ? "pt-6" : "pt-3"}`}>
      <span aria-hidden>🔨 </span>
      <b className="font-black">{aviso.mensaje}</b>{" "}
      {aviso.regreso ? (
        <>Volvemos a recibir huéspedes desde el <b className="font-black">{diaDeRegreso(aviso.regreso)}</b>.</>
      ) : (
        <>Muy pronto volvemos a recibir huéspedes.</>
      )}{" "}
      <a href="#reservar" className="font-black underline whitespace-nowrap">Reserva para después →</a>
    </div>
  );
}

/** Recuadro encima del calendario: explica por qué hay noches cerradas. */
export function NotaObra({ aviso }: { aviso: Config["avisoObra"] }) {
  return (
    <p className="mx-auto mb-8 max-w-[640px] rounded-[18px] border-2 border-sol bg-white px-4 py-3 text-center text-sm font-bold text-tinta">
      <span aria-hidden>🔨 </span>
      Cabaña en mejoras: hay noches cerradas por los arreglos.{" "}
      {aviso.regreso ? `Ya puedes reservar desde el ${diaDeRegreso(aviso.regreso)}.` : "Puedes reservar las que ves libres."}
    </p>
  );
}
