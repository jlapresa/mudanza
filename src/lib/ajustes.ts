import { db } from "./db";

export const AJUSTES_INICIALES: Record<string, string> = {
  mercadillo_apertura: "2026-12-10T08:00:00+01:00",
  mercadillo_cierre: "2026-12-18T17:00:00+01:00",
  recogida_limite: "2026-12-25T13:00:00+01:00",
};

/**
 * Cambio de plazos pedido el 14 de diciembre: el mercadillo cierra el viernes 18 a las 17:00
 * y lo asignado se recoge hasta el viernes 25 a las 13:00. Se aplica una sola vez; después mandan Ajustes.
 */
const PLAZOS_VERSION = "2";
async function asegurarPlazos() {
  if ((await leerAjuste("plazos_version")) === PLAZOS_VERSION) return;
  await guardarAjuste("mercadillo_cierre", AJUSTES_INICIALES.mercadillo_cierre);
  await guardarAjuste("recogida_limite", AJUSTES_INICIALES.recogida_limite);
  await guardarAjuste("plazos_version", PLAZOS_VERSION);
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
