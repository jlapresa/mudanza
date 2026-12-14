import { randomInt } from "crypto";
import { db } from "./db";
import { registrar } from "./historial";
import { ErrorApi, type Usuario } from "./sesion";
import { avisar, avisarATodos } from "./avisos";
import { plazoMercadillo } from "./ajustes";
import { fecha } from "./textos";
import { leerAjuste, guardarAjuste } from "./ajustes";

export const enMercadillo = { decision: "no_llevar" as const, salida: "ofrecer_equipo" as const };

/** Unidades disponibles = cantidad menos lo ya asignado o recogido. */
export async function disponibles(articuloId: string) {
  const a = await db.articulo.findUniqueOrThrow({ where: { id: articuloId } });
  const ocupadas = await db.peticion.aggregate({
    where: { articuloId, estado: { in: ["asignada", "recogida"] } },
    _sum: { cantidad: true },
  });
  return a.cantidad - (ocupadas._sum.cantidad ?? 0);
}

/** Comprueba que se puede pedir este artículo. Lanza ErrorApi si no. */
export async function comprobarPedido(articuloId: string, cantidad: number, usuarioId?: string | null) {
  const plazo = await plazoMercadillo();
  if (plazo.antes) throw new ErrorApi(400, `El mercadillo abre el ${fecha(plazo.apertura)}.`);
  if (plazo.cerrado) throw new ErrorApi(400, "El plazo del mercadillo ha terminado y ya no se admiten peticiones.");
  const a = await db.articulo.findUnique({ where: { id: articuloId } });
  if (!a || a.decision !== "no_llevar" || a.salida !== "ofrecer_equipo")
    throw new ErrorApi(400, "Este artículo no está en el mercadillo.");
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > a.cantidad)
    throw new ErrorApi(400, `Puedes pedir entre 1 y ${a.cantidad} unidades.`);
  if (usuarioId) {
    const ya = await db.peticion.findFirst({ where: { articuloId, usuarioId, estado: { in: ["abierta", "asignada"] } } });
    if (ya) throw new ErrorApi(400, "Ya lo has pedido.");
  }
  return a;
}

export async function pedir(u: Usuario, articuloId: string, cantidad: number, comentario?: string | null) {
  await comprobarPedido(articuloId, cantidad, u.id);
  return db.$transaction(async (tx) => {
    const p = await tx.peticion.create({ data: { articuloId, usuarioId: u.id, cantidad, comentario: comentario || null } });
    await registrar(tx, { usuarioId: u.id, articuloId, tipo: "peticion", campo: "nueva", despues: `${u.name} pide ${cantidad}` });
    return p;
  });
}

export async function retirar(u: Usuario, peticionId: string) {
  const p = await db.peticion.findUnique({ where: { id: peticionId } });
  if (!p || p.usuarioId !== u.id) throw new ErrorApi(404, "Petición no encontrada.");
  if (p.estado !== "abierta") throw new ErrorApi(400, "Solo se puede retirar una petición abierta.");
  await db.$transaction(async (tx) => {
    await tx.peticion.update({ where: { id: p.id }, data: { estado: "retirada", cambiadaEn: new Date() } });
    await registrar(tx, { usuarioId: u.id, articuloId: p.articuloId, tipo: "peticion", campo: "estado", antes: "abierta", despues: `retirada por ${u.name}` });
  });
}

