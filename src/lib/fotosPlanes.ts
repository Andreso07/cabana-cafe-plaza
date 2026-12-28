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

/** Fotos incluidas, por título. Las de Wikimedia Commons obligan a nombrar al autor y la licencia. */
const INCLUIDAS: Record<string, { alt: string; credito?: CreditoFoto }> = {
  "cafetales-de-narino": { alt: "La cabaña entre matas de café, con las montañas de Nariño al fondo" },
  "sandona-y-su-basilica": {
    alt: "Basílica de Sandoná vista desde el parque",
    credito: ccBySa("Sebastian Bolivar", "Sandon%C3%A11604382_1075121959186232_9017940041032646578_n.jpg"),
  },
  "bombona-historia-en-consaca": {
    alt: "Vista del pueblo de Consacá, Nariño",
    credito: { autor: "Byron Portilla", licencia: "dominio público", enlaceLicencia: "", origen: commons("Consaca.jpg") },
  },
  "faldas-del-galeras": {
    alt: "Volcán Galeras visto desde Pasto",
    credito: ccBySa("Felipeortegag", "Volc%C3%A1n_Galeras_y_Pasto.jpg"),
  },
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
    return incluida ? { src: `/planes/${nombre}.jpg`, propia: false, ...incluida } : null;
  });
}
