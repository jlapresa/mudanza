import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { db } from "./db";
import { leer } from "./almacen";
import { CATEGORIA, DECISION, ESTADO, SALIDA, fecha } from "./textos";
import type { Salida } from "@prisma/client";

const incluir = {
  salaOrigen: true,
  zonaDestino: true,
  decididoPor: { select: { nombre: true } },
  fotos: { where: { principal: true }, take: 1 },
  peticiones: { where: { estado: { in: ["asignada", "recogida"] as ("asignada" | "recogida")[] } }, include: { usuario: true } },
};

async function articulos(where: object = {}) {
  return db.articulo.findMany({ where, include: incluir, orderBy: [{ salaOrigen: { orden: "asc" } }, { posicion: "asc" }, { codigo: "asc" }] });
}
type A = Awaited<ReturnType<typeof articulos>>[number];

export async function grupoMudanza() {
  const zonas = await db.zonaDestino.findMany({ orderBy: { orden: "asc" } });
  const as = await articulos({ decision: "llevar" });
  return zonas.map((z) => ({ titulo: z.nombre, items: as.filter((a) => a.zonaDestinoId === z.id) })).filter((g) => g.items.length);
}

const ORDEN_SALIDAS: Salida[] = ["ofrecer_equipo", "donar", "vender", "reciclar", "dejar_en_local", "devolver"];
export async function grupoSalidas() {
  const as = await articulos({ decision: "no_llevar" });
  return ORDEN_SALIDAS.map((s) => ({ titulo: SALIDA[s], items: as.filter((a) => a.salida === s) })).filter((g) => g.items.length);
}

const asignados = (a: A) => a.peticiones.map((p) => `${p.usuario.nombre} (${p.cantidad})${p.estado === "recogida" ? " ✓" : ""}`).join(", ");