/** Baraja con el generador criptográfico (Fisher-Yates). */
function barajar<T>(xs: T[]): T[] {
  const r = [...xs];
  for (let i = r.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

/**
 * Reparte un artículo cuando ha cerrado el mercadillo.
 * Si hay unidades para todas las peticiones, se asignan todas. Si no, se sortea el orden
 * entre quienes lo pidieron y se asigna en ese orden mientras queden unidades.
 */
export async function sortear(articuloId: string, actorId: string | null = null) {
  const plazo = await plazoMercadillo();
  if (!plazo.cerrado) throw new ErrorApi(400, `El sorteo se hace cuando cierra el mercadillo, el ${fecha(plazo.cierre)}.`);
  const limite = new Date(Date.now() + plazo.recogidaDias * 86400_000);

  const r = await db.$transaction(async (tx) => {
    // Bloquea el artículo para que dos sorteos simultáneos no repartan lo mismo.
    await tx.$queryRaw`SELECT id FROM "Articulo" WHERE id = ${articuloId} FOR UPDATE`;
    const a = await tx.articulo.findUnique({ where: { id: articuloId }, include: { salaOrigen: true } });
    if (!a) throw new ErrorApi(404, "Artículo no encontrado.");
    const abiertas = await tx.peticion.findMany({ where: { articuloId, estado: "abierta" }, orderBy: { creadaEn: "asc" }, include: { usuario: true } });
    if (!abiertas.length) return null;
    const ocupadas = await tx.peticion.aggregate({ where: { articuloId, estado: { in: ["asignada", "recogida"] } }, _sum: { cantidad: true } });
    let libres = a.cantidad - (ocupadas._sum.cantidad ?? 0);
    const demanda = abiertas.reduce((s, p) => s + p.cantidad, 0);
    const hubo = demanda > libres;
    const orden = hubo ? barajar(abiertas) : abiertas;

    const ganan: typeof abiertas = [];
    for (const p of orden) {
      if (p.cantidad <= libres) {
        ganan.push(p);
        libres -= p.cantidad;
      }
    }
    const pierden = orden.filter((p) => !ganan.includes(p));
    for (const p of ganan)
      await tx.peticion.update({ where: { id: p.id }, data: { estado: "asignada", recogidaLimite: limite, cambiadaEn: new Date() } });
    for (const p of pierden)
      await tx.peticion.update({ where: { id: p.id }, data: { estado: "rechazada", cambiadaEn: new Date() } });
    await registrar(tx, {
      usuarioId: actorId, articuloId, tipo: "asignacion", campo: hubo ? "sorteo" : "reparto",
      despues: hubo
        ? `Sorteo entre ${orden.length}: ` + orden.map((p, i) => `${i + 1}. ${p.usuario.nombre} (${p.cantidad})${ganan.includes(p) ? " gana" : ""}`).join("; ")
        : `Hay para todos: ` + ganan.map((p) => `${p.usuario.nombre} (${p.cantidad})`).join("; "),
    });
    return { a, ganan, pierden, hubo, participantes: orden.length };
  });
  if (!r) return { asignadas: 0, rechazadas: 0, sorteo: false };

  for (const p of r.ganan)
    await avisar(p.usuarioId, `${r.hubo ? "Te ha tocado en el sorteo" : "Es para ti"}: «${r.a.nombre}». Recógelo en ${r.a.salaOrigen.nombre} antes del ${fecha(limite)}.`, "/mis-peticiones");
  for (const p of r.pierden)
    await avisar(p.usuarioId, `«${r.a.nombre}» se ha sorteado entre ${r.participantes} personas y esta vez no te ha tocado.`, "/mis-peticiones");
  return { asignadas: r.ganan.length, rechazadas: r.pierden.length, sorteo: r.hubo };
}

/** Sortea todos los artículos con peticiones abiertas. */
export async function sortearTodo(actorId: string | null = null) {
  const as = await db.articulo.findMany({ where: { peticiones: { some: { estado: "abierta" } } }, select: { id: true } });
  let sorteos = 0;
  for (const a of as) if ((await sortear(a.id, actorId)).sorteo) sorteos++;
  return { articulos: as.length, sorteos };
}

/** Asignación manual del responsable, una vez cerrado el mercadillo (por ejemplo, si alguien no recoge lo suyo). */
export async function asignar(u: Usuario, articuloId: string, peticionId: string) {
  const plazo = await plazoMercadillo();
  if (!plazo.cerrado) throw new ErrorApi(400, "Mientras el mercadillo está abierto no se asigna nada: al cerrar se sortea.");
  const a = await db.articulo.findUnique({ where: { id: articuloId } });
  if (!a) throw new ErrorApi(404, "Artículo no encontrado.");
  const p = await db.peticion.findFirst({ where: { id: peticionId, articuloId, estado: { in: ["abierta", "rechazada"] } }, include: { usuario: true } });
  if (!p) throw new ErrorApi(400, "Esa petición no se puede asignar.");
  if (p.cantidad > (await disponibles(articuloId))) throw new ErrorApi(400, "No quedan unidades suficientes para esa petición.");
  const limite = new Date(Date.now() + plazo.recogidaDias * 86400_000);
  await db.$transaction(async (tx) => {
    await tx.peticion.update({ where: { id: p.id }, data: { estado: "asignada", recogidaLimite: limite, cambiadaEn: new Date() } });
    await registrar(tx, { usuarioId: u.id, articuloId, tipo: "asignacion", campo: "peticion", antes: p.estado, despues: `asignada a ${p.usuario.nombre} (${p.cantidad}) · manual` });
  });
  await avisar(p.usuarioId, `«${a.nombre}» es para ti. Recógelo antes del ${fecha(limite)}.`, "/mis-peticiones");
  return { asignadas: 1, rechazadas: 0 };
}

export async function marcarRecogida(u: Usuario, peticionId: string) {
  const p = await db.peticion.findUnique({ where: { id: peticionId }, include: { usuario: true } });
  if (!p || p.estado !== "asignada") throw new ErrorApi(400, "Solo se puede marcar como recogida una petición asignada.");
  await db.$transaction(async (tx) => {
    await tx.peticion.update({ where: { id: p.id }, data: { estado: "recogida", cambiadaEn: new Date() } });
    await registrar(tx, { usuarioId: u.id, articuloId: p.articuloId, tipo: "peticion", campo: "estado", antes: "asignada", despues: `recogida por ${p.usuario.nombre}` });
  });
}

/** Avisos programados: apertura del mercadillo y recordatorio dos días antes del cierre. Idempotente. */
export async function tareasProgramadas(ahora = new Date()) {
  const plazo = await plazoMercadillo();
  const hechos: string[] = [];
  if (ahora >= plazo.apertura && ahora <= plazo.cierre && !(await leerAjuste("aviso_apertura"))) {
    const n = await db.articulo.count({ where: enMercadillo });
    await avisarATodos(`Abre el mercadillo: ${n} artículos que no nos llevamos. Pide lo que quieras antes del ${fecha(plazo.cierre)}; si lo pide más de una persona, se sortea.`, "/mercadillo");
    await guardarAjuste("aviso_apertura", ahora.toISOString());
    hechos.push("apertura");
  }
  // Dos días antes del cierre, desde las 00:00 de ese día en Madrid (la tarea diaria corre por la mañana).
  const diaCierre = plazo.cierre.toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const recordatorio = new Date(new Date(`${diaCierre}T00:00:00+01:00`).getTime() - 2 * 86400_000);
  if (ahora >= recordatorio && ahora <= plazo.cierre && !(await leerAjuste("aviso_recordatorio"))) {
    await avisarATodos(`Quedan dos días de mercadillo: cierra el ${fecha(plazo.cierre)}.`, "/mercadillo");
    await guardarAjuste("aviso_recordatorio", ahora.toISOString());
    hechos.push("recordatorio");
  }
  if (plazo.cerrado && (await db.peticion.count({ where: { estado: "abierta" } }))) {
    const r = await sortearTodo(null);
    hechos.push(`sorteo: ${r.articulos} artículos, ${r.sorteos} con sorteo`);
  }
  return hechos;
}
