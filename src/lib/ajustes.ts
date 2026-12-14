import { db } from "./db";

export const AJUSTES_INICIALES: Record<string, string> = {
  mercadillo_apertura: "2026-12-10T08:00:00+01:00",
  mercadillo_cierre: "2026-12-18T17:00:00+01:00",
  recogida_limite: "2026-12-23T15:00:00+01:00",
};

/**
 * Cambios de plazos pedidos el 14 de diciembre. Cada versión se aplica una sola vez; después mandan Ajustes.
 * 2: el mercadillo cierra el viernes 18 a las 17:00.
 * 3: lo asignado se recoge hasta el miércoles 23 a las 15:00 (antes, viernes 25 a las 13:00).
 */
const PLAZOS_VERSION = 3;
async function asegurarPlazos() {
  const v = Number(await leerAjuste("plazos_version")) || 1;
  if (v >= PLAZOS_VERSION) return;
  if (v < 2) await guardarAjuste("mercadillo_cierre", AJUSTES_INICIALES.mercadillo_cierre);
  await guardarAjuste("recogida_limite", AJUSTES_INICIALES.recogida_limite);
  // Las peticiones ya asignadas llevan su propia fecha: se mueven también.
  await db.peticion.updateMany({ where: { estado: "asignada" }, data: { recogidaLimite: new Date(AJUSTES_INICIALES.recogida_limite) } });
  await guardarAjuste("plazos_version", String(PLAZOS_VERSION));
}

export async function leerAjuste(clave: string): Promise<string> {
  const a = await db.ajuste.findUnique({ where: { clave } });
  return a?.valor ?? AJUSTES_INICIALES[clave] ?? "";
}

export async function guardarAjuste(clave: string, valor: string) {
  await db.ajuste.upsert({ where: { clave }, create: { clave, valor }, update: { valor } });
}

export async function plazoMercadillo() {
  await asegurarPlazos();
  const apertura = new Date(await leerAjuste("mercadillo_apertura"));
  const cierre = new Date(await leerAjuste("mercadillo_cierre"));
  const recogidaLimite = new Date(await leerAjuste("recogida_limite"));
  const ahora = new Date();
  return {
    apertura,
    cierre,
    recogidaLimite,
    abierto: ahora >= apertura && ahora <= cierre,
    antes: ahora < apertura,
    cerrado: ahora > cierre,
  };
}
