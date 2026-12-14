import type { ArticuloPublico } from "@/lib/catalogo";

import { CATEGORIA } from "@/lib/textos";

export default function Foto({ a, grande, indice = 0 }: { a: Pick<ArticuloPublico, "fotos" | "nombre" | "codigo"> & { categoria?: ArticuloPublico["categoria"] }; grande?: boolean; indice?: number }) {
  const id = a.fotos[indice];
  return id ? (
    <img src={`/api/fotos/${id}${grande ? "" : "?mini"}`} alt={`Foto de ${a.nombre}`} loading={grande ? "eager" : "lazy"} decoding="async" />
  ) : (
    // Sin foto: un hueco con el tipo de mueble, como una etiqueta de caja.
    <span className="mc-sinfoto" role="img" aria-label={`${a.nombre}, sin foto`}>
      <b aria-hidden>{a.categoria ? CATEGORIA[a.categoria] : a.codigo}</b>
      <span aria-hidden>Todavía sin foto</span>
    </span>
  );
}
