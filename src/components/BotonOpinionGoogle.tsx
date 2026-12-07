// «Califícanos en Google»: lleva al formulario de opiniones del Perfil de Negocio. Sin enlace en el
// panel (Configuración → Textos → «Enlace para opinar en Google») no se muestra nada.
export function BotonOpinionGoogle({ enlace, className = "" }: { enlace: string; className?: string }) {
  if (!enlace) return null;
  return (
    <a
      href={enlace}
      target="_blank"
      rel="noopener"
      className={`boton-suave flex items-center justify-center gap-2 rounded-full border-2 border-teja bg-white px-5 py-3 font-extrabold text-tinta ${className}`}
    >
      <span aria-hidden>⭐</span> Califícanos en Google
    </a>
  );
}
