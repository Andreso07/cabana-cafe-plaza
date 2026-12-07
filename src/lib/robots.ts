// Visitas que no son de personas: buscadores, vistas previas de enlaces, navegadores sin pantalla
// (como el que usa Vercel para revisar cada versión) y las mediciones de velocidad de Google.
// Se usa en el contador de visitas y para no grabarlas en Clarity.
export const AGENTE_DE_ROBOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed/i;

/** ¿Este navegador es un robot? Solo en el navegador; `navigator.webdriver` lo marcan los automatizados. */
export function esNavegadorRobot(): boolean {
  if (typeof navigator === "undefined") return false;
  return navigator.webdriver === true || AGENTE_DE_ROBOT.test(navigator.userAgent);
}
