"use server";
// Acciones del panel. Todas exigen sesión de administrador antes de tocar nada.
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { bloqueado, registrarIntento } from "@/lib/limite";
import { CONFIG_INICIAL, LIMITES, type Descuento, type Plan, type Servicio } from "@/config/cabana";
import { leerDiaMes } from "@/lib/temporada";
import { esDemo, restablecerDemo } from "@/lib/demo";
import { PALETAS } from "@/lib/paletas";
import { cerrarSesion, cerrarTodasLasSesiones, credencialesCorrectas, esAdmin, iniciarSesion, usuarioConfigurado } from "@/lib/admin";
import { guardarConfig, leerConfig } from "@/lib/config";
import { diasEntre, esFechaValida, hoyEnColombia } from "@/lib/fechas";
import { esSugerencia, type Sugerencia } from "@/lib/sugerencias";
import { borrarResena, cambiarEstadoResena, type EstadoResena } from "@/lib/resenas";
import { borrarFoto, cambiarEstadoFoto, type EstadoFoto } from "@/lib/fotos";
import { borrarFotoCabana, describirFotoCabana, moverFotoCabana } from "@/lib/fotosCabana";
import { alternarCodigo, borrarCodigo, cambiarVence, CodigoYaExiste, crearCodigo, normalizarCodigo } from "@/lib/codigos";
import { sincronizarDespues, sincronizarGoogle } from "@/lib/googleCalendar";
import {
  cancelarReserva,
  confirmarPago,
  crearBloqueo,
  crearReservaManual,
  editarReserva,
  FechasNoDisponibles,
  obtenerReserva,
  quitarBloqueo,
  ReservaNoEditable,
} from "@/lib/store";
import { cotizar } from "@/lib/precios";
import { DESCUENTO_MANUAL_MAX, esHora, minimoTotal, nombreDescuentoManual, precioManual } from "@/lib/reservaManual";

const CONFIG = "/admin/configuracion";

async function exigirAdmin() {
  if (!(await esAdmin())) redirect("/admin/entrar");
}

function texto(form: FormData, clave: string, max = 300): string {
  return String(form.get(clave) ?? "").trim().slice(0, max);
}

class Invalido extends Error {}

function numero(form: FormData, clave: string, etiqueta: string, min: number, max: number): number {
  const crudo = texto(form, clave, 20).replace(/[.\s$]/g, "").replace(",", ".");
  const n = Number(crudo);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Invalido(`${etiqueta}: debe ser un número entre ${min.toLocaleString("es-CO")} y ${max.toLocaleString("es-CO")}`);
  }
  return Math.round(n);
}

function lineas(form: FormData, clave: string): string[] {
  return texto(form, clave, 5000)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 40);
}

