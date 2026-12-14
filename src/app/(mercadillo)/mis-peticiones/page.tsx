import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { usuarioActual } from "@/lib/sesion";
import { plazoMercadillo } from "@/lib/ajustes";
import { urlBase } from "@/lib/avisos";
import { diaLargo, hora } from "@/lib/fechas-mercadillo";
import Foto from "@/components/mercadillo/Foto";
import Copiar from "@/components/Copiar";
import RetirarPeticion from "@/components/mercadillo/RetirarPeticion";

export const metadata: Metadata = { title: "Mis peticiones | Mercadillo Quum" };

export default async function MisPeticiones() {
  const u = await usuarioActual();
  if (!u)
    return (
      <section className="mc-portada mc-portada-corta">
        <h1>Mis peticiones</h1>
        <p className="mc-entrada">
          Aquí verás lo que pidas y si te ha tocado. Pide algo en el <Link href="/mercadillo">mercadillo</Link> con tu correo de Quum y
          quedará guardado en este navegador.
        </p>
        <p className="mc-nota">¿Ya pediste algo desde otro móvil u ordenador? Abre el enlace personal que te dimos al pedir.</p>
      </section>
    );

  const plazo = await plazoMercadillo();
  const yo = await db.usuario.findUnique({ where: { id: u.id }, select: { tokenAcceso: true } });
  const ps = await db.peticion.findMany({
    where: { usuarioId: u.id, estado: { not: "retirada" } },
    orderBy: { creadaEn: "desc" },
    include: { articulo: { include: { fotos: { where: { principal: true }, take: 1, select: { id: true } }, salaOrigen: true } } },
  });
  const texto = (p: (typeof ps)[number]) => {
    switch (p.estado) {
      case "abierta":
        return plazo.cerrado ? "Pendiente de sorteo. El resultado sale poco después del cierre." : `Pedido. Se decide al cerrar, el ${diaLargo(plazo.cierre)} a las ${hora(plazo.cierre)}.`;
      case "asignada":
        return `Es tuyo. Recógelo en ${p.articulo.salaOrigen.nombre} (${p.articulo.salaOrigen.planta}) hasta el ${diaLargo(p.recogidaLimite ?? plazo.recogidaLimite)} a las ${hora(p.recogidaLimite ?? plazo.recogidaLimite)}.`;
      case "recogida":
        return "Recogido.";
      case "rechazada":
        return "Se sorteó y esta vez no te ha tocado.";
      default:
        return "";
    }
  };
  const enlace = yo?.tokenAcceso ? `${urlBase()}/acceso/${yo.tokenAcceso}` : null;

  return (
    <>
      <section className="mc-portada mc-portada-corta">
        <h1>Mis peticiones</h1>
        <p className="mc-entrada">{u.name}, {ps.length ? `has pedido ${ps.length} ${ps.length === 1 ? "cosa" : "cosas"}.` : "todavía no has pedido nada."}</p>
      </section>
      {!ps.length && <p className="mc-vacio"><Link href="/mercadillo">Ver lo que hay en el mercadillo</Link></p>}
      <ul className="mc-mias">
        {ps.map((p) => (
          <li key={p.id} className={`mc-mia mc-mia-${p.estado}`}>
            <Link href={`/mercadillo/${p.articulo.codigo}`} className="mc-foto" tabIndex={-1} aria-hidden>
              <Foto a={{ fotos: p.articulo.fotos.map((f) => f.id), nombre: p.articulo.nombre, codigo: p.articulo.codigo, categoria: p.articulo.categoria }} />
            </Link>
            <div>
              <p className="mc-codigo">{p.articulo.codigo}</p>
              <h2><Link href={`/mercadillo/${p.articulo.codigo}`}>{p.articulo.nombre}</Link></h2>
              {p.cantidad > 1 && <p className="mc-nota">{p.cantidad} unidades</p>}
              <p className="mc-estado">{texto(p)}</p>
              {p.estado === "abierta" && plazo.abierto && <RetirarPeticion id={p.id} />}
            </div>
          </li>
        ))}
      </ul>
      {enlace && (
        <section className="mc-guardar" aria-labelledby="guardar">
          <h2 id="guardar">Tu enlace personal</h2>
          <p>Ábrelo para ver tus peticiones desde otro móvil u ordenador. Es solo tuyo: no lo compartas.</p>
          <Copiar texto={enlace} clase="mc-boton mc-boton-claro" />
        </section>
      )}
    </>
  );
}
