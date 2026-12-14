import { db } from "./db";
import { enMercadillo } from "./mercadillo";
import type { Usuario } from "./sesion";

export type Pegatina = "libre" | "uno" | "sorteo" | "tuyo" | "repartido";

const incluir = {
  salaOrigen: { select: { nombre: true, planta: true } },
  fotos: { orderBy: [{ principal: "desc" as const }, { creadaEn: "asc" as const }], select: { id: true } },
  peticiones: { where: { estado: { in: ["abierta", "asignada", "recogida"] as ("abierta" | "asignada" | "recogida")[] } }, select: { id: true, estado: true, cantidad: true, usuarioId: true } },
};

type Fila = Awaited<ReturnType<typeof db.articulo.findMany<{ include: typeof incluir }>>>[number];

/** Datos públicos de un artículo del mercadillo, sin nombres de quien lo pide. */
function preparar(a: Fila, u: Usuario | null) {
  const repartidas = a.peticiones.filter((p) => p.estado !== "abierta").reduce((s, p) => s + p.cantidad, 0);
  const libres = a.cantidad - repartidas;
  const abiertas = a.peticiones.filter((p) => p.estado === "abierta");
  const demanda = abiertas.reduce((s, p) => s + p.cantidad, 0);
  const mia = u ? a.peticiones.find((p) => p.usuarioId === u.id) ?? null : null;
  const pegatina: Pegatina =
    mia && mia.estado !== "abierta" ? "tuyo"
    : libres <= 0 ? "repartido"
    : abiertas.length >= 2 && demanda > libres ? "sorteo"
    : abiertas.length ? "uno"
    : "libre";
  return {
    id: a.id,
    codigo: a.codigo,
    nombre: a.nombre,
    descripcion: a.descripcion,
    categoria: a.categoria,
    cantidad: a.cantidad,
    medidas: a.medidas,
    estado: a.estado,
    sala: a.salaOrigen.nombre,
    planta: a.salaOrigen.planta,
    fotos: a.fotos.map((f) => f.id),
    libres,
    interesados: abiertas.length,
    pegatina,
    mia: mia ? { id: mia.id, estado: mia.estado, cantidad: mia.cantidad } : null,
  };
}
export type ArticuloPublico = ReturnType<typeof preparar>;

export async function catalogo(u: Usuario | null) {
  const as = await db.articulo.findMany({ where: enMercadillo, orderBy: [{ categoria: "asc" }, { nombre: "asc" }], include: incluir });
  return as.map((a) => preparar(a, u));
}

export async function articuloPublico(codigo: string, u: Usuario | null) {
  const a = await db.articulo.findFirst({ where: { codigo, ...enMercadillo }, include: incluir });
  return a ? preparar(a, u) : null;
}
