import type { Config } from "@/config/cabana";

export type PreguntaFrecuente = { pregunta: string; respuesta: string };

const pesos = (n: number) => `$${n.toLocaleString("es-CO")}`;
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/**
 * Preguntas frecuentes de la portada. Las respuestas salen de la configuración del panel (precios,
 * horario, servicios, anticipo), así que nunca contradicen al resto de la web: si se cambia un precio
 * en el panel, cambia aquí también. Una pregunta cuyo dato no está configurado no se muestra.
 */
export function preguntasFrecuentes(cfg: Config): PreguntaFrecuente[] {
  const lista: PreguntaFrecuente[] = [];
  const lugar = [cfg.vereda, cfg.municipio, cfg.departamento].filter(Boolean).join(", ");

  const precios = Object.values(cfg.precios).filter((p) => p > 0);
  if (precios.length) {
    const desde = Math.min(...precios);
    const extra =
      cfg.extraPorPersona > 0
        ? ` El precio es para ${cfg.personasPrecioBase} personas; cada persona más suma ${pesos(cfg.extraPorPersona)} por noche.`
        : "";
    lista.push({
      pregunta: `¿Cuánto cuesta una noche en ${cfg.nombre}?`,
      respuesta:
        `Desde ${pesos(desde)} por noche, por la cabaña completa. El precio cambia según el día: entre semana es más ` +
        `económico que el fin de semana y los festivos.${extra} En el calendario de esta página ves el precio exacto de tus fechas, con las promociones vigentes, antes de reservar.`,
    });
  }

  lista.push({
    pregunta: "¿Dónde queda la cabaña y cómo llego?",
    respuesta: `Queda en ${lugar}. ${cfg.comoLlegar} En la sección «Cómo llegar» tienes la ruta en Google Maps y en Waze.`.replace(/\.\./g, "."),
  });

  lista.push({
    pregunta: "¿Cuántas personas caben?",
    respuesta: `Hasta ${cfg.capacidad} personas, con la cabaña completa y privada para ustedes. Los bebés menores de 2 años no cuentan en la capacidad y no pagan (tampoco incluyen desayuno).`,
  });

  const desayuno = cfg.servicios.find((s) => /desayuno/i.test(`${s.titulo} ${s.detalle}`));
  if (desayuno) lista.push({ pregunta: "¿Incluye desayuno?", respuesta: `Sí. ${desayuno.detalle}.`.replace(/\.\./g, ".") });

  if (cfg.servicios.some((s) => /mascota|pet/i.test(`${s.titulo} ${s.detalle}`))) {
    lista.push({ pregunta: "¿Puedo llevar a mi mascota?", respuesta: "Sí, la cabaña es pet-friendly: tu mascota también puede venir." });
  }

  const cerrados = cfg.nochesCerradas.map((d) => DIAS[d]).filter(Boolean);
  lista.push({
    pregunta: "¿A qué hora es la entrada y la salida?",
    respuesta:
      `La entrada es desde las ${cfg.checkIn} y la salida hasta las ${cfg.checkOut.replace(/\.$/, "")}.` +
      (cerrados.length ? ` Los ${cerrados.join(" y ")} no se reciben llegadas, salvo que sea festivo.` : ""),
  });

  lista.push({
    pregunta: "¿Cómo reservo?",
    respuesta:
      `Elige tus fechas en el calendario de esta página, llena tus datos y separa con el ${cfg.porcentajeAnticipo}% del total; ` +
      `el resto se paga al llegar. Tus fechas quedan apartadas ${cfg.horasApartado} horas mientras pagas.`,
  });

  if (cfg.cancelacion.length) {
    lista.push({ pregunta: "¿Puedo cancelar o cambiar la fecha?", respuesta: cfg.cancelacion.join(" ") });
  }
  return lista;
}

/** Las mismas preguntas en el formato que leen Google y los asistentes (schema.org FAQPage). */
export function fichaDePreguntas(preguntas: PreguntaFrecuente[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: preguntas.map((p) => ({
      "@type": "Question",
      name: p.pregunta,
      acceptedAnswer: { "@type": "Answer", text: p.respuesta },
    })),
  };
}
