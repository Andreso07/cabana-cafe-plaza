"use client";

import { usePathname } from "next/navigation";

/**
 * Botón de WhatsApp del encabezado. Es para que los clientes escriban: en el panel (/admin) no sirve
 * de nada al dueño, así que ahí no se muestra.
 */
// Solo dice «WhatsApp», sin el número: el botón ya abre el chat, y un número a la vista lo copian
// los robots que recogen teléfonos para mandar spam.
export function BotonWhatsappEncabezado({ enlace }: { enlace: string }) {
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
      <span>WhatsApp</span>
    </a>
  );
}
