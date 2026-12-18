// Criterios de aceptación del punto 13 de los requisitos.
import { test } from "@playwright/test";
import { execSync } from "child_process";
import { writeFileSync } from "fs";
import path from "path";
import sharp from "sharp";
import jsQR from "jsqr";
import { db, entrar, nuevaSesion, abrirMercadillo, expect } from "./util";

const FOTO = path.join(__dirname, "..", "test-results", "foto-prueba.jpg");

test.beforeAll(async () => {
  const buf = await sharp({ create: { width: 3200, height: 2400, channels: 3, background: "#a0643c" } }).jpeg().toBuffer();
  execSync(`mkdir -p ${path.dirname(FOTO)}`);
  writeFileSync(FOTO, buf);
});

test("9. Tras importar, el número de líneas coincide con el archivo (112)", async () => {
  expect(await db.articulo.count({ where: { origenClave: { not: null } } })).toBe(112);
  expect(await db.articulo.count({ where: { decision: { not: "pendiente" } } })).toBe(0);
});

test("1. Recorro una sala en el móvil: foto y «Se lleva · Barrio A» sin volver a la lista", async ({ page }) => {
  await entrar(page, "javier@quum.com", "Javier", "responsable");
  const sala = await db.salaOrigen.findFirstOrThrow({ where: { nombre: "Despacho creatividad" } });
  const articulos = await db.articulo.findMany({ where: { salaOrigenId: sala.id }, orderBy: { posicion: "asc" } });
  await page.goto(`/salas/${sala.id}`);
  await page.locator(".tarjeta").first().click();
  await expect(page.locator("#ficha-titulo")).toHaveText(articulos[0].nombre);

  for (let i = 0; i < 3; i++) {
    await expect(page.locator("#ficha-titulo")).toHaveText(articulos[i].nombre);
    await page.locator('input[type="file"]').setInputFiles(FOTO);
    await expect(page.locator('.foto-principal img[src^="/api/fotos/"]')).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "Se lleva", exact: true }).click();
    await page.getByRole("button", { name: "Barrio A" }).click();
    await expect(page.getByText("Guardado: se lleva a Barrio A.")).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/salas/${sala.id}\\?a=${articulos[i].codigo}$`)); // sin volver a la lista
    await page.getByRole("link", { name: "Siguiente →" }).click();
  }
  const hechos = await db.articulo.findMany({ where: { id: { in: articulos.slice(0, 3).map((a) => a.id) } }, include: { zonaDestino: true, fotos: true } });
  for (const a of hechos) {
    expect(a.decision).toBe("llevar");
    expect(a.zonaDestino?.nombre).toBe("Barrio A");
    expect(a.fotos.length).toBe(1);
  }
  // La foto se ha reducido a 1600 px de lado largo y tiene miniatura.
  const f = hechos[0].fotos[0];
  expect(Math.max(f.ancho!, f.alto!)).toBeLessThanOrEqual(1600);
  expect(f.claveMini).toMatch(/-mini\.jpg$/);
});

test("2. No se puede guardar «Se lleva» sin zona ni «No se lleva» sin salida", async ({ page }) => {
  await entrar(page, "javier@quum.com", "Javier", "responsable");
  const a = await db.articulo.findUniqueOrThrow({ where: { codigo: "QM-0001" } });
  await page.goto(`/a/${a.codigo}`);
  await page.getByRole("button", { name: "Se lleva", exact: true }).click();
  await page.getByRole("button", { name: "No se lleva", exact: true }).click();
  await page.waitForTimeout(500);
  expect((await db.articulo.findUniqueOrThrow({ where: { id: a.id } })).decision).toBe("pendiente");

  const r1 = await page.request.post(`/api/articulos/${a.id}/decision`, { data: { decision: "llevar" } });
  expect(r1.status()).toBe(400);
  expect((await r1.json()).error).toContain("zona de destino");
  const r2 = await page.request.post(`/api/articulos/${a.id}/decision`, { data: { decision: "no_llevar" } });
  expect(r2.status()).toBe(400);
  expect((await r2.json()).error).toContain("qué se hace");
  expect((await db.articulo.findUniqueOrThrow({ where: { id: a.id } })).decision).toBe("pendiente");
});

test("3. Una línea de 6 unidades se divide en 4 que se llevan y 2 al mercadillo", async ({ page }) => {
  await entrar(page, "javier@quum.com", "Javier", "responsable");
  const a = await db.articulo.findFirstOrThrow({ where: { nombre: "Bancos comedor", cantidad: 6 } });
  await page.goto(`/a/${a.codigo}`);
  await page.getByText("Dividir unidades").click();
  await page.getByLabel("Unidades a separar").fill("2");
  await page.getByRole("button", { name: "Separar 2 de 6" }).click();
  await expect(page.getByText(`Unidades separadas en ${a.codigo}-B`)).toBeVisible();

  await page.getByRole("button", { name: "Se lleva", exact: true }).click();
  await page.getByRole("button", { name: "Cocina - comedor", exact: true }).click();
  await expect(page.getByText("Guardado: se lleva a Cocina - comedor.")).toBeVisible();

  await page.goto(`/a/${a.codigo}-B`);
  await expect(page.locator("#ficha-titulo")).toHaveText("Bancos comedor");
  await page.getByRole("button", { name: "No se lleva", exact: true }).click();
  await page.getByRole("button", { name: "Ofrecer al equipo" }).click();
  await expect(page.getByText("Guardado: no se lleva · Ofrecer al equipo.")).toBeVisible();

  const partes = await db.articulo.findMany({ where: { codigo: { startsWith: a.codigo } }, orderBy: { codigo: "asc" } });
  expect(partes.map((p) => [p.codigo, p.cantidad, p.decision, p.salida])).toEqual([
    [a.codigo, 4, "llevar", null],
    [`${a.codigo}-B`, 2, "no_llevar", "ofrecer_equipo"],
  ]);
});

test("4 y 5. El mercadillo es público; tres personas piden lo mismo con su correo de Quum y al cerrar se sortea", async ({ page, browser }) => {
  await abrirMercadillo();
  await entrar(page, "javier@quum.com", "Javier", "responsable");
  const silla = await db.articulo.findFirstOrThrow({ where: { nombre: "Silla blanca polipiel Reyes" } });
  expect(silla.cantidad).toBe(1);
  await page.goto(`/a/${silla.codigo}`);
  await page.getByRole("button", { name: "No se lleva", exact: true }).click();
  await page.getByRole("button", { name: "Ofrecer al equipo" }).click();
  await expect(page.getByText("Guardado: no se lleva · Ofrecer al equipo.")).toBeVisible();

  const movil = () => browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  const personas = [["ana@quum.com", "Ana Gil"], ["luis@quum.com", "Luis Mora"], ["marta@quum.com", "Marta Sanz"]] as const;
  const contextos = [];
  for (const [email, nombre] of personas) {
    const ctx = await movil();
    const p = await ctx.newPage();
    // Sin sesión: el mercadillo se ve; el resto de la web, no.
    await p.goto("/mercadillo");
    await expect(p).toHaveURL(/\/mercadillo$/);
    await expect(p.getByRole("heading", { level: 1 })).toContainText("¿Te lo llevas tú?");
    await p.getByRole("button", { name: `Lo quiero: ${silla.nombre}` }).click();
    const d = p.getByRole("dialog");
    if (nombre === "Ana Gil") {
      await d.getByLabel("Nombre y apellido").fill(nombre);
      await d.getByLabel("Correo de Quum").fill("ana@gmail.com");
      await d.getByRole("button", { name: "Pedirlo" }).click();
      await expect(d.getByText("Usa tu correo de Quum")).toBeVisible();
    }
    await d.getByLabel("Nombre y apellido").fill(nombre);
    await d.getByLabel("Correo de Quum").fill(email);
    await d.getByLabel("Comentario para quien organiza (opcional)").fill(`Para casa de ${nombre}`);
    await d.getByRole("button", { name: "Pedirlo" }).click();
    await expect(p.getByRole("heading", { name: "Lo tienes pedido" })).toBeVisible();
    const u = await db.usuario.findUniqueOrThrow({ where: { email } });
    expect(u.rol).toBe("equipo");
    await expect(p.getByRole("dialog").getByText(`/acceso/${u.tokenAcceso}`)).toBeVisible();
    await p.getByRole("button", { name: "Seguir mirando" }).click();
    await expect(p.locator(`#${silla.codigo}`).getByText("Lo has pedido.")).toBeVisible();
    // Con la cuenta del mercadillo tampoco se entra en el inventario.
    await p.goto("/salas");
    await expect(p).toHaveURL(/\/mercadillo$/);
    const r = await p.request.post(`/api/articulos/${silla.id}/decision`, { data: { decision: "pendiente" } });
    expect(r.status()).toBe(403);
    contextos.push({ ctx, p, nombre });
  }

  // Nadie puede pedir en nombre de un correo que ya ha pedido.
  const cIntruso = await movil();
  const intruso = await cIntruso.newPage();
  await intruso.goto(`/mercadillo/${silla.codigo}`);
  await expect(intruso.getByRole("img", { name: /3 personas lo quieren, se sorteará/ })).toBeVisible();
  await intruso.getByRole("button", { name: `Lo quiero: ${silla.nombre}` }).click();
  const di = intruso.getByRole("dialog");
  await di.getByLabel("Nombre y apellido").fill("Otra Persona");
  await di.getByLabel("Correo de Quum").fill("ana@quum.com");
  await di.getByRole("button", { name: "Pedirlo" }).click();
  await expect(intruso.getByText("Ese correo ya ha pedido algo antes")).toBeVisible();
  // Sin sesión no se ve el inventario ni las fotos de lo que no está en el mercadillo; el QR lleva a la ficha pública.
  await intruso.goto("/salas");
  await expect(intruso).toHaveURL(/entrar/);
  await intruso.goto("/peticiones");
  await expect(intruso).toHaveURL(/entrar/);
  await intruso.goto(`/a/${silla.codigo}`);
  await expect(intruso).toHaveURL(new RegExp(`/mercadillo/${silla.codigo}$`));
  const fotoPrivada = await db.foto.findFirst({ where: { articulo: { decision: "llevar" } } });
  if (fotoPrivada) expect((await intruso.request.get(`/api/fotos/${fotoPrivada.id}`)).status()).toBe(404);
  await cIntruso.close();

  // Mientras está abierto no se asigna nada.
  await page.goto("/peticiones");
  await expect(page.getByText("Se sortea: piden 3 y hay 1.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Hacer el sorteo ahora" })).toHaveCount(0);
  expect((await page.request.post(`/api/articulos/${silla.id}/asignar`, { data: {} })).status()).toBe(400);

  // Cierra el plazo y la tarea diaria hace el sorteo.
  await db.ajuste.update({ where: { clave: "mercadillo_cierre" }, data: { valor: new Date(Date.now() - 1000).toISOString() } });
  const cron = await (await page.request.get("/api/cron", { headers: { authorization: "Bearer dev-cron" } })).json();
  expect(cron.avisos.some((a: string) => a.startsWith("sorteo"))).toBe(true);

  const ps = await db.peticion.findMany({ where: { articuloId: silla.id }, include: { usuario: true } });
  const gana = ps.filter((p) => p.estado === "asignada");
  expect(gana).toHaveLength(1);
  expect(ps.filter((p) => p.estado === "rechazada")).toHaveLength(2);
  const ev = await db.evento.findFirstOrThrow({ where: { articuloId: silla.id, campo: "sorteo" } });
  expect(ev.valorNuevo).toContain("Sorteo entre 3");
  expect(ev.valorNuevo).toContain(`${gana[0].usuario.nombre} (1) gana`);
  const avisos = await db.aviso.findMany({ where: { usuario: { email: { in: personas.map((p) => p[0]) } } }, include: { usuario: true } });
  expect(avisos.filter((a) => a.texto.startsWith("Te ha tocado en el sorteo")).map((a) => a.usuario.nombre)).toEqual([gana[0].usuario.nombre]);
  expect(avisos.filter((a) => a.texto.includes("no te ha tocado"))).toHaveLength(2);
  // Repetir la tarea no vuelve a sortear.
  await page.request.get("/api/cron", { headers: { authorization: "Bearer dev-cron" } });
  expect(await db.evento.count({ where: { articuloId: silla.id, campo: "sorteo" } })).toBe(1);

  // Cada persona ve su resultado en Mis peticiones.
  for (const { ctx, p, nombre } of contextos) {
    await p.goto("/mis-peticiones");
    if (nombre === gana[0].usuario.nombre) await expect(p.getByText(/Es tuyo\. Recógelo en/)).toBeVisible();
    else await expect(p.getByText("Se sorteó y esta vez no te ha tocado.")).toBeVisible();
    await ctx.close();
  }
  await page.goto("/peticiones");
  await expect(page.getByText("Sorteo entre 3")).toBeVisible();
  await abrirMercadillo();
});

