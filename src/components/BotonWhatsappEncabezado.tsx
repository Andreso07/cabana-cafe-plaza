"use client";

import { usePathname } from "next/navigation";

/**
 * Botón de WhatsApp del encabezado. Es para que los clientes escriban: en el panel (/admin) no sirve
 * de nada al dueño, así que ahí no se muestra.
 */
export function BotonWhatsappEncabezado({ enlace, telefono }: { enlace: string; telefono: string }) {
  const ruta = usePathname();
  if (ruta.startsWith("/admin")) return null;
  return (
    <a
      href={enlace}
      target="_blank"
      rel="noopener"
      className="boton-whatsapp palpito shrink-0 flex items-center gap-2 bg-[#15803d] text-white font-extrabold text-sm px-4 py-2.5 rounded-full"
    >
      <span aria-hidden>💬</span>
      <span className="hidden sm:inline">WhatsApp {telefono}</span>
      <span className="sm:hidden">WhatsApp</span>
    </a>
  );
}
