"use client";

import { useEffect } from "react";
import { marcarEnClarity } from "@/lib/clarity";

/** Secciones de la portada y cómo se llaman en Clarity. */
const SECCIONES: [id: string, nombre: string][] = [
  ["servicios", "Vio servicios"],
  ["planes", "Vio planes"],
  ["reservar", "Vio calendario"],
  ["resenas", "Vio reseñas"],
  ["antes-de-venir", "Vio reglas y cómo llegar"],
  ["preguntas", "Vio preguntas frecuentes"],
];

/** Anota en Clarity, una vez por visita, cada sección que el visitante alcanza a ver. */
export function SeccionesClarity() {
  useEffect(() => {
    const vistas = new Set<string>();
    const observador = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          if (!e.isIntersecting || vistas.has(e.target.id)) continue;
          vistas.add(e.target.id);
          const nombre = SECCIONES.find(([id]) => id === e.target.id)?.[1];
          if (nombre) marcarEnClarity(nombre);
          observador.unobserve(e.target);
        }
      },
      // Cuenta cuando la sección ocupa la mitad de abajo de la pantalla, no al asomarse un borde.
      { rootMargin: "0px 0px -50% 0px" },
    );
    // Las secciones de abajo pueden llegar después (la página se manda por partes): se buscan otra
    // vez cada vez que cambia la página, hasta tenerlas todas.
    const vigiladas = new Set<Element>();
    const buscar = () => {
      for (const [id] of SECCIONES) {
        const el = document.getElementById(id);
        // Se vigila el elemento, no el id: si React reemplaza la sección, se vigila la nueva.
        if (el && !vigiladas.has(el)) {
          vigiladas.add(el);
          observador.observe(el);
        }
      }
    };
    const cambios = new MutationObserver(buscar);
    cambios.observe(document.body, { childList: true, subtree: true });
    buscar();
    return () => {
      observador.disconnect();
      cambios.disconnect();
    };
  }, []);
  return null;
}