test("6. Las etiquetas llevan un QR que abre la ficha correcta", async ({ page }) => {
  await entrar(page, "javier@quum.com", "Javier", "responsable");
  await page.goto("/etiquetas");
  const primera = page.locator(".et").first();
  await expect(primera.locator(".zona")).toBeVisible();
  const codigo = (await primera.locator(".cod").textContent())!.trim();
  const zona = (await primera.locator(".zona").textContent())!.trim();
  const png = await primera.locator(".qr").screenshot({ scale: "css" });
  const { data, info } = await sharp(png).extend({ top: 20, bottom: 20, left: 20, right: 20, background: "#fff" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const qr = jsQR(new Uint8ClampedArray(data), info.width, info.height);
  expect(qr?.data).toBe(`http://localhost:3100/a/${codigo}`);

  // Una etiqueta por unidad que se lleva.
  const unidades = (await db.articulo.findMany({ where: { decision: "llevar" } })).reduce((s, x) => s + x.cantidad, 0);
  await expect(page.locator(".et")).toHaveCount(unidades);

  await page.goto(new URL(qr!.data).pathname);
  const a = await db.articulo.findUniqueOrThrow({ where: { codigo }, include: { zonaDestino: true } });
  await expect(page.locator("#ficha-titulo")).toHaveText(a.nombre);
  expect(a.zonaDestino?.nombre.toUpperCase()).toBe(zona.toUpperCase());


  // El escáner reconoce el código escrito a mano y abre la ficha.
  await page.goto("/escanear");
  await page.getByPlaceholder("QM-0053").fill(codigo);
  await page.getByRole("button", { name: "Abrir" }).click();
  await expect(page).toHaveURL(new RegExp(`/a/${codigo}$`));
});

test("7. La lista para la mudanza en PDF agrupa por zona e incluye foto y código", async ({ page }) => {
  await entrar(page, "javier@quum.com", "Javier", "responsable");
  const r = await page.request.get("/api/exportar/mudanza.pdf");
  expect(r.headers()["content-type"]).toBe("application/pdf");
  const ruta = path.join(__dirname, "..", "test-results", "mudanza.pdf");
  writeFileSync(ruta, await r.body());
  const texto = execSync(`pdftotext -layout ${ruta} -`).toString();
  const llevar = await db.articulo.findMany({ where: { decision: "llevar" }, include: { zonaDestino: true } });
  for (const a of llevar) expect(texto).toContain(a.codigo);
  expect(texto).toMatch(/Barrio A\s+·\s+\d+ unidades/);
  expect(texto).toMatch(/Cocina - comedor\s+·\s+4 unidades/);
  // Barrio A va antes que Cocina - comedor, como en el orden de zonas.
  expect(texto.search(/Barrio A\s+·/)).toBeLessThan(texto.search(/Cocina - comedor\s+·/));
  const imagenes = execSync(`pdfimages -list ${ruta} | tail -n +3 | wc -l`).toString().trim();
  expect(Number(imagenes)).toBeGreaterThanOrEqual(3); // las fotos subidas en la prueba 1

  for (const t of ["mudanza.xlsx", "salidas.xlsx", "salidas.pdf", "completo.xlsx"]) {
    const x = await page.request.get(`/api/exportar/${t}`);
    expect(x.status(), t).toBe(200);
  }
});

test("8. Cada cambio queda en el historial con usuario y fecha", async ({ page }) => {
  const a = await db.articulo.findFirstOrThrow({ where: { nombre: "Silla blanca polipiel Reyes" } });
  const ev = await db.evento.findMany({ where: { articuloId: a.id }, include: { usuario: true }, orderBy: { creadoEn: "asc" } });
  const tipos = ev.map((e) => `${e.tipo}:${e.campo ?? ""}`);
  expect(tipos).toContain("importacion:");
  expect(tipos).toContain("cambio:decision");
  expect(tipos).toContain("cambio:salida");
  expect(tipos.filter((t) => t === "peticion:nueva")).toHaveLength(3);
  expect(tipos.filter((t) => t === "asignacion:sorteo")).toHaveLength(1);
  // El sorteo lo hace la tarea diaria: no tiene usuario y aparece como «Sistema».
  for (const e of ev.filter((e) => e.tipo !== "importacion" && e.campo !== "sorteo")) {
    expect(e.usuario?.nombre).toBeTruthy();
    expect(e.creadoEn).toBeInstanceOf(Date);
  }
  const fotos = await db.evento.count({ where: { tipo: "foto", usuario: { nombre: "Javier" } } });
  expect(fotos).toBeGreaterThanOrEqual(3);

  await entrar(page, "javier@quum.com", "Javier", "responsable");
  await page.goto(`/a/${a.codigo}`);
  await page.getByText(/^Historial/).click();
  await expect(page.locator("details[open] li").filter({ hasText: "Javier" }).first()).toBeVisible();
});

test("Sin conexión: la decisión queda en cola y se envía al volver", async ({ page, context }) => {
  await entrar(page, "javier@quum.com", "Javier", "responsable");
  const a = await db.articulo.findUniqueOrThrow({ where: { codigo: "QM-0002" } });
  await page.goto(`/a/${a.codigo}`);
  await expect(page.locator("#ficha-titulo")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await page.getByRole("button", { name: "No se lleva", exact: true }).click();
  await page.getByRole("button", { name: "Reciclar" }).click();
  await expect(page.getByText("Se enviará al volver la conexión")).toBeVisible();
  await expect(page.getByText(/guardado en el móvil/)).toBeVisible();
  expect((await db.articulo.findUniqueOrThrow({ where: { id: a.id } })).decision).toBe("pendiente");
  await context.setOffline(false);
  await expect.poll(async () => (await db.articulo.findUniqueOrThrow({ where: { id: a.id } })).salida, { timeout: 15_000 }).toBe("reciclar");
});

test("El mercadillo no admite peticiones fuera de plazo", async ({ page }) => {
  await entrar(page, "pepe@quum.com", "Pepe", "equipo");
  const b = await db.articulo.findFirstOrThrow({ where: { decision: "no_llevar", salida: "ofrecer_equipo", nombre: "Bancos comedor" } });
  await db.ajuste.update({ where: { clave: "mercadillo_cierre" }, data: { valor: new Date(Date.now() - 1000).toISOString() } });
  const r = await page.request.post(`/api/articulos/${b.id}/peticiones`, { data: { cantidad: 1 } });
  expect(r.status()).toBe(400);
  expect((await r.json()).error).toContain("plazo");
  await page.goto("/mercadillo");
  await expect(page.getByText(/Cerró el/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Lo quiero/ })).toHaveCount(0);
});

test("Sin enlace no se entra", async ({ page }) => {
  await page.goto("/salas");
  await expect(page).toHaveURL(/entrar/);
  await expect(page.getByText("necesitas tu enlace personal")).toBeVisible();
  await page.goto("/acceso/un-enlace-que-no-existe-0000000");
  await expect(page.getByText("Este enlace no es válido")).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrar" })).toHaveCount(0);
});

test("Acceso por enlace: primera entrada, enlace del equipo y enlaces personales", async ({ browser }) => {
  const movil = () => browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });

  // 1. La responsable entra con el enlace inicial, que deja de valer al usarlo.
  const cJefa = await movil();
  const jefa = await cJefa.newPage();
  await jefa.goto("/acceso/enlace-inicial-de-prueba-0123456789");
  await jefa.getByRole("button", { name: "Entrar" }).click();
  await expect(jefa).toHaveURL(/\/$/);
  await expect(jefa.getByRole("heading", { name: "Mudanza de la oficina" })).toBeVisible();
  const yo = await db.usuario.findUniqueOrThrow({ where: { email: "jefa@quum.com" } });
  expect(yo.rol).toBe("responsable");
  expect(yo.tokenAcceso).toBeTruthy();
  const cOtra = await movil();
  const otra = await cOtra.newPage();
  await otra.goto("/acceso/enlace-inicial-de-prueba-0123456789");
  await expect(otra.getByText("Este enlace no es válido")).toBeVisible();

  // 2. Crea el enlace del equipo; alguien se registra con él y entra como equipo.
  await jefa.goto("/ajustes");
  await jefa.getByRole("button", { name: "Crear enlace del equipo" }).click();
  await expect(jefa.getByRole("button", { name: "Desactivar" })).toBeVisible();
  const enlaceEquipo = (await db.ajuste.findUniqueOrThrow({ where: { clave: "enlace_equipo" } })).valor;
  await otra.goto(`/equipo/${enlaceEquipo}`);
  await otra.fill("#nombre", "Eva Ruiz");
  await otra.fill("#email", "eva@gmail.com");
  await otra.getByRole("button", { name: "Entrar" }).click();
  await expect(otra.getByText("Usa tu correo de Quum")).toBeVisible();
  await otra.fill("#email", "eva.ruiz@quum.com");
  await otra.getByRole("button", { name: "Entrar" }).click();
  await expect(otra).toHaveURL(/\/mercadillo$/);
  const eva = await db.usuario.findUniqueOrThrow({ where: { email: "eva.ruiz@quum.com" } });
  expect([eva.nombre, eva.rol]).toEqual(["Eva Ruiz", "equipo"]);
  await otra.goto("/cuenta");
  await expect(otra.getByRole("button", { name: "Copiar enlace" })).toBeVisible();
  // Nadie puede volver a registrarse con un correo que ya existe.
  const cIntruso = await movil();
  const intruso = await cIntruso.newPage();
  await intruso.goto(`/equipo/${enlaceEquipo}`);
  await intruso.fill("#nombre", "Otra Persona");
  await intruso.fill("#email", "eva.ruiz@quum.com");
  await intruso.getByRole("button", { name: "Entrar" }).click();
  await expect(intruso.getByText("Ya hay una cuenta con ese correo")).toBeVisible();

  // 3. Alta de un colaborador con enlace personal.
  await jefa.goto("/ajustes");
  await jefa.fill("#personas-alta", "Pablo Díaz; pablo.diaz@quum.com\nalguien@gmail.com");
  await jefa.getByRole("button", { name: "Dar de alta" }).click();
  await expect(jefa.getByText("No se han dado de alta estas líneas")).toBeVisible();
  const pablo = await db.usuario.findUniqueOrThrow({ where: { email: "pablo.diaz@quum.com" } });
  expect([pablo.nombre, pablo.rol]).toEqual(["Pablo Díaz", "colaborador"]);
  const cPablo = await movil();
  const pPablo = await cPablo.newPage();
  await pPablo.goto(`/acceso/${pablo.tokenAcceso}`);
  await expect(pPablo.getByText("Hola, Pablo")).toBeVisible();
  await pPablo.getByRole("button", { name: "Entrar" }).click();
  await expect(pPablo.getByRole("heading", { name: "Mudanza de la oficina" })).toBeVisible();

  // 4. Un enlace nuevo invalida el anterior y cierra la sesión abierta.
  await jefa.getByRole("button", { name: "Enlace nuevo para Pablo Díaz" }).click();
  await expect.poll(async () => (await db.usuario.findUniqueOrThrow({ where: { id: pablo.id } })).tokenAcceso).not.toBe(pablo.tokenAcceso);
  await pPablo.goto("/salas");
  await expect(pPablo).toHaveURL(/entrar/);
  await pPablo.goto(`/acceso/${pablo.tokenAcceso}`);
  await expect(pPablo.getByText("Este enlace no es válido")).toBeVisible();

  // 5. Desactivar el enlace del equipo.
  await jefa.goto("/ajustes");
  await jefa.getByRole("button", { name: "Desactivar" }).click();
  await expect(jefa.getByRole("button", { name: "Crear enlace del equipo" })).toBeVisible();
  await intruso.goto(`/equipo/${enlaceEquipo}`);
  await expect(intruso.getByText("Este enlace ya no es válido")).toBeVisible();
  for (const c of [cJefa, cOtra, cIntruso, cPablo]) await c.close();
});

