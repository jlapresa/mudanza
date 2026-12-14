"use client";
import { useState } from "react";
import Foto from "./Foto";
import type { ArticuloPublico } from "@/lib/catalogo";

export default function Galeria({ fotos, nombre, codigo, categoria }: { fotos: string[]; nombre: string; codigo: string; categoria?: ArticuloPublico["categoria"] }) {
  const [i, setI] = useState(0);
  return (
    <div className="mc-galeria">
      <div className="mc-foto mc-foto-grande">
        <Foto a={{ fotos, nombre, codigo, categoria }} grande indice={i} />
      </div>
      {fotos.length > 1 && (
        <div className="mc-miniaturas" role="group" aria-label="Fotos">
          {fotos.map((f, n) => (
            <button key={f} type="button" onClick={() => setI(n)} aria-pressed={n === i} aria-label={`Foto ${n + 1} de ${fotos.length}`}>
              <img src={`/api/fotos/${f}?mini`} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
