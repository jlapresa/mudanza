import Link from "next/link";
import type { ArticuloPublico } from "@/lib/catalogo";
import { ESTADO } from "@/lib/textos";
import Pegatina from "./Pegatina";
import Pedir from "./Pedir";
import Foto from "./Foto";

export function Datos({ a }: { a: ArticuloPublico }) {
  return (
    <dl className="mc-datos">
      <div><dt>Unidades</dt><dd>{a.cantidad}</dd></div>
      {a.medidas && <div><dt>Medidas</dt><dd>{a.medidas}</dd></div>}
      {a.estado && <div><dt>Estado</dt><dd>{ESTADO[a.estado]}</dd></div>}
      <div><dt>Dónde está</dt><dd>{a.sala}, {a.planta}</dd></div>
    </dl>
  );
}

export default function Lote({ a, identificado, plazo }: {
  a: ArticuloPublico;
  identificado: string | null;
  plazo: { abierto: boolean; cerrado: boolean; cierre: string };
}) {
  return (
    <article className="mc-lote">
      <Link href={`/mercadillo/${a.codigo}`} className="mc-foto" tabIndex={-1} aria-hidden>
        <Foto a={a} />
      </Link>
      <Pegatina tipo={a.pegatina} interesados={a.interesados} />
      <p className="mc-codigo">{a.codigo}</p>
      <h3><Link href={`/mercadillo/${a.codigo}`}>{a.nombre}</Link></h3>
      <Datos a={a} />
      <div className="mc-accion">
        <Pedir
          articulo={{ id: a.id, nombre: a.nombre, codigo: a.codigo, libres: a.libres, sala: a.sala }}
          mia={a.mia}
          identificado={identificado}
          abierto={plazo.abierto}
          cerrado={plazo.cerrado}
          cierre={plazo.cierre}
        />
      </div>
    </article>
  );
}
