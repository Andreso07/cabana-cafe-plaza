// Marcas en la línea de tiempo de las grabaciones de Clarity («Vio planes», «Tocó un plan»…), para
// saber en qué parte de la página va cada visitante: con el enmascaramiento «Estricto» el texto se ve
// como puntos. Si Clarity no está cargado (panel, desarrollo, el dueño), no hace nada.

type ConClarity = Window & { clarity?: (accion: "event", nombre: string) => void };

export function marcarEnClarity(nombre: string): void {
  if (typeof window === "undefined") return;
  (window as ConClarity).clarity?.("event", nombre);
}