test("Avisos de apertura y recordatorio del mercadillo, una sola vez", async ({ page }) => {
  await entrar(page, "javier@quum.com", "Javier", "responsable");
  await db.ajuste.deleteMany({ where: { clave: { in: ["aviso_apertura", "aviso_recordatorio"] } } });
  await abrirMercadillo(); // abierto, cierra en 5 días
  const n = await db.usuario.count();
  let r = await page.request.get("/api/cron", { headers: { authorization: "Bearer dev-cron" } });
  expect((await r.json()).avisos).toEqual(["apertura"]);
  expect(await db.aviso.count({ where: { texto: { startsWith: "Abre el mercadillo" } } })).toBe(n);
  await db.ajuste.update({ where: { clave: "mercadillo_cierre" }, data: { valor: new Date(Date.now() + 36 * 3600_000).toISOString() } });
  r = await page.request.get("/api/cron", { headers: { authorization: "Bearer dev-cron" } });
  expect((await r.json()).avisos).toEqual(["recordatorio"]);
  r = await page.request.get("/api/cron", { headers: { authorization: "Bearer dev-cron" } });
  expect((await r.json()).avisos).toEqual([]);
  expect((await page.request.get("/api/cron")).status()).toBe(401);
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("Zonas: la nueva distribución sustituye a la anterior sin perder decisiones", async ({ page }) => {
  // Simula una base con la distribución anterior y un mueble ya asignado a una zona antigua.
  await db.ajuste.update({ where: { clave: "zonas_version" }, data: { valor: "1" } });
  const vieja = await db.zonaDestino.create({ data: { nombre: "Biblioteca", orden: 50 } });
  const vacia = await db.zonaDestino.create({ data: { nombre: "Lounge patio", orden: 51 } });
  const a = await db.articulo.findUniqueOrThrow({ where: { codigo: "QM-0005" } });
  await db.articulo.update({ where: { id: a.id }, data: { decision: "llevar", zonaDestinoId: vieja.id } });

  // El servidor de pruebas ya aplicó la versión en memoria; la migración se comprueba directamente.
  const { execSync } = await import("child_process");
  execSync(`npx tsx -e "import('./src/lib/zonas').then(m=>(m.asegurarZonas ?? m.default.asegurarZonas)()).then(()=>process.exit(0))"`, {
    env: { ...process.env, DATABASE_URL: `postgresql://postgres:postgres@localhost:5432/${process.env.E2E_DB}` },
  });
  const zonas = await db.zonaDestino.findMany({ where: { activa: true }, orderBy: { orden: "asc" } });
  expect(zonas.map((z) => z.nombre)).toEqual([
    "Entrada", "Sala de reuniones 1", "Grada", "Barrio A", "Sala de reuniones 2",
    "Barrio B", "Administración", "Cocina - comedor", "Pasillo izquierdo", "Terraza",
  ]);
  expect(await db.zonaDestino.findUnique({ where: { id: vacia.id } })).toBeNull();
  expect((await db.zonaDestino.findUniqueOrThrow({ where: { id: vieja.id } })).activa).toBe(false);
  expect((await db.articulo.findUniqueOrThrow({ where: { id: a.id } })).zonaDestinoId).toBe(vieja.id);

  await entrar(page, "javier@quum.com", "Javier", "responsable");
  await page.goto("/destinos");
  await expect(page.getByText("Esta zona ya no existe en la oficina nueva")).toBeVisible();
});

test("Fotos: si el servidor falla, la foto se guarda en el móvil y se sube sola después", async ({ page }) => {
  await entrar(page, "javier@quum.com", "Javier", "responsable");
  const a = await db.articulo.findUniqueOrThrow({ where: { codigo: "QM-0010" }, include: { _count: { select: { fotos: true } } } });
  await page.goto(`/a/${a.codigo}`);
  await expect(page.locator("#ficha-titulo")).toBeVisible();
  // El almacenamiento responde con error, como pasaba en producción.
  await page.route(`**/api/articulos/${a.id}/fotos`, (r) => r.fulfill({ status: 503, contentType: "application/json", body: '{"error":"No se ha podido guardar la foto en el almacenamiento."}' }));
  await page.locator('input[type="file"]').setInputFiles(FOTO);
  await expect(page.getByText("El servidor no ha podido guardar la foto")).toBeVisible();
  await expect(page.getByText(/guardado en el móvil/)).toBeVisible();
  expect(await db.foto.count({ where: { articuloId: a.id } })).toBe(a._count.fotos);
  // El servidor se recupera: la cola la sube sola.
  await page.unroute(`**/api/articulos/${a.id}/fotos`);
  await page.reload();
  await expect.poll(() => db.foto.count({ where: { articuloId: a.id } }), { timeout: 30_000 }).toBe(a._count.fotos + 1);
});

test("Ajustes: comprobar el almacenamiento de fotos", async ({ page }) => {
  await entrar(page, "javier@quum.com", "Javier", "responsable");
  await page.goto("/ajustes");
  await page.getByRole("button", { name: "Comprobar el almacenamiento de fotos" }).click();
  await expect(page.getByText("El almacenamiento de fotos funciona")).toBeVisible();
});

test("Plazos: cierre el viernes 18 a las 17:00 y recogida hasta el miércoles 23 a las 15:00", async ({ page }) => {
  await db.ajuste.deleteMany({ where: { clave: { in: ["plazos_version", "mercadillo_cierre", "recogida_limite"] } } });
  await db.ajuste.create({ data: { clave: "mercadillo_cierre", valor: "2026-12-16T23:59:00+01:00" } });
  await page.goto("/mercadillo");
  const leer = async (clave: string) => new Date((await db.ajuste.findUniqueOrThrow({ where: { clave } })).valor).toISOString();
  expect(await leer("mercadillo_cierre")).toBe("2026-12-18T16:00:00.000Z");
  expect(await leer("recogida_limite")).toBe("2026-12-23T14:00:00.000Z");
  await expect(page.getByText(/miércoles 23 de diciembre a las 15:00/)).toBeVisible();
  await expect(page.getByText(/viernes 18 de diciembre a las 17:00/).first()).toBeVisible();
  // Se aplica una sola vez: lo que se cambie después en Ajustes se respeta.
  await abrirMercadillo();
  await page.goto("/mercadillo");
  expect(await leer("mercadillo_cierre")).not.toBe("2026-12-18T16:00:00.000Z");
});

test("Inventario por sala en PDF, completo y de una sola sala", async ({ page }) => {
  await entrar(page, "javier@quum.com", "Javier", "responsable");
  const r = await page.request.get("/api/exportar/salas.pdf");
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toBe("application/pdf");
  const pdf = await r.body();
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  const paginas = (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
  expect(paginas).toBeGreaterThan(5);
  const sala = await db.salaOrigen.findFirstOrThrow({ where: { articulos: { some: { fotos: { some: {} } } } } });
  await page.goto(`/salas/${sala.id}`);
  const enlace = page.getByRole("link", { name: "Imprimir esta sala" });
  await expect(enlace).toHaveAttribute("href", `/api/exportar/salas.pdf?sala=${sala.id}`);
  const una = await page.request.get(`/api/exportar/salas.pdf?sala=${sala.id}`);
  expect(una.status()).toBe(200);
  expect((await una.body()).length).toBeLessThan(pdf.length);
  // Sin sesión no se descarga.
  const anon = await page.context().browser()!.newContext();
  expect((await anon.request.get("/api/exportar/salas.pdf", { maxRedirects: 0 })).status()).not.toBe(200);
  await anon.close();
});