/** Guarda cambios de configuración y vuelve a la sección con un aviso. */
async function guardar(seccion: string, construir: () => Promise<Parameters<typeof guardarConfig>[0]>) {
  await exigirAdmin();
  try {
    await guardarConfig(await construir());
  } catch (e) {
    if (e instanceof Invalido) redirect(`${CONFIG}?error=${encodeURIComponent(e.message)}#${seccion}`);
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(`${CONFIG}?ok=${seccion}#${seccion}`);
}

// ---------- Sesión ----------

export async function entrar(form: FormData) {
  // Sin límite, alguien podría probar miles de claves seguidas.
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "desconocida";
  if (bloqueado(`entrar:${ip}`, 5, 15 * 60_000)) redirect("/admin/entrar?error=bloqueado");
  if (!usuarioConfigurado()) redirect("/admin/entrar?error=sin-usuario");
  const usuario = String(form.get("usuario") ?? "").slice(0, 100);
  const clave = String(form.get("clave") ?? "").slice(0, 200);
  if (!credencialesCorrectas(usuario, clave)) {
    registrarIntento(`entrar:${ip}`, 15 * 60_000);
    redirect("/admin/entrar?error=1");
  }
  await iniciarSesion();
  redirect("/admin");
}

export async function salir() {
  // En la demostración la clave es pública y la usan varios a la vez: «Salir» solo cierra este navegador.
  if (esDemo()) await cerrarSesion();
  else await cerrarTodasLasSesiones();
  redirect("/admin/entrar");
}

/** Demostración: vuelve todo a los datos de ejemplo ya mismo (lo mismo que pasa cada noche). */
export async function restablecerDemostracion() {
  await exigirAdmin();
  const h = await headers();
  await restablecerDemo(`${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`);
  revalidatePath("/", "layout");
  redirect(`${CONFIG}?ok=demo`);
}

export async function salirPorInactividad() {
  await cerrarSesion();
  redirect("/admin/entrar?error=inactividad");
}

// ---------- Reservas ----------

export async function marcarPagada(form: FormData) {
  await exigirAdmin();
  const codigo = texto(form, "codigo", 20);
  const r = await obtenerReserva(codigo);
  if (!r) return;
  await confirmarPago(codigo, r.anticipo, {
    proveedor: "manual",
    id: texto(form, "referencia", 60) || "sin referencia",
    fecha: new Date().toISOString(),
  });
  sincronizarDespues();
  revalidatePath("/admin");
}

export async function cancelar(form: FormData) {
  await exigirAdmin();
  await cancelarReserva(texto(form, "codigo", 20));
  sincronizarDespues();
  revalidatePath("/admin");
}

export async function bloquear(form: FormData) {
  await exigirAdmin();
  const desde = texto(form, "desde", 10);
  const hasta = texto(form, "hasta", 10) || desde;
  if (!esFechaValida(desde) || !esFechaValida(hasta) || hasta < desde) return;
  await crearBloqueo(desde, hasta, texto(form, "motivo", 80) || "Bloqueado");
  sincronizarDespues();
  revalidatePath("/admin");
}

/**
 * Lee y valida los datos del formulario de reserva (crear o editar). El precio es el que escribió el
 * dueño o, si lo dejó vacío, el de la web por esas noches SIN sus promociones: el descuento de una
 * reserva hecha o cambiada a mano lo decide el dueño con «Descuento %», y así no se suman dos.
 * `entradaAnterior`: al editar, una llegada que ya pasó (huésped en casa) se puede dejar igual.
 */
async function leerReservaDelFormulario(form: FormData, entradaAnterior?: string) {
  const entrada = texto(form, "entrada", 10);
  const salida = texto(form, "salida", 10);
  if (!esFechaValida(entrada) || !esFechaValida(salida)) throw new Invalido("Elige la llegada y la salida");
  if (salida <= entrada) throw new Invalido("La salida tiene que ser después de la llegada");
  if (entrada < hoyEnColombia() && entrada !== entradaAnterior) throw new Invalido("La llegada no puede ser en el pasado");
  if (salida <= hoyEnColombia()) throw new Invalido("La salida tiene que ser después de hoy");
  if (diasEntre(entrada, salida) > 60) throw new Invalido("Máximo 60 noches");
  const nombre = texto(form, "nombre", 100);
  if (nombre.length < 3) throw new Invalido("Escribe el nombre del huésped");
  const telefono = texto(form, "telefono", 20).replace(/[^0-9+]/g, "");
  if (telefono.replace(/\D/g, "").length < 7) throw new Invalido("Escribe el celular del huésped");
  const cfg = await leerConfig();
  const huespedes = numero(form, "huespedes", "Personas", 1, Math.max(cfg.capacidad, 1));
  const base = texto(form, "total", 20)
    ? numero(form, "total", "Precio", 1_000, 50_000_000)
    : cotizar(entrada, salida, cfg, huespedes).subtotal;
  const porcentaje = texto(form, "descuento", 5) ? numero(form, "descuento", "Descuento %", 0, DESCUENTO_MANUAL_MAX) : 0;
  const monto = texto(form, "descuentoPesos", 20) ? numero(form, "descuentoPesos", "Descuento en pesos", 1_000, 50_000_000) : null;
  if (monto && porcentaje) throw new Invalido("Pon el descuento en % o en pesos, no en los dos");
  if (monto && base - monto < minimoTotal(base)) throw new Invalido(`El descuento en pesos no puede dejar el total por debajo de ${minimoTotal(base).toLocaleString("es-CO")}`);
  const anticipoEscrito = texto(form, "anticipo", 20) ? numero(form, "anticipo", "Anticipo", 1_000, 50_000_000) : null;
  const precio = precioManual(base, porcentaje, cfg.porcentajeAnticipo, anticipoEscrito, monto);
  if (anticipoEscrito && anticipoEscrito > precio.total) throw new Invalido("El anticipo no puede ser mayor que el total");
  return {
    datos: {
      entrada, salida, huespedes, nombre, telefono,
      total: precio.total,
      anticipo: precio.anticipo,
      documento: texto(form, "documento", 20).replace(/[^0-9A-Za-z]/g, ""),
      email: texto(form, "email", 120).toLowerCase(),
    },
    precio,
    nombreDescuento: texto(form, "descuentoNombre", 60),
    nota: texto(form, "nota", 200),
    horaLlegada: leerHora(form, "horaLlegada", "Hora de llegada"),
    horaSalida: leerHora(form, "horaSalida", "Hora de salida"),
    bebes: texto(form, "bebes", 2) ? numero(form, "bebes", "Bebés menores de 2 años", 0, LIMITES.bebesMaximo) : 0,
  };
}

/** Hora opcional del formulario ("HH:MM"); vacía = el horario general de la web. */
function leerHora(form: FormData, clave: string, etiqueta: string): string | null {
  const v = texto(form, clave, 5);
  if (!v) return null;
  if (!esHora(v)) throw new Invalido(`${etiqueta}: escríbela como 10:00`);
  return v;
}

const ERROR_FECHAS = "Esas fechas ya están ocupadas por otra reserva o un bloqueo.";

/**
 * Reserva manual: una excepción que la web no permite (llegar un lunes, un precio acordado). El dueño
 * pone las fechas y, si quiere, el precio; si lo deja vacío, se cobra lo que cobraría la web.
 */
export async function nuevaReservaManual(form: FormData) {
  await exigirAdmin();
  const volver = (q: string) => redirect(`/admin?${q}#manual`);
  let codigo = "";
  try {
    const { datos, precio, nombreDescuento, nota, horaLlegada, horaSalida, bebes } = await leerReservaDelFormulario(form);
    const r = await crearReservaManual(
      { ...datos, descuento: precio.descuento, descuentoNombre: nombreDescuentoManual(precio.porcentaje, nombreDescuento) },
      {
        pagada: form.get("pagada") === "si",
        referencia: texto(form, "referencia", 60),
        horasApartado: numero(form, "horas", "Horas para pagar", 1, 720),
        nota,
        horaLlegada,
        horaSalida,
        bebes,
      },
    );
    codigo = r.codigo;
  } catch (e) {
    if (e instanceof Invalido) volver(`error=${encodeURIComponent(e.message)}`);
    if (e instanceof FechasNoDisponibles) volver(`error=${encodeURIComponent(ERROR_FECHAS)}`);
    throw e;
  }
  sincronizarDespues();
  revalidatePath("/admin");
  revalidatePath("/", "layout");
  volver(`creada=${codigo}`);
}

/**
 * Cambia una reserva activa: fechas, personas, datos del huésped, precio, descuento, anticipo y nota.
 * No cambia el estado ni el pago (para eso están «Pagada» y «Cancelar»).
 */
export async function editarReservaPanel(form: FormData) {
  await exigirAdmin();
  const codigo = texto(form, "codigo", 20);
  if (!/^CP-[A-Z0-9]{6}$/.test(codigo)) redirect("/admin");
  const volverAlFormulario = (mensaje: string) => redirect(`/admin/editar/${codigo}?error=${encodeURIComponent(mensaje)}`);
  try {
    const antes = await obtenerReserva(codigo);
    if (!antes || (antes.estado !== "pendiente" && antes.estado !== "confirmada")) throw new ReservaNoEditable();
    const { datos, precio, nombreDescuento, nota, horaLlegada, horaSalida, bebes } = await leerReservaDelFormulario(form, antes.entrada);
    // Si el dueño no escribió nombre y el descuento quedó igual, conserva el de antes (p. ej. la promoción
    // con la que se reservó en la web).
    const descuentoNombre =
      !nombreDescuento && precio.descuento === antes.descuento && antes.descuentoNombre
        ? antes.descuentoNombre
        : nombreDescuentoManual(precio.porcentaje, nombreDescuento);
    await editarReserva(
      codigo,
      { ...datos, descuento: precio.descuento, descuentoNombre },
      { horasApartado: texto(form, "horas", 5) ? numero(form, "horas", "Horas para pagar", 1, 720) : null, nota, horaLlegada, horaSalida, bebes },
    );
  } catch (e) {
    if (e instanceof Invalido) volverAlFormulario(e.message);
    if (e instanceof FechasNoDisponibles) volverAlFormulario(ERROR_FECHAS);
    if (e instanceof ReservaNoEditable) volverAlFormulario("Solo se pueden editar reservas pendientes o confirmadas.");
    throw e;
  }
  sincronizarDespues();
  revalidatePath("/admin");
  revalidatePath("/", "layout");
  revalidatePath(`/reserva/${codigo}`);
  redirect(`/admin?editada=${codigo}#reservas`);
}

export async function desbloquear(form: FormData) {
  await exigirAdmin();
  await quitarBloqueo(texto(form, "id", 20));
  sincronizarDespues();
  revalidatePath("/admin");
}

// ---------- Configuración ----------

/** Marca: colores, textos para Google y números de servicios externos (Clarity, Search Console). */
export async function guardarMarca(form: FormData) {
  await guardar("marca", async () => {
    const paleta = texto(form, "paleta", 20);
    if (!PALETAS.some((p) => p.id === paleta)) throw new Invalido("Elige una de las paletas de colores");
    const clarityId = texto(form, "clarityId", 20);
    if (clarityId && !/^[a-z0-9]{6,20}$/i.test(clarityId)) throw new Invalido("El número de Clarity son solo letras y números (lo ves en Clarity → Configuración)");
    // Search Console da una etiqueta entera; se guarda solo el código de content="…".
    const verificacion = texto(form, "googleVerificacion", 300);
    const googleVerificacion = (verificacion.match(/content=["']([^"']+)["']/)?.[1] ?? verificacion).trim();
    if (googleVerificacion && !/^[A-Za-z0-9_-]{10,100}$/.test(googleVerificacion)) throw new Invalido("Verificación de Google: pega la etiqueta que da Search Console o solo su código");
    const descripcionGoogle = texto(form, "descripcionGoogle", 200);
    if (descripcionGoogle.length < 30) throw new Invalido("Descripción para Google: escribe al menos una frase (30 letras)");
    const descripcionBanner = texto(form, "descripcionBanner", 150);
    const tituloGoogle = texto(form, "tituloGoogle", 80);
    if (tituloGoogle && tituloGoogle.length < 10) throw new Invalido("Título para Google: escribe al menos 10 letras, o déjalo vacío");
    return {
      paleta,
      clarityId,
      googleVerificacion,
      descripcionGoogle,
      tituloGoogle,
      ...(descripcionBanner ? { descripcionBanner } : {}),
    };
  });
}

/** Palabras o frases extra del filtro de lenguaje (una por línea, hasta 200). */
export async function guardarPalabras(form: FormData) {
  await guardar("palabras", async () => {
    const lista = texto(form, "palabras", 8000)
      .split(/\r?\n|,/)
      .map((l) => l.trim().toLowerCase().slice(0, 60))
      .filter((l) => l.length >= 2);
    return { palabrasProhibidas: [...new Set(lista)].slice(0, 200) };
  });
}

/** Elige la temporada de la web (ninguna, Navidad, Halloween) y guarda el mensaje de cada franja. */
export async function guardarTemporada(form: FormData) {
  await guardar("temporada", async () => {
    const elegida = texto(form, "temporada", 12);
    const temporada = elegida === "navidad" || elegida === "halloween" || elegida === "auto" ? elegida : "ninguna";
    const navidad = texto(form, "mensajeNavidad", 120);
    const halloween = texto(form, "mensajeHalloween", 120);
    // Fechas del modo automático, escritas como día/mes («1/12»). Vacías: se dejan las que había.
    const periodo = (clave: string, nombre: string) => {
      const d = texto(form, `${clave}Desde`, 10);
      const h = texto(form, `${clave}Hasta`, 10);
      if (!d && !h) return null;
      const desde = leerDiaMes(d);
      const hasta = leerDiaMes(h);
      if (!desde || !hasta) throw new Invalido(`${nombre}: escribe las fechas como día/mes, por ejemplo 1/12`);
      return { desde, hasta };
    };
    const fechasNavidad = periodo("navidad", "Fechas de Navidad");
    const fechasHalloween = periodo("halloween", "Fechas de Halloween");
    return {
      temporada,
      modoNavidad: temporada === "navidad",
      ...(fechasNavidad ? { fechasNavidad } : {}),
      ...(fechasHalloween ? { fechasHalloween } : {}),
      ...(navidad ? { mensajeNavidad: navidad } : {}),
      ...(halloween ? { mensajeHalloween: halloween } : {}),
    };
  });
}

export async function guardarAviso(form: FormData) {
  await guardar("aviso", async () => {
    const activo = form.get("activo") === "si";
    const regreso = texto(form, "regreso", 10);
    if (regreso && !esFechaValida(regreso)) throw new Invalido("Aviso: la fecha de regreso no es válida");
    // Con una fecha que ya llegó, el aviso quedaría prendido en el panel y sin verse en la web.
    if (activo && regreso && regreso <= hoyEnColombia()) {
      throw new Invalido("Aviso: la fecha de regreso debe ser después de hoy");
    }
    const mensaje = texto(form, "mensaje", 120) || CONFIG_INICIAL.avisoObra.mensaje;
    return { avisoObra: { activo, regreso, mensaje } };
  });
}

export async function guardarTextos(form: FormData) {
  await guardar("textos", async () => {
    const nombre = texto(form, "nombre", 80);
    if (!nombre) throw new Invalido("El nombre de la cabaña no puede quedar vacío");
    const mapsUrl = texto(form, "mapsUrl", 500);
    if (mapsUrl && !/^https:\/\//.test(mapsUrl)) throw new Invalido("El enlace de Maps debe empezar por https://");
    // Cada red solo acepta un enlace de su propio sitio.
    const red = (campo: string, nombre: string, dominio: RegExp) => {
      const url = texto(form, campo, 300);
      if (!url) return "";
      let u: URL;
      try {
        u = new URL(url);
      } catch {
        throw new Invalido(`${nombre}: pega el enlace completo, que empiece por https://`);
      }
      if (u.protocol !== "https:" || !dominio.test(u.hostname)) throw new Invalido(`${nombre}: el enlace debe ser de ${nombre}`);
      return u.toString();
    };
    const redes = {
      facebook: red("facebook", "Facebook", /(^|\.)(facebook\.com|fb\.com)$/),
      instagram: red("instagram", "Instagram", /(^|\.)instagram\.com$/),
      tiktok: red("tiktok", "TikTok", /(^|\.)tiktok\.com$/),
    };
    // g.page/r/…/review es el enlace que da el Perfil de Negocio; también se aceptan los de Google y Maps.
    const opinionesGoogle = red("opinionesGoogle", "Google", /(^|\.)(google\.com(\.co)?|g\.page|goo\.gl)$/);
    return {
      nombre,
      negocio: texto(form, "negocio", 80),
      vereda: texto(form, "vereda", 80),
      municipio: texto(form, "municipio", 80),
      departamento: texto(form, "departamento", 80),
      heroTitulo: texto(form, "heroTitulo", 60),
      heroDestacado: texto(form, "heroDestacado", 60),
      heroSubtitulo: texto(form, "heroSubtitulo", 200),
      comoLlegar: texto(form, "comoLlegar", 300),
      mapsUrl: mapsUrl || (await leerConfig()).mapsUrl,
      responsable: texto(form, "responsable", 150),
      correoContacto: texto(form, "correoContacto", 120),
      rnt: texto(form, "rnt", 30) || null,
      redes,
      opinionesGoogle,
    };
  });
}

export async function guardarPrecios(form: FormData) {
  await guardar("precios", async () => {
    let whatsapp = texto(form, "whatsapp", 20).replace(/\D/g, "");
    if (whatsapp.length === 10) whatsapp = `57${whatsapp}`;
    if (!/^57\d{10}$/.test(whatsapp)) throw new Invalido("WhatsApp: escribe el celular de 10 dígitos");
    return {
      precios: {
        semana: numero(form, "semana", "Entre semana", 10_000, 10_000_000),
        viernes: numero(form, "viernes", "Viernes", 10_000, 10_000_000),
        finDeSemana: numero(form, "finDeSemana", "Sábado y domingo", 10_000, 10_000_000),
        puente: numero(form, "puente", "Puente (las 2 noches)", 10_000, 10_000_000),
      },
      preciosGrupo: {
        semana: numero(form, "grupoSemana", "Grupo, entre semana", 10_000, 10_000_000),
        viernes: numero(form, "grupoViernes", "Grupo, viernes", 10_000, 10_000_000),
        finDeSemana: numero(form, "grupoFinDeSemana", "Grupo, sábado y domingo", 10_000, 10_000_000),
        puente: numero(form, "grupoPuente", "Grupo, puente (las 2 noches)", 10_000, 10_000_000),
      },
      personasPrecioBase: numero(form, "personasPrecioBase", "Personas con precio de pareja", 1, 30),
      extraPorPersona: numero(form, "extraPorPersona", "Cada persona adicional", 0, 1_000_000),
      nochesCerradas: form
        .getAll("nochesCerradas")
        .map(Number)
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
      porcentajeAnticipo: numero(form, "porcentajeAnticipo", "Porcentaje para separar", 1, 100),
      minNoches: numero(form, "minNoches", "Noches mínimas", 1, 30),
      horasApartado: numero(form, "horasApartado", "Horas de apartado", 1, 72),
      capacidad: numero(form, "capacidad", "Capacidad", 1, 30),
      checkIn: texto(form, "checkIn", 30),
      checkOut: texto(form, "checkOut", 30),
      whatsapp,
      llaveBreB: texto(form, "llaveBreB", 60) || null,
      nequi: texto(form, "nequi", 30) || null,
      titular: texto(form, "titular", 80) || null,
      requisitos: texto(form, "requisitos", 200),
    };
  });
}

export async function guardarListas(form: FormData) {
  await guardar("listas", async () => {
    const servicios: Servicio[] = lineas(form, "servicios").map((l) => {
      const [icono = "✔️", titulo = "", detalle = ""] = l.split("|").map((p) => p.trim());
      return { icono: icono.slice(0, 8), titulo: titulo.slice(0, 40), detalle: detalle.slice(0, 60) };
    });
    if (servicios.some((s) => !s.titulo)) {
      throw new Invalido("Servicios: cada línea es «ícono | título | detalle», y el título no puede faltar");
    }
    return {
      servicios,
      noIncluye: lineas(form, "noIncluye"),
      reglas: lineas(form, "reglas"),
      // Qué hacer cerca: «ícono | título | texto» por línea; hasta 12 planes.
      queHacer: texto(form, "queHacer", 8000)
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 12)
        .map((l) => {
          const [icono = "📍", titulo = "", ...resto] = l.split("|").map((p) => p.trim());
          return { icono: icono.slice(0, 8), titulo: titulo.slice(0, 60), texto: resto.join(" | ").slice(0, 400) };
        })
        .filter((p) => p.titulo && p.texto),
      cancelacion: lineas(form, "cancelacion"),
    };
  });
}

const nuevoId = () => randomBytes(4).toString("hex");

/**
 * Guarda todos los planes de una vez. El formulario manda `plan-N-campo` por cada tarjeta,
 * más una tarjeta vacía al final: si se le escribe un nombre, se agrega como plan nuevo.
 */
export async function guardarPlanes(form: FormData) {
  await guardar("planes", async () => {
    const total = Math.min(12, Number(form.get("totalPlanes")) || 0);
    const destacado = texto(form, "destacado", 4);
    const planes: Plan[] = [];
    for (let i = 0; i < total; i++) {
      const k = (c: string) => `plan-${i}-${c}`;
      const nombre = texto(form, k("nombre"), 40);
      if (!nombre || form.get(k("quitar")) === "on") continue;
      planes.push({
        id: texto(form, k("id"), 20) || nuevoId(),
        icono: texto(form, k("icono"), 8) || "🏡",
        nombre,
        precio: numero(form, k("precio"), `Precio de «${nombre}»`, 10_000, 50_000_000),
        unidad: texto(form, k("unidad"), 20) || "/ noche",
        incluye: lineas(form, k("incluye")).slice(0, 6).map((l) => l.slice(0, 70)),
        destacado: destacado === String(i),
        sugerir: esSugerencia(form.get(k("sugerir"))) ? (form.get(k("sugerir")) as Sugerencia) : "ninguno",
      });
    }
    if (planes.length === 0) throw new Invalido("Planes: deja al menos uno");
    return { planes };
  });
}

/** Dirección secreta iCal de Google: lo que el cliente de WhatsApp reserve allí ocupa la web. */
export async function guardarCalendario(form: FormData) {
  await guardar("calendario", async () => {
    const url = texto(form, "googleIcalUrl", 600);
    if (url) {
      let u: URL;
      try {
        u = new URL(url);
      } catch {
        throw new Invalido("Google Calendar: la dirección no es un enlace válido");
      }
      // Solo Google: el servidor descarga esta dirección, y no debe poder apuntarse a otra cosa.
      if (u.protocol !== "https:" || u.hostname !== "calendar.google.com" || !u.pathname.endsWith(".ics")) {
        throw new Invalido("Google Calendar: pega la «Dirección secreta en formato iCal» (empieza por https://calendar.google.com y termina en .ics)");
      }
    }
    return { googleIcalUrl: url };
  });
}

/** Pasa ya las reservas y bloqueos a Google Calendar y cuenta lo que hizo. */
export async function sincronizarAhora() {
  await exigirAdmin();
  const r = await sincronizarGoogle();
  if (!r.ok) redirect(`${CONFIG}?error=${encodeURIComponent(`Google Calendar: ${r.error}`)}#calendario`);
  redirect(`${CONFIG}?ok=calendario&sync=${r.creados}-${r.actualizados}-${r.borrados}#calendario`);
}

/** Crea (o cambia) la clave del enlace de exportación. El enlace anterior deja de funcionar. */
export async function nuevoEnlaceCalendario() {
  await guardar("calendario", async () => ({ calendarioToken: randomBytes(18).toString("base64url") }));
}

export async function agregarFechaEspecial(form: FormData) {
  await guardar("fechas", async () => {
    const desde = texto(form, "desde", 10);
    const hasta = texto(form, "hasta", 10) || desde;
    if (!esFechaValida(desde) || !esFechaValida(hasta) || hasta < desde) {
      throw new Invalido("Fecha especial: revisa las fechas (la final no puede ser antes de la inicial)");
    }
    const nombre = texto(form, "nombre", 60);
    if (!nombre) throw new Invalido("Fecha especial: ponle un nombre, por ejemplo «Carnaval de Negros y Blancos»");
    const cfg = await leerConfig();
    const precio = numero(form, "precio", "Precio por noche", 10_000, 10_000_000);
    const precioGrupo = texto(form, "precioGrupo", 20)
      ? numero(form, "precioGrupo", "Precio por noche para grupo", 10_000, 10_000_000)
      : undefined;
    return {
      fechasEspeciales: [...cfg.fechasEspeciales, { id: nuevoId(), nombre, desde, hasta, precio, ...(precioGrupo ? { precioGrupo } : {}) }].sort((a, b) =>
        a.desde.localeCompare(b.desde),
      ),
    };
  });
}

export async function quitarFechaEspecial(form: FormData) {
  await guardar("fechas", async () => {
    const id = texto(form, "id", 20);
    const cfg = await leerConfig();
    return { fechasEspeciales: cfg.fechasEspeciales.filter((f) => f.id !== id) };
  });
}

export async function agregarDescuento(form: FormData) {
  await guardar("descuentos", async () => {
    const nombre = texto(form, "nombre", 60);
    if (!nombre) throw new Invalido("Descuento: ponle un nombre, por ejemplo «Semana completa»");
    // Porcentaje O rebaja fija en pesos por reserva (exactamente uno de los dos).
    const hayPorcentaje = Boolean(texto(form, "porcentaje", 5));
    const hayMonto = Boolean(texto(form, "monto", 20));
    if (hayPorcentaje === hayMonto) throw new Invalido("Descuento: escribe el % o la rebaja fija en pesos (uno de los dos)");
    const porcentaje = hayPorcentaje ? numero(form, "porcentaje", "Porcentaje de descuento", 1, 90) : 0;
    const monto = hayMonto ? numero(form, "monto", "Rebaja fija", 1_000, 5_000_000) : 0;
    const tipo = texto(form, "tipo", 12);
    let d: Descuento;
    if (tipo === "noches") {
      d = { id: nuevoId(), nombre, porcentaje, activo: true, tipo, minNoches: numero(form, "minNoches", "Desde cuántas noches", 2, 60) };
    } else if (tipo === "entreSemana") {
      // Vacío = desde 1 noche: una sola noche de martes, miércoles o jueves ya tiene descuento.
      const min = texto(form, "minNoches", 5) ? numero(form, "minNoches", "Desde cuántas noches", 1, 60) : 1;
      d = { id: nuevoId(), nombre, porcentaje, activo: true, tipo, minNoches: min };
    } else if (tipo === "meses") {
      const meses = [...new Set(form.getAll("meses").map(Number))].filter((m) => Number.isInteger(m) && m >= 1 && m <= 12).sort((a, b) => a - b);
      const min = texto(form, "minNoches", 5) ? numero(form, "minNoches", "Desde cuántas noches", 1, 60) : 1;
      // Los 12 marcados es lo mismo que ninguno: todo el año.
      d = { id: nuevoId(), nombre, porcentaje, activo: true, tipo, meses: meses.length === 12 ? [] : meses, minNoches: min };
    } else if (tipo === "compra") {
      // Black Friday y similares: cuándo se puede reservar, para qué llegadas y qué fechas quedan fuera.
      const compraDesde = texto(form, "compraDesde", 10);
      const compraHasta = texto(form, "compraHasta", 10) || compraDesde;
      const desde = texto(form, "desde", 10);
      const hasta = texto(form, "hasta", 10);
      const sinDesde = texto(form, "sinDesde", 10) || null;
      const sinHasta = texto(form, "sinHasta", 10) || sinDesde;
      if (!esFechaValida(compraDesde) || !esFechaValida(compraHasta) || compraHasta < compraDesde) {
        throw new Invalido("Promoción: revisa los días en que se puede reservar");
      }
      if (!esFechaValida(desde) || !esFechaValida(hasta) || hasta < desde) {
        throw new Invalido("Promoción: revisa las fechas de llegada (desde y hasta)");
      }
      if (sinDesde && (!esFechaValida(sinDesde) || !sinHasta || !esFechaValida(sinHasta) || sinHasta < sinDesde)) {
        throw new Invalido("Promoción: revisa las fechas que quedan por fuera");
      }
      // Regalo opcional para las primeras N reservas pagadas (p. ej. 3 → una noche entre semana).
      const regalos = texto(form, "regalos", 3) ? numero(form, "regalos", "Reservas con regalo", 0, 50) : 0;
      const regaloTexto = texto(form, "regaloTexto", 80);
      if (regalos > 0 && !regaloTexto) throw new Invalido("Promoción: escribe cuál es el regalo, por ejemplo «una noche entre semana gratis»");
      d = {
        id: nuevoId(), nombre, porcentaje, activo: true, tipo, compraDesde, compraHasta, desde, hasta, sinDesde, sinHasta,
        ...(regalos > 0 ? { regalos, regaloTexto } : {}),
      };
    } else {
      const desde = texto(form, "desde", 10);
      const hasta = texto(form, "hasta", 10) || desde;
      if (!esFechaValida(desde) || !esFechaValida(hasta) || hasta < desde) {
        throw new Invalido("Descuento por fechas: revisa las fechas");
      }
      d = { id: nuevoId(), nombre, porcentaje, activo: true, tipo: "fechas", desde, hasta };
    }
    if (monto) d.monto = monto;
    const cfg = await leerConfig();
    return { descuentos: [...cfg.descuentos, d] };
  });
}

export async function alternarDescuento(form: FormData) {
  await guardar("descuentos", async () => {
    const id = texto(form, "id", 20);
    const cfg = await leerConfig();
    return { descuentos: cfg.descuentos.map((d) => (d.id === id ? { ...d, activo: !d.activo } : d)) };
  });
}

export async function quitarDescuento(form: FormData) {
  await guardar("descuentos", async () => {
    const id = texto(form, "id", 20);
    const cfg = await leerConfig();
    return { descuentos: cfg.descuentos.filter((d) => d.id !== id) };
  });
}

// ---------- Reseñas ----------

/** Aprueba (se publica), oculta o devuelve a pendiente una reseña. */
export async function moderarResena(form: FormData) {
  await exigirAdmin();
  const estado = texto(form, "estado", 12);
  if (estado !== "aprobada" && estado !== "oculta" && estado !== "pendiente") return;
  await cambiarEstadoResena(texto(form, "id", 20), estado as EstadoResena);
  revalidatePath("/admin/resenas");
  revalidatePath("/");
}

export async function eliminarResena(form: FormData) {
  await exigirAdmin();
  await borrarResena(texto(form, "id", 20));
  revalidatePath("/admin/resenas");
  revalidatePath("/");
}

// ---------- Fotos de huéspedes ----------

/** Aprueba (se publica en la galería), oculta o devuelve a pendiente una foto. */
export async function moderarFoto(form: FormData) {
  await exigirAdmin();
  const estado = texto(form, "estado", 12);
  if (estado !== "aprobada" && estado !== "oculta" && estado !== "pendiente") return;
  await cambiarEstadoFoto(texto(form, "id", 20), estado as EstadoFoto);
  revalidatePath("/admin/fotos");
  revalidatePath("/");
}

export async function eliminarFoto(form: FormData) {
  await exigirAdmin();
  await borrarFoto(texto(form, "id", 20));
  revalidatePath("/admin/fotos");
  revalidatePath("/");
}

// ---------- Fotos de la cabaña ----------

export async function moverFotoDeCabana(form: FormData) {
  await exigirAdmin();
  const hacia = texto(form, "hacia", 8);
  if (hacia !== "antes" && hacia !== "despues") return;
  await moverFotoCabana(texto(form, "id", 20), hacia);
  revalidatePath("/admin/fotos");
  revalidatePath("/");
}

export async function describirFotoDeCabana(form: FormData) {
  await exigirAdmin();
  await describirFotoCabana(texto(form, "id", 20), texto(form, "descripcion", 80).replace(/\s+/g, " ") || null);
  revalidatePath("/admin/fotos");
  revalidatePath("/");
}

export async function eliminarFotoDeCabana(form: FormData) {
  await exigirAdmin();
  await borrarFotoCabana(texto(form, "id", 20));
  revalidatePath("/admin/fotos");
  revalidatePath("/");
}

// ---------- Códigos de colaboradores ----------

async function cambiarCodigos(accion: () => Promise<void>) {
  await exigirAdmin();
  try {
    await accion();
  } catch (e) {
    if (e instanceof Invalido || e instanceof CodigoYaExiste) {
      redirect(`${CONFIG}?error=${encodeURIComponent(e.message)}#codigos`);
    }
    throw e;
  }
  revalidatePath(CONFIG);
  redirect(`${CONFIG}?ok=codigos#codigos`);
}

export async function agregarCodigo(form: FormData) {
  await cambiarCodigos(async () => {
    const codigo = normalizarCodigo(texto(form, "codigo", 40));
    if (!codigo) throw new Invalido("El código debe tener de 3 a 20 letras, números o guiones (sin tildes ni espacios)");
    const colaborador = texto(form, "colaborador", 60);
    if (colaborador.length < 2) throw new Invalido("Escribe el nombre del colaborador");
    const porcentaje = numero(form, "porcentaje", "Porcentaje", 1, 50);
    const vence = texto(form, "vence", 10) || null;
    if (vence && (!esFechaValida(vence) || vence < hoyEnColombia())) throw new Invalido("La fecha de vencimiento debe ser hoy o después");
    const maxUsos = texto(form, "maxUsos", 10) ? numero(form, "maxUsos", "Máximo de usos", 1, 1000) : null;
    await crearCodigo({ codigo, colaborador, porcentaje, vence, maxUsos });
  });
}

export async function pausarCodigo(form: FormData) {
  await cambiarCodigos(() => alternarCodigo(normalizarCodigo(texto(form, "codigo", 20))));
}

/** Extiende o cambia el vencimiento de un código sin borrarlo (conserva su historial de ventas). */
export async function cambiarVencimientoCodigo(form: FormData) {
  await cambiarCodigos(async () => {
    const codigo = normalizarCodigo(texto(form, "codigo", 20));
    const vence = form.get("sinVencimiento") === "si" ? null : texto(form, "vence", 10) || null;
    if (form.get("sinVencimiento") !== "si" && !vence) throw new Invalido("Elige la nueva fecha de vencimiento");
    if (vence && (!esFechaValida(vence) || vence < hoyEnColombia())) throw new Invalido("La fecha de vencimiento debe ser hoy o después");
    await cambiarVence(codigo, vence);
  });
}

export async function eliminarCodigo(form: FormData) {
  await cambiarCodigos(() => borrarCodigo(normalizarCodigo(texto(form, "codigo", 20))));
}
