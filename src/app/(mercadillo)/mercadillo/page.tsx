import type { Metadata } from "next";
import Link from "next/link";
import type { Categoria } from "@prisma/client";
import { usuarioActual, puedeEditar } from "@/lib/sesion";
import { plazoMercadillo } from "@/lib/ajustes";
import { catalogo } from "@/lib/catalogo";
import { CATEGORIA } from "@/lib/textos";
import { diaLargo, hora, queda, diasHastaCierre } from "@/lib/fechas-mercadillo";
import Lote from "@/components/mercadillo/Lote";

export const metadata: Metadata = {
  title: "Mercadillo Quum",
  description: "Lo que no viene a la oficina nueva, para quien lo quiera del equipo.",
};

export default async function Mercadillo({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const u = await usuarioActual();
  const plazo = await plazoMercadillo();
  const { c } = await searchParams;
  const verAntes = plazo.antes && !puedeEditar(u);
  const todos = verAntes ? [] : await catalogo(u);
  const categorias = Object.entries(
    todos.reduce<Record<string, number>>((acc, a) => ({ ...acc, [a.categoria]: (acc[a.categoria] ?? 0) + 1 }), {}),
  ) as [Categoria, number][];
  const filtro = c && c in CATEGORIA ? (c as Categoria) : null;
  const lotes = filtro ? todos.filter((a) => a.categoria === filtro) : todos;
  const cierre = `${diaLargo(plazo.cierre)} a las ${hora(plazo.cierre)}`;
  const sorteos = todos.filter((a) => a.pegatina === "sorteo").length;
  const dias = diasHastaCierre(plazo.cierre);

  return (
    <>
      <section className={`mc-portada${verAntes || !todos.length ? "" : " mc-portada-pegatinas"}`}>
        <h1>No viene con nosotros.<br /> ¿Te lo llevas tú?</h1>
        <p className="mc-entrada">
          Estos muebles y objetos no caben en la oficina nueva. Si algo te sirve, pídelo con tu correo de Quum.
        </p>
        <p className="mc-plazo" role="status">
          {plazo.antes && <>Abre el {diaLargo(plazo.apertura)} y cierra el {cierre}.</>}
          {plazo.abierto && <><b>{queda(plazo.cierre)}.</b> Abierto hasta el {cierre}.</>}
          {plazo.cerrado && <><b>El plazo ha terminado.</b> Cerró el {cierre}. Mira en Mis peticiones qué te ha tocado.</>}
        </p>
        {!verAntes && todos.length > 0 && (
          <div className="mc-cifras" aria-hidden>
            <span className="mc-pegatina"><b>{todos.length}</b><span>{todos.length === 1 ? "cosa" : "cosas"}</span></span>
            {sorteos > 0 && <span className="mc-pegatina mc-p-sorteo"><b>{sorteos}</b><span>en sorteo</span></span>}
            {plazo.abierto && <span className="mc-pegatina mc-p-tuyo">{dias ? <><b>{dias}</b><span>{dias === 1 ? "día" : "días"}</span><i>para cerrar</i></> : <span>Cierra hoy</span>}</span>}
          </div>
        )}
      </section>

      <section className="mc-pasos" aria-labelledby="como">
        <h2 id="como" className="mc-oculto">Cómo funciona</h2>
        <ol>
          <li><b>Pide</b> lo que quieras hasta el {cierre}. Puedes retirar la petición mientras esté abierto.</li>
          <li><b>Al cerrar</b>, lo que haya pedido más gente de la que cabe se sortea. Si hay para todos, no hay sorteo.</li>
          <li><b>Si te toca</b>, recógelo en su sala hasta el {diaLargo(plazo.recogidaLimite)} a las {hora(plazo.recogidaLimite)}. Lo verás en Mis peticiones.</li>
        </ol>
      </section>

      {verAntes ? (
        <p className="mc-vacio">El {diaLargo(plazo.apertura)} verás aquí todo lo que hay. Vuelve ese día.</p>
      ) : !todos.length ? (
        <p className="mc-vacio">Todavía no hay nada en el mercadillo.</p>
      ) : (
        <>
          <nav className="mc-filtros" aria-label="Filtrar por tipo">
            <Link href="/mercadillo" aria-current={!filtro ? "page" : undefined} scroll={false}>
              Todo <span>{todos.length}</span>
            </Link>
            {categorias.map(([k, n]) => (
              <Link key={k} href={`/mercadillo?c=${k}`} aria-current={filtro === k ? "page" : undefined} scroll={false}>
                {CATEGORIA[k]} <span>{n}</span>
              </Link>
            ))}
          </nav>
          {plazo.abierto && sorteos > 0 && (
            <p className="mc-leyenda">
              <span className="mc-punto mc-p-sorteo" aria-hidden /> Rosa: lo quiere más gente de la que cabe y, si sigue así al cerrar, se sorteará.
            </p>
          )}
          <ul className="mc-lotes">
            {lotes.map((a) => (
              <li key={a.id} id={a.codigo}>
                <Lote a={a} identificado={u?.name ?? null} plazo={{ abierto: plazo.abierto, cerrado: plazo.cerrado, cierre }} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
