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

/**
 * Aplica el descuento y calcula el anticipo. El total se redondea a miles (como en la web), y el
 * anticipo, si no se escribió, es el porcentaje del total ya rebajado.
 */
export function precioManual(
  base: number,
  porcentaje: number,
  porcentajeAnticipo: number,
  anticipoEscrito?: number | null,
): PrecioManual {
  const p = Math.min(Math.max(Math.round(porcentaje) || 0, 0), DESCUENTO_MANUAL_MAX);
  const total = Math.max(1_000, p ? aMil((base * (100 - p)) / 100) : base);
  const anticipo = anticipoEscrito
    ? Math.min(anticipoEscrito, total)
    : Math.max(1_000, Math.min(total, aMil((total * porcentajeAnticipo) / 100)));
  return { base, porcentaje: p, descuento: Math.max(0, base - total), total, anticipo };
}

export const nombreDescuentoManual = (p: number) => `Descuento especial ${p}%`;