export async function excelGrupos(titulo: string, grupos: { titulo: string; items: A[] }[], equipo: boolean) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(titulo.slice(0, 31));
  ws.columns = [
    { header: "Grupo", key: "g", width: 26 },
    { header: "Código", key: "c", width: 12 },
    { header: "Artículo", key: "n", width: 36 },
    { header: "Cantidad", key: "q", width: 10 },
    { header: "Medidas", key: "m", width: 22 },
    { header: "Sala de origen", key: "s", width: 28 },
    { header: "Planta", key: "p", width: 16 },
    ...(equipo ? [{ header: "Asignado a", key: "x", width: 34 }] : []),
    { header: "Notas", key: "o", width: 40 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const g of grupos)
    for (const a of g.items)
      ws.addRow({ g: g.titulo, c: a.codigo, n: a.nombre, q: a.cantidad, m: a.medidas, s: a.salaOrigen.nombre, p: a.salaOrigen.planta, x: asignados(a), o: a.notasDecision });
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: "A1", to: { row: 1, column: ws.columns.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function excelCompleto() {
  const as = await articulos();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Inventario");
  ws.columns = [
    ["Código", 12], ["Nombre", 34], ["Descripción", 30], ["Categoría", 14], ["Cantidad", 9], ["Medidas", 20], ["Estado", 12],
    ["Planta", 14], ["Sala de origen", 26], ["Posición", 9], ["Decisión", 12], ["Zona de destino", 24], ["Salida", 20],
    ["Notas", 36], ["Decidido por", 18], ["Decidido el", 18], ["Asignado a", 30], ["Fotos", 7], ["Separado de", 12],
    ["Original: texto", 40], ["Original: planta", 16], ["Original: sala", 24], ["Original: posición", 10], ["Original: archivo", 30],
  ].map(([header, width]) => ({ header: header as string, width: width as number }));
  ws.getRow(1).font = { bold: true };
  const fotos = await db.foto.groupBy({ by: ["articuloId"], _count: true });
  const nf = new Map(fotos.map((f) => [f.articuloId, f._count]));
  const padres = new Map(as.map((a) => [a.id, a.codigo]));
  for (const a of as) {
    const o = (a.camposOriginales ?? {}) as Record<string, unknown>;
    ws.addRow([
      a.codigo, a.nombre, a.descripcion, CATEGORIA[a.categoria], a.cantidad, a.medidas, a.estado ? ESTADO[a.estado] : "",
      a.salaOrigen.planta, a.salaOrigen.nombre, a.posicion, DECISION[a.decision], a.zonaDestino?.nombre ?? "",
      a.salida ? SALIDA[a.salida] : "", a.notasDecision, a.decididoPor?.nombre ?? "", a.decididoEn ? fecha(a.decididoEn, true) : "",
      asignados(a), nf.get(a.id) ?? 0, a.padreId ? padres.get(a.padreId) ?? "" : "",
      o.texto ?? "", o.planta ?? "", o.sala ?? "", o.posicion ?? "", o.archivo ?? "",
    ]);
  }
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: "A1", to: { row: 1, column: 24 } };
  const wh = wb.addWorksheet("Historial");
  wh.columns = [{ header: "Fecha", width: 20 }, { header: "Quién", width: 20 }, { header: "Artículo", width: 12 }, { header: "Tipo", width: 12 }, { header: "Campo", width: 18 }, { header: "Antes", width: 30 }, { header: "Después", width: 40 }];
  wh.getRow(1).font = { bold: true };
  const ev = await db.evento.findMany({ orderBy: { creadoEn: "asc" }, include: { usuario: true, articulo: { select: { codigo: true } } } });
  for (const e of ev) wh.addRow([fecha(e.creadoEn, true), e.usuario?.nombre ?? "Sistema", e.articulo?.codigo ?? "", e.tipo, e.campo, e.valorAnterior, e.valorNuevo]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function pdfGrupos(titulo: string, subtitulo: string, grupos: { titulo: string; items: A[] }[], equipo: boolean) {
  const doc = new PDFDocument({ size: "A4", margin: 36, info: { Title: titulo } });
  const partes: Buffer[] = [];
  doc.on("data", (c) => partes.push(c));
  const fin = new Promise<Buffer>((ok) => doc.on("end", () => ok(Buffer.concat(partes))));
  const W = doc.page.width - 72;
  const total = grupos.reduce((s, g) => s + g.items.reduce((t, a) => t + a.cantidad, 0), 0);

  doc.font("Helvetica-Bold").fontSize(18).text(titulo);
  doc.font("Helvetica").fontSize(10).fillColor("#555").text(`${subtitulo} · ${total} unidades · ${fecha(new Date(), true)}`);
  doc.fillColor("#000").moveDown();

  const FILA = 58;
  for (const g of grupos) {
    if (doc.y > doc.page.height - 36 - FILA * 2) doc.addPage();
    const uds = g.items.reduce((s, a) => s + a.cantidad, 0);
    doc.moveDown(0.5).font("Helvetica-Bold").fontSize(14).text(`${g.titulo}  ·  ${uds} ${uds === 1 ? "unidad" : "unidades"}`, 36);
    doc.moveTo(36, doc.y + 2).lineTo(36 + W, doc.y + 2).strokeColor("#999").stroke();
    doc.moveDown(0.4);
    for (const a of g.items) {
      if (doc.y > doc.page.height - 36 - FILA) doc.addPage();
      const y = doc.y;
      const f = a.fotos[0];
      const img = f ? await leer(f.claveMini) : null;
      if (img) {
        try { doc.image(img, 36, y, { fit: [64, 50], align: "center", valign: "center" }); } catch { /* imagen no válida */ }
      } else {
        doc.rect(36, y, 64, 50).strokeColor("#ccc").stroke();
        doc.fontSize(7).fillColor("#999").text("Sin foto", 36, y + 21, { width: 64, align: "center" }).fillColor("#000");
      }
      const x = 110;
      doc.font("Helvetica-Bold").fontSize(11).text(`${a.codigo}  ${a.nombre}`, x, y, { width: W - 74 - 60 });
      doc.font("Helvetica-Bold").fontSize(11).text(`× ${a.cantidad}`, 36 + W - 60, y, { width: 60, align: "right" });
      doc.font("Helvetica").fontSize(9).fillColor("#444");
      const linea2 = [a.medidas, `Origen: ${a.salaOrigen.nombre} (${a.salaOrigen.planta})`].filter(Boolean).join(" · ");
      doc.text(linea2, x, doc.y + 1, { width: W - 74 });
      const extra = [equipo ? asignados(a) && `Para: ${asignados(a)}` : null, a.notasDecision].filter(Boolean).join(" · ");
      if (extra) doc.text(extra, x, doc.y, { width: W - 74, height: 22, ellipsis: true });
      doc.fillColor("#000");
      doc.y = Math.max(doc.y, y + FILA - 4);
      doc.moveTo(x, doc.y - 2).lineTo(36 + W, doc.y - 2).strokeColor("#eee").stroke();
    }
  }
  if (!grupos.length) doc.fontSize(12).text("No hay artículos todavía.");
  doc.end();
  return fin;
}

// ---------------------------------------------------------------------------
// Inventario por sala: cada sala con todo lo que tiene y qué pasa con cada cosa.

const AZUL = "#1634EF";
const TINTA = "#0E1847";
const GRIS = "#56607F";
const LINEA = "#DCE2F5";
const ETIQUETA = {
  llevar: { fondo: "#DCF2E5", texto: "#146C43" },
  no_llevar: { fondo: "#FBE8CF", texto: "#8A4B00" },
  pendiente: { fondo: "#E6E3DC", texto: "#4A4842" },
} as const;

type ArticuloSala = Awaited<ReturnType<typeof articulosPorSala>>[number]["articulos"][number];

async function articulosPorSala(salaId?: string) {
  return db.salaOrigen.findMany({
    where: salaId ? { id: salaId } : {},
    orderBy: { orden: "asc" },
    include: {
      articulos: {
        orderBy: [{ posicion: "asc" }, { codigo: "asc" }],
        include: {
          zonaDestino: true,
          padre: { select: { codigo: true } },
          fotos: { where: { principal: true }, take: 1 },
          peticiones: { where: { estado: { in: ["abierta", "asignada", "recogida"] } }, include: { usuario: { select: { nombre: true } } } },
        },
      },
    },
  });
}

/** Qué pasa con el artículo, en una línea corta y otra de detalle. */
function destino(a: ArticuloSala): { titulo: string; detalle: string | null } {
  if (a.decision === "llevar") return { titulo: "Se lleva", detalle: a.zonaDestino ? `A ${a.zonaDestino.nombre}` : "Sin zona de destino" };
  if (a.decision === "pendiente") return { titulo: "Pendiente", detalle: null };
  const salida = a.salida ? SALIDA[a.salida] : "Sin salida";
  if (a.salida !== "ofrecer_equipo") return { titulo: "No se lleva", detalle: salida };
  const para = a.peticiones.filter((p) => p.estado !== "abierta");
  const abiertas = a.peticiones.filter((p) => p.estado === "abierta").length;
  const detalle = para.length
    ? `Mercadillo. Para ${para.map((p) => `${p.usuario.nombre}${a.cantidad > 1 ? ` (${p.cantidad})` : ""}${p.estado === "recogida" ? ", ya recogido" : ""}`).join("; ")}`
    : abiertas
      ? `Mercadillo. ${abiertas} ${abiertas === 1 ? "petición" : "peticiones"}, pendiente de sorteo`
      : "Mercadillo. Nadie lo ha pedido";
  return { titulo: "No se lleva", detalle };
}

export async function pdfPorSala(salaId?: string) {
  const salas = (await articulosPorSala(salaId)).filter((s) => s.articulos.length);
  const doc = new PDFDocument({ size: "A4", margins: { top: 40, bottom: 48, left: 40, right: 40 }, bufferPages: true, info: { Title: "Inventario por sala" } });
  const partes: Buffer[] = [];
  doc.on("data", (c) => partes.push(c));
  const fin = new Promise<Buffer>((ok) => doc.on("end", () => ok(Buffer.concat(partes))));
  const X = 40;
  const W = doc.page.width - 80;
  const ABAJO = doc.page.height - 48;
  const FOTO_W = 92;
  const FOTO_H = 69;
  const FILA = FOTO_H + 12;
  const todos = salas.flatMap((s) => s.articulos);
  // Las fotos se leen antes, de ocho en ocho: en producción vienen del almacenamiento de Vercel.
  const fotos = new Map<string, Buffer | null>();
  const claves = todos.flatMap((a) => (a.fotos[0] ? [a.fotos[0].claveMini] : []));
  for (let i = 0; i < claves.length; i += 8)
    await Promise.all(claves.slice(i, i + 8).map(async (c) => fotos.set(c, await leer(c).catch(() => null))));
  const cuenta = (as: ArticuloSala[], d: string) => as.filter((a) => a.decision === d).length;

  // Portada breve
  doc.font("Helvetica-Bold").fontSize(22).fillColor(TINTA).text(salaId && salas[0] ? salas[0].nombre : "Inventario por sala", X, 40);
  doc.font("Helvetica").fontSize(10).fillColor(GRIS)
    .text(`Mudanza Quum. ${todos.length} líneas en ${salas.length} ${salas.length === 1 ? "sala" : "salas"}: ${cuenta(todos, "llevar")} se llevan, ${cuenta(todos, "no_llevar")} no se llevan y ${cuenta(todos, "pendiente")} están pendientes. Estado a ${fecha(new Date(), true)}.`, X, doc.y + 4, { width: W });
  doc.moveDown(0.6);

  for (const s of salas) {
    // La cabecera de la sala no se queda sola al pie de la página.
    if (doc.y + 38 + FILA > ABAJO) doc.addPage();
    else if (doc.y > 120) doc.y += 10;
    const y0 = doc.y;
    doc.rect(X, y0, W, 30).fill(AZUL);
    doc.font("Helvetica-Bold").fontSize(13).fillColor("#FFFFFF").text(s.nombre, X + 12, y0 + 9, { width: W * 0.6, lineBreak: false, ellipsis: true });
    doc.font("Helvetica").fontSize(9).fillColor("#FFFFFF")
      .text(`${s.planta}  |  ${s.articulos.length} ${s.articulos.length === 1 ? "línea" : "líneas"}: ${cuenta(s.articulos, "llevar")} se llevan, ${cuenta(s.articulos, "no_llevar")} no, ${cuenta(s.articulos, "pendiente")} pendientes`,
        X + W * 0.4, y0 + 11, { width: W * 0.6 - 12, align: "right", lineBreak: false });
    doc.y = y0 + 38;

    for (const a of s.articulos) {
      if (doc.y + FILA > ABAJO) {
        doc.addPage();
        doc.font("Helvetica-Bold").fontSize(9).fillColor(GRIS).text(`${s.nombre} (continúa)`, X, 40);
        doc.y = 56;
      }
      const y = doc.y;
      // Foto o hueco
      const img = a.fotos[0] ? fotos.get(a.fotos[0].claveMini) ?? null : null;
      let puesta = false;
      if (img) {
        try {
          doc.save().rect(X, y, FOTO_W, FOTO_H).clip();
          doc.image(img, X, y, { cover: [FOTO_W, FOTO_H], align: "center", valign: "center" });
          doc.restore();
          puesta = true;
        } catch { doc.restore(); }
      }
      if (!puesta) {
        doc.rect(X, y, FOTO_W, FOTO_H).fill("#F0F3FF");
        doc.font("Helvetica").fontSize(8).fillColor(GRIS).text("Sin foto", X, y + FOTO_H / 2 - 4, { width: FOTO_W, align: "center" });
      }

      // Etiqueta de decisión, a la derecha
      const d = destino(a);
      const col = ETIQUETA[a.decision];
      doc.font("Helvetica-Bold").fontSize(9);
      const ew = doc.widthOfString(d.titulo) + 16;
      doc.roundedRect(X + W - ew, y, ew, 18, 9).fill(col.fondo);
      doc.fillColor(col.texto).text(d.titulo, X + W - ew, y + 5, { width: ew, align: "center", lineBreak: false });

      // Texto
      const tx = X + FOTO_W + 14;
      const tw = W - FOTO_W - 14 - ew - 10;
      doc.font("Helvetica-Bold").fontSize(9).fillColor(GRIS).text(a.codigo, tx, y, { width: tw, lineBreak: false });
      doc.font("Helvetica-Bold").fontSize(12).fillColor(TINTA).text(a.nombre, tx, y + 12, { width: tw, height: 30, ellipsis: true });
      const datos = [
        `${a.cantidad} ${a.cantidad === 1 ? "unidad" : "unidades"}`,
        a.medidas,
        a.estado ? `Estado ${ESTADO[a.estado].toLowerCase()}` : null,
        a.padre ? `Separado de ${a.padre.codigo}` : null,
      ].filter(Boolean).join("   ");
      doc.font("Helvetica").fontSize(9).fillColor(GRIS).text(datos, tx, doc.y + 2, { width: W - FOTO_W - 14, lineBreak: false, ellipsis: true });
      if (d.detalle) doc.font("Helvetica-Bold").fontSize(10).fillColor(col.texto).text(d.detalle, tx, doc.y + 4, { width: W - FOTO_W - 14, height: 26, ellipsis: true });
      if (a.notasDecision) doc.font("Helvetica-Oblique").fontSize(9).fillColor(GRIS).text(a.notasDecision, tx, doc.y + 2, { width: W - FOTO_W - 14, height: 22, ellipsis: true });

      doc.y = Math.max(doc.y, y + FOTO_H) + 6;
      doc.moveTo(X, doc.y - 4).lineTo(X + W, doc.y - 4).lineWidth(0.5).strokeColor(LINEA).stroke();
    }
  }
  if (!salas.length) doc.font("Helvetica").fontSize(12).fillColor(TINTA).text("No hay artículos todavía.");

  // Pie con número de página
  const rango = doc.bufferedPageRange();
  for (let i = 0; i < rango.count; i++) {
    doc.switchToPage(rango.start + i);
    // Sin margen inferior para que el pie no provoque una página nueva.
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(8).fillColor(GRIS)
      .text(`Mudanza Quum. Inventario por sala. Página ${i + 1} de ${rango.count}`, X, doc.page.height - 32, { width: W, align: "center", lineBreak: false });
  }
  doc.end();
  return fin;
}
