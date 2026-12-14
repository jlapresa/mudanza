const zona = { timeZone: "Europe/Madrid" } as const;

/** «miércoles 16 de diciembre» */
export const diaLargo = (d: Date) =>
  `${d.toLocaleDateString("es-ES", { weekday: "long", ...zona })} ${d.toLocaleDateString("es-ES", { day: "numeric", month: "long", ...zona })}`;
/** «23:59» */
export const hora = (d: Date) => d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", ...zona });

/** Días naturales que faltan para el cierre, contando hoy como 0. */
export function diasHastaCierre(cierre: Date, ahora = new Date()) {
  const dia = (d: Date) => d.toLocaleDateString("sv-SE", zona);
  return Math.max(0, Math.round((new Date(dia(cierre)).getTime() - new Date(dia(ahora)).getTime()) / 86400_000));
}

/** «Quedan 3 días», «Cierra hoy a las 23:59» */
export function queda(cierre: Date, ahora = new Date()) {
  const dias = diasHastaCierre(cierre, ahora);
  if (dias <= 0) return `Cierra hoy a las ${hora(cierre)}`;
  if (dias === 1) return `Cierra mañana a las ${hora(cierre)}`;
  return `Quedan ${dias} días`;
}
