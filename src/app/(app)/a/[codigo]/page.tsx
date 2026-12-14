import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { usuarioActual, puedeEditar, esResponsable } from "@/lib/sesion";
import { cargarFicha, zonasActivas } from "@/lib/consultas";
import Ficha from "@/components/Ficha";
import { enMercadillo } from "@/lib/mercadillo";

// Ficha suelta: es la dirección que llevan los QR de las etiquetas.
export default async function FichaSuelta({ params }: { params: Promise<{ codigo: string }> }) {
  const u = await usuarioActual();
  const { codigo } = await params;
  const c = decodeURIComponent(codigo).toUpperCase();
  // Quien no lleva el inventario (o no ha entrado) solo ve la ficha pública, si el artículo está en el mercadillo.
  if (!puedeEditar(u)) {
    const pub = await db.articulo.findFirst({ where: { codigo: c, ...enMercadillo }, select: { codigo: true } });
    if (pub) redirect(`/mercadillo/${pub.codigo}`);
    redirect(u ? "/mercadillo" : "/entrar");
  }
  const a = await cargarFicha(c);
  if (!a) notFound();
  const hermanos = await db.articulo.findMany({ where: { salaOrigenId: a.salaId }, orderBy: [{ posicion: "asc" }, { codigo: "asc" }], select: { codigo: true } });
  const i = hermanos.findIndex((h) => h.codigo === a.codigo);
  return (
    <div style={{ maxWidth: 640, margin: "0 auto" }}>
      <Ficha
        a={a}
        zonas={await zonasActivas()}
        editar
        responsable={esResponsable(u)}
        cerrar={`/salas/${a.salaId}`}
        anterior={i > 0 ? `/a/${hermanos[i - 1].codigo}` : null}
        siguiente={i < hermanos.length - 1 ? `/a/${hermanos[i + 1].codigo}` : null}
        posicion={`${i + 1} de ${hermanos.length} en la sala`}
      />
    </div>
  );
}
