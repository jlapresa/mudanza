import Link from "next/link";
import { db } from "@/lib/db";
import { exigirResponsablePagina } from "@/lib/sesion";
import { plazoMercadillo } from "@/lib/ajustes";
import { enMercadillo } from "@/lib/mercadillo";
import { fecha } from "@/lib/textos";
import Accion from "@/components/Accion";

export default async function Peticiones() {
  await exigirResponsablePagina();
  const plazo = await plazoMercadillo();
  const articulos = await db.articulo.findMany({
    where: { OR: [enMercadillo, { peticiones: { some: {} } }] },
    orderBy: { codigo: "asc" },
    include: {
      peticiones: { orderBy: { creadaEn: "asc" }, include: { usuario: true } },
      eventos: { where: { tipo: "asignacion", campo: { in: ["sorteo", "reparto"] } }, orderBy: { creadoEn: "desc" } },
    },
  });
  const conAbiertas = articulos.filter((a) => a.peticiones.some((p) => p.estado === "abierta"));
  const repartidos = articulos.filter((a) => a.eventos.length);
  const asignadas = articulos.flatMap((a) => a.peticiones.filter((p) => p.estado === "asignada").map((p) => ({ a, p })));
  const sinPedir = plazo.cerrado
    ? articulos.filter((a) => a.decision === "no_llevar" && a.salida === "ofrecer_equipo" && !a.peticiones.some((p) => ["abierta", "asignada", "recogida"].includes(p.estado)))
    : [];
  const demanda = (a: (typeof articulos)[number]) => a.peticiones.filter((p) => p.estado === "abierta").reduce((s, p) => s + p.cantidad, 0);
  return (
    <>
      <h1>Peticiones del equipo</h1>
      <p className="sutil">
        Regla de Quum: mientras el mercadillo está abierto no se asigna nada. Al cerrar ({fecha(plazo.cierre, true)}), los artículos con más
        peticiones que unidades se sortean y el resto se reparte entre quienes lo pidieron. Lo hace sola una tarea programada el viernes 18 entre las 17:00 y las 18:00, y si no, la tarea diaria de la mañana siguiente.
      </p>
      {plazo.cerrado && conAbiertas.length > 0 && (
        <form action="/peticiones/sortear" method="post" style={{ margin: "12px 0" }}>
          <button className="primario">Hacer el sorteo ahora</button>
        </form>
      )}

      <h2>{plazo.cerrado ? "Pendientes de sorteo" : "Pedidos hasta ahora"} ({conAbiertas.length})</h2>
      {!conAbiertas.length && <p className="sutil">No hay peticiones abiertas.</p>}
      {conAbiertas.map((a) => {
        const abiertas = a.peticiones.filter((p) => p.estado === "abierta");
        return (
          <section key={a.id} className="tarjeta" style={{ padding: 12, marginBottom: 12 }}>
            <div className="fila" style={{ justifyContent: "space-between" }}>
              <Link href={`/a/${a.codigo}`}><b>{a.nombre}</b></Link>
              <span className="sutil">{a.codigo} · {a.cantidad} {a.cantidad === 1 ? "ud." : "uds."}</span>
            </div>
            <p className="sutil" style={{ margin: "4px 0" }}>
              {demanda(a) > a.cantidad ? `Se sortea: piden ${demanda(a)} y hay ${a.cantidad}.` : "Hay para todos: no hace falta sorteo."}
            </p>
            <ul>
              {abiertas.map((p) => (
                <li key={p.id} style={{ margin: "6px 0" }}>
                  {p.usuario.nombre} ({p.usuario.email}) · {p.cantidad} · {fecha(p.creadaEn, true)}
                  {p.comentario && <span className="sutil"> · «{p.comentario}»</span>}
                </li>
              ))}
            </ul>
            {plazo.cerrado && <Accion url={`/api/articulos/${a.id}/asignar`} texto="Sortear este artículo" clase="primario" />}
          </section>
        );
      })}

      {repartidos.length > 0 && (
        <>
          <h2>Resultados ({repartidos.length})</h2>
          <ul className="lista">
            {repartidos.map((a) => (
              <li key={a.id}>
                <Link href={`/a/${a.codigo}`}><b>{a.nombre}</b></Link> <span className="sutil">{a.codigo}</span>
                <br />
                <span className="sutil">{a.eventos[0].valorNuevo} · {fecha(a.eventos[0].creadoEn, true)}</span>
                {plazo.cerrado && a.peticiones.some((p) => p.estado === "rechazada") && (
                  <div className="fila" style={{ marginTop: 6 }}>
                    {a.peticiones.filter((p) => p.estado === "rechazada").map((p) => (
                      <Accion key={p.id} url={`/api/articulos/${a.id}/asignar`} json={{ peticionId: p.id }} texto={`Dárselo a ${p.usuario.nombre}`} />
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>Asignadas, por recoger ({asignadas.length})</h2>
      <ul className="lista">
        {asignadas.map(({ a, p }) => (
          <li key={p.id} className="fila" style={{ justifyContent: "space-between" }}>
            <span><Link href={`/a/${a.codigo}`}>{a.nombre}</Link> · {p.usuario.nombre} · {p.cantidad} · antes del {fecha(p.recogidaLimite)}</span>
            <Accion url={`/api/peticiones/${p.id}/recogida`} texto="Recogido" />
          </li>
        ))}
      </ul>

      {plazo.cerrado && (
        <>
          <h2>Nadie lo pidió ({sinPedir.length})</h2>
          <p className="sutil">Elige otra salida para estos artículos: donar, vender o reciclar.</p>
          <ul className="lista">
            {sinPedir.map((a) => <li key={a.id}><Link href={`/a/${a.codigo}`}>{a.codigo} · {a.nombre}</Link></li>)}
          </ul>
        </>
      )}
      <p className="sutil" style={{ marginTop: 24 }}>Esta página es privada. El mercadillo público está en <Link href="/mercadillo">/mercadillo</Link>.</p>
    </>
  );
}
