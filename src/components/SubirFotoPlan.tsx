"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { dibujar } from "./SubirImagenMarca";
import { esImagen } from "@/lib/reducirImagen";

/** Panel: cambia la foto de un plan de «Qué hacer cerca». Se recorta al centro, a 960×640. */
export function SubirFotoPlan({ clave, titulo, actual, propia }: { clave: string; titulo: string; actual: string | null; propia: boolean }) {
  const router = useRouter();
  const [estado, setEstado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function enviar(mensaje: string, peticion: () => Promise<Response>) {
    setError(null);
    setEstado(mensaje);
    try {
      const r = await peticion();
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "No se pudo guardar. Intenta de nuevo.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar. Prueba con otra imagen.");
    } finally {
      setEstado(null);
    }
  }

  function subir(archivo: File) {
    if (!esImagen(archivo)) return setError("Ese archivo no es una imagen.");
    void enviar("Subiendo…", async () => {
      const datos = new FormData();
      datos.set("imagen", await dibujar(archivo, { recorte: { ancho: 960, alto: 640 }, tipo: "image/jpeg", calidad: 0.82 }), clave);
      return fetch(`/api/sitio/${clave}`, { method: "POST", body: datos });
    });
  }

  return (
    <div className="grid content-start gap-2 rounded-[16px] border-2 border-black/5 bg-crema p-3">
      {actual ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={actual} alt="" className="aspect-[3/2] w-full rounded-[12px] object-cover" />
      ) : (
        <p className="grid aspect-[3/2] place-items-center rounded-[12px] bg-black/5 text-sm font-bold text-suave">Sin foto</p>
      )}
      <p className="text-sm font-extrabold leading-tight">{titulo}</p>
      <label className="cursor-pointer justify-self-start rounded-full bg-teja px-4 py-2 text-xs font-extrabold text-white focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-teja">
        {estado ?? (actual ? "Cambiar foto" : "Subir foto")}
        <input
          type="file"
          accept="image/*"
          aria-label={`Foto de ${titulo}`}
          disabled={estado !== null}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) subir(f);
          }}
          className="sr-only"
        />
      </label>
      {propia && !estado && (
        <button
          type="button"
          onClick={() => void enviar("Quitando…", () => fetch(`/api/sitio/${clave}`, { method: "DELETE" }))}
          className="justify-self-start text-xs font-bold text-suave underline"
        >
          Quitar mi foto
        </button>
      )}
      {error && <p className="text-xs font-bold text-teja-oscura" role="alert">{error}</p>}
    </div>
  );
}
