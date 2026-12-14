"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { retirarPeticion } from "@/app/(mercadillo)/acciones";

export default function RetirarPeticion({ id }: { id: string }) {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="mc-boton mc-boton-texto"
        disabled={pendiente}
        onClick={() =>
          empezar(async () => {
            const r = await retirarPeticion(id).catch(() => ({ ok: false as const, error: "No hay conexión. Vuelve a intentarlo." }));
            if (!r.ok) return setError(r.error);
            router.refresh();
          })
        }
      >
        {pendiente ? "Retirando…" : "Retirar petición"}
      </button>
      {error && <p className="mc-error" role="alert">{error}</p>}
    </>
  );
}
