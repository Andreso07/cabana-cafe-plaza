// Fotos de la página «Qué hacer cerca»: la que suba el dueño en el panel o, si no hay, una incluida
// en public/planes. Cada foto se une a su plan por el título.
import { db } from "./db";
import type { ClavePlan } from "./imagenesSitio";

export type CreditoFoto = { autor: string; licencia: string; enlaceLicencia: string; origen: string };
export type FotoPlan = { src: string; alt: string; propia: boolean; credito?: CreditoFoto };

const commons = (archivo: string) => `https://commons.wikimedia.org/wiki/File:${archivo}`;
const ccBySa = (autor: string, archivo: string): CreditoFoto => ({
  autor,
  licencia: "CC BY-SA 4.0",
  enlaceLicencia: "https://creativecommons.org/licenses/by-sa/4.0/deed.es",
  origen: commons(archivo),
});

/** Fotos incluidas, por título. Al cambiar una, dale otro nombre con `archivo`: la vieja queda en caché. Las de Wikimedia Commons obligan a nombrar al autor y la licencia. */
const INCLUIDAS: Record<string, { alt: string; archivo?: string; credito?: CreditoFoto }> = {
  "cafetales-de-narino": { alt: "La cabaña entre matas de café, con las montañas de Nariño al fondo" },
  "sandona-y-su-basilica": { archivo: "basilica-sandona", alt: "Basílica de Sandoná vista de frente y de lado" },
  "bombona-historia-en-consaca": {
    archivo: "bolivar-plazoleta",
    alt: "Letrero de Simón Bolívar en la Plazoleta de las 5 Naciones",
  },
  "iglesia-de-consaca": { alt: "Iglesia de Consacá, azul y blanca, detrás de las letras «Yo amo Consacá»" },
  "faldas-del-galeras": { archivo: "galeras-crater", alt: "Cráter y faldas del volcán Galeras, con humo en la cima" },
  "trapiches-de-panela": {
    alt: "Bloques de panela recién hecha en Nariño",
    credito: ccBySa("Geovanyme", "Panela_monopamba.jpg"),
  },
  "comida-tipica": {
    alt: "Helado de paila batido a mano en una paila de cobre",
    credito: ccBySa("Remux", "Helado_de_paila_03.jpg"),
  },
  "carnaval-de-negros-y-blancos": {
    alt: "Carroza del Carnaval de Negros y Blancos en Pasto",
    credito: ccBySa("Jhonsca", "Epifan%C3%ADa_Carroza_Carnaval_de_Negros_y_Blancos_2024.jpg"),
  },
};

/** «Sandoná y su Basílica» → «plan-sandona-y-su-basilica»; null si el título no tiene letras ni números. */
export function claveDePlan(titulo: string): ClavePlan | null {
  const s = titulo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s ? `plan-${s}` : null;
}

/** Foto de cada plan, en el mismo orden; null si el plan no tiene. */
export async function fotosDePlanes(titulos: string[]): Promise<(FotoPlan | null)[]> {
  const subidas = new Map<string, string>();
  try {
    const filas = await db()<{ clave: string; v: string }[]>`
      select clave, (extract(epoch from actualizado_en) * 1000)::bigint::text as v
      from imagenes_sitio where clave like 'plan-%'`;
    for (const f of filas) subidas.set(f.clave, f.v);
  } catch (e) {
    // La página vale más que sus fotos subidas: sin base se ven las incluidas.
    console.error("fotosDePlanes:", e instanceof Error ? e.message : e);
  }
  return titulos.map((titulo) => {
    const clave = claveDePlan(titulo);
    if (!clave) return null;
    const v = subidas.get(clave);
    if (v) return { src: `/api/sitio/${clave}?v=${v}`, alt: titulo, propia: true };
    const nombre = clave.slice("plan-".length);
    const incluida = Object.hasOwn(INCLUIDAS, nombre) ? INCLUIDAS[nombre] : null;
    return incluida ? { src: `/planes/${incluida.archivo ?? nombre}.jpg`, alt: incluida.alt, propia: false, credito: incluida.credito } : null;
  });
}
