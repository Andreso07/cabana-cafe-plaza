// Cuentas de una reserva manual del panel. Las usa el formulario (para el resumen que se ve antes de
// guardar) y el servidor (para lo que se guarda), así que los dos dan siempre las mismas cifras.

/** Descuento máximo que se puede dar a mano: la reserva nunca queda gratis ni en cero. */
export const DESCUENTO_MANUAL_MAX = 90;

export type PrecioManual = {
  /** Precio antes del descuento: el que escribió el dueño o el de la web. */
  base: number;
  porcentaje: number;
  /** Pesos que se rebajan (base − total). */
  descuento: number;
  total: number;
  anticipo: number;
};

const aMil = (n: number) => Math.round(n / 1000) * 1000;

/** Lo mínimo que puede quedar a pagar con un descuento en pesos: lo mismo que con el % máximo. */
export const minimoTotal = (base: number) => Math.max(1_000, aMil((base * (100 - DESCUENTO_MANUAL_MAX)) / 100));

/**
 * Aplica el descuento y calcula el anticipo. El total se redondea a miles (como en la web), y el
 * anticipo, si no se escribió, es el porcentaje del total ya rebajado.
 */
export function precioManual(
  base: number,
  porcentaje: number,
  porcentajeAnticipo: number,
  anticipoEscrito?: number | null,
  /** Descuento en pesos (p. ej. 50.000). Si viene, manda sobre el porcentaje. */
  monto?: number | null,
): PrecioManual {
  const rebajaPesos = monto && monto > 0 ? Math.min(Math.round(monto), base - minimoTotal(base)) : 0;
  const p = rebajaPesos ? 0 : Math.min(Math.max(Math.round(porcentaje) || 0, 0), DESCUENTO_MANUAL_MAX);
  const total = Math.max(1_000, rebajaPesos ? base - rebajaPesos : p ? aMil((base * (100 - p)) / 100) : base);
  const anticipo = anticipoEscrito
    ? Math.min(anticipoEscrito, total)
    : Math.max(1_000, Math.min(total, aMil((total * porcentajeAnticipo) / 100)));
  return { base, porcentaje: p, descuento: Math.max(0, base - total), total, anticipo };
}

/** Nombre del descuento que ve el huésped: el que escribió el dueño o uno genérico. */
export const nombreDescuentoManual = (p: number, escrito?: string) =>
  escrito?.trim() || (p ? `Descuento especial ${p}%` : "Descuento especial");

/** "14:00" → "2:00 p. m.", "12:00" → "12:00 m.", "09:30" → "9:30 a. m." (como se escriben las horas en la web). */
export function horaBonita(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (h === 12 && m === 0) return "12:00 m.";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
}

export const esHora = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Horas de llegada y salida de una reserva: las acordadas, o si no hay, las generales de la web. */
export function horarioDe(
  r: { horaLlegada?: string; horaSalida?: string },
  cfg: { checkIn: string; checkOut: string },
): { llegada: string; salida: string; acordado: boolean } {
  return {
    llegada: r.horaLlegada ? horaBonita(r.horaLlegada) : cfg.checkIn,
    salida: r.horaSalida ? horaBonita(r.horaSalida) : cfg.checkOut,
    acordado: Boolean(r.horaLlegada || r.horaSalida),
  };
}
