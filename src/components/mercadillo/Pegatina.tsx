import type { Pegatina as Tipo } from "@/lib/catalogo";

// La pegatina redonda de color, como las que se pegan en los muebles en una mudanza.
// Amarilla: libre o con una petición. Rosa: más peticiones que unidades, se sortea. Verde: es tuyo.
export default function Pegatina({ tipo, interesados, grande, className = "" }: { tipo: Tipo; interesados: number; grande?: boolean; className?: string }) {
  const contenido =
    tipo === "tuyo" ? { n: null, t: "Tuyo" }
    : tipo === "repartido" ? { n: null, t: "Repartido" }
    : tipo === "libre" ? { n: null, t: "Libre" }
    : { n: interesados, t: interesados === 1 ? "lo quiere" : "lo quieren" };
  const leer =
    tipo === "tuyo" ? "Es tuyo"
    : tipo === "repartido" ? "Ya está repartido"
    : tipo === "libre" ? "Nadie lo ha pedido todavía"
    : `${interesados} ${interesados === 1 ? "persona lo quiere" : "personas lo quieren"}${tipo === "sorteo" ? ", se sorteará" : ""}`;
  return (
    <span className={`mc-pegatina mc-p-${tipo}${grande ? " mc-pegatina-grande" : ""} ${className}`} role="img" aria-label={leer}>
      {contenido.n !== null && <b aria-hidden>{contenido.n}</b>}
      <span aria-hidden>{contenido.t}</span>
      {tipo === "sorteo" && <i aria-hidden>sorteo</i>}
    </span>
  );
}
