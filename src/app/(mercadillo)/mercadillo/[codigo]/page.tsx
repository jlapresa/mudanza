import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { usuarioActual, puedeEditar } from "@/lib/sesion";
import { plazoMercadillo } from "@/lib/ajustes";
import { articuloPublico } from "@/lib/catalogo";
import { diaLargo, hora } from "@/lib/fechas-mercadillo";
import { Datos } from "@/components/mercadillo/Lote";
import Galeria from "@/components/mercadillo/Galeria";
import Pegatina from "@/components/mercadillo/Pegatina";
import Pedir from "@/components/mercadillo/Pedir";

type P = { params: Promise<{ codigo: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { codigo } = await params;
  return { title: `${decodeURIComponent(codigo).toUpperCase()} | Mercadillo Quum` };
}

export default async function Articulo({ params }: P) {
  const { codigo } = await params;
  const u = await usuarioActual();
  const plazo = await plazoMercadillo();
  if (plazo.antes && !puedeEditar(u)) notFound();
  const a = await articuloPublico(decodeURIComponent(codigo).toUpperCase(), u);
  if (!a) notFound();
  const cierre = `${diaLargo(plazo.cierre)} a las ${hora(plazo.cierre)}`;
  return (
    <>
      <p className="mc-volver"><Link href={`/mercadillo#${a.codigo}`}>Volver al mercadillo</Link></p>
      <div className="mc-detalle">
        <Galeria fotos={a.fotos} nombre={a.nombre} codigo={a.codigo} categoria={a.categoria} />
        <div className="mc-detalle-info">
          <Pegatina tipo={a.pegatina} interesados={a.interesados} grande />
          <p className="mc-codigo">{a.codigo}</p>
          <h1>{a.nombre}</h1>
          {a.descripcion && <p className="mc-descripcion">{a.descripcion}</p>}
          <Datos a={a} />
          <div className="mc-accion">
            <Pedir
              articulo={{ id: a.id, nombre: a.nombre, codigo: a.codigo, libres: a.libres, sala: a.sala }}
              mia={a.mia}
              identificado={u?.name ?? null}
              abierto={plazo.abierto}
              cerrado={plazo.cerrado}
              cierre={cierre}
            />
          </div>
          <p className="mc-nota">
            {a.pegatina === "sorteo"
              ? `Lo ${a.interesados === 1 ? "quiere 1 persona" : `quieren ${a.interesados} personas`} y no hay para todas. Si sigue así al cerrar, se sorteará.`
              : a.pegatina === "uno"
                ? "Ya lo ha pedido alguien. Si lo pide más gente de la que cabe, se sorteará al cerrar."
                : a.pegatina === "libre"
                  ? "Nadie lo ha pedido todavía."
                  : null}
          </p>
          {puedeEditar(u) && <p className="mc-nota"><Link href={`/a/${a.codigo}`}>Abrir la ficha del inventario</Link></p>}
        </div>
      </div>
    </>
  );
}
