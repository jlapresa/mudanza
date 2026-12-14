"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { pedirArticulo, retirarPeticion } from "@/app/(mercadillo)/acciones";
import Copiar from "@/components/Copiar";

type Props = {
  articulo: { id: string; nombre: string; codigo: string; libres: number; sala: string };
  mia: { id: string; estado: string; cantidad: number } | null;
  /** Nombre de quien ha entrado, o null si es una visita sin identificar. */
  identificado: string | null;
  abierto: boolean;
  cerrado: boolean;
  cierre: string;
};

// Botón «Lo quiero» con su ventana de petición. La ventana sigue montada aunque la tarjeta cambie
// de estado al refrescarse, para poder enseñar la confirmación.
export default function Pedir({ articulo, mia, identificado, abierto, cerrado, cierre }: Props) {
  const router = useRouter();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [errorRetirar, setErrorRetirar] = useState<string | null>(null);
  const [hecho, setHecho] = useState<{ enlace?: string } | null>(null);

  const abrir = () => {
    setError(null);
    setHecho(null);
    dialogo.current?.showModal();
  };
  const cerrar = () => dialogo.current?.close();

  function enviar(f: FormData) {
    setError(null);
    empezar(async () => {
      const r = await pedirArticulo(articulo.id, {
        cantidad: Number(f.get("cantidad") ?? 1),
        comentario: String(f.get("comentario") ?? ""),
        nombre: String(f.get("nombre") ?? ""),
        email: String(f.get("email") ?? ""),
      }).catch(() => ({ ok: false as const, error: "No hay conexión. Comprueba la red y vuelve a intentarlo." }));
      if (!r.ok) return setError(r.error);
      setHecho({ enlace: r.enlace });
      router.refresh();
    });
  }

  function quitar() {
    if (!mia) return;
    setErrorRetirar(null);
    empezar(async () => {
      const r = await retirarPeticion(mia.id).catch(() => ({ ok: false as const, error: "No hay conexión. Vuelve a intentarlo." }));
      if (!r.ok) return setErrorRetirar(r.error);
      router.refresh();
    });
  }

  let accion: React.ReactNode;
  if (mia && mia.estado !== "abierta") accion = <p className="mc-estado mc-estado-tuyo">Es tuyo. Recógelo en {articulo.sala}.</p>;
  else if (mia)
    accion = (
      <div className="mc-pedido">
        <p className="mc-estado">Lo has pedido{mia.cantidad > 1 ? ` (${mia.cantidad} unidades)` : ""}.</p>
        <button type="button" className="mc-boton mc-boton-texto" onClick={quitar} disabled={pendiente}>
          {pendiente ? "Retirando…" : "Retirar petición"}
        </button>
      </div>
    );
  else if (cerrado) accion = <p className="mc-estado mc-estado-apagado">El plazo ha terminado.</p>;
  else if (!abierto) accion = null;
  else if (articulo.libres <= 0) accion = <p className="mc-estado mc-estado-apagado">Ya está repartido.</p>;
  else
    accion = (
      <button type="button" className="mc-boton" onClick={abrir} aria-haspopup="dialog" aria-label={`Lo quiero: ${articulo.nombre}`}>
        Lo quiero
      </button>
    );

  return (
    <>
      {accion}
      {errorRetirar && <p className="mc-error" role="alert">{errorRetirar}</p>}
      <dialog ref={dialogo} className="mc-dialogo" aria-labelledby={`t-${articulo.id}`} onClose={() => setError(null)}>
        {hecho ? (
          <div className="mc-hecho">
            <span className="mc-pegatina mc-p-uno mc-sello" aria-hidden><span>Pedido</span></span>
            <h2 id={`t-${articulo.id}`}>Lo tienes pedido</h2>
            <p>
              El mercadillo cierra el {cierre}. Si para entonces lo ha pedido más gente de la que cabe, se sortea. Verás el resultado
              en Mis peticiones.
            </p>
            {hecho.enlace && (
              <div className="mc-enlace">
                <p><b>Guarda este enlace.</b> Es tu entrada al mercadillo desde otro móvil u ordenador, y la única forma de recuperar tus peticiones si borras los datos del navegador.</p>
                <code>{hecho.enlace}</code>
                <Copiar texto={hecho.enlace} clase="mc-boton mc-boton-claro" />
              </div>
            )}
            <button type="button" className="mc-boton" onClick={cerrar} autoFocus>Seguir mirando</button>
          </div>
        ) : (
          <form action={enviar}>
            <p className="mc-codigo">{articulo.codigo}</p>
            <h2 id={`t-${articulo.id}`}>{articulo.nombre}</h2>
            {identificado ? (
              <p className="mc-quien">Lo pides como {identificado}.</p>
            ) : (
              <>
                <p className="mc-quien">Solo para el equipo de Quum. Con tu correo te guardamos la petición; no te enviaremos nada.</p>
                <label className="mc-campo">
                  <span>Nombre y apellido</span>
                  <input name="nombre" required minLength={2} maxLength={80} autoComplete="name" />
                </label>
                <label className="mc-campo">
                  <span>Correo de Quum</span>
                  <input name="email" type="email" required autoComplete="email" inputMode="email" placeholder="nombre@quum.com" />
                </label>
              </>
            )}
            {articulo.libres > 1 && (
              <label className="mc-campo">
                <span>Unidades</span>
                <select name="cantidad" defaultValue="1">
                  {Array.from({ length: articulo.libres }, (_, i) => (
                    <option key={i + 1} value={i + 1}>{i + 1} de {articulo.libres}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="mc-campo">
              <span>Comentario para quien organiza (opcional)</span>
              <input name="comentario" maxLength={500} />
            </label>
            {error && <p className="mc-error" role="alert">{error}</p>}
            <div className="mc-botones">
              <button className="mc-boton" disabled={pendiente}>{pendiente ? "Pidiendo…" : "Pedirlo"}</button>
              <button type="button" className="mc-boton mc-boton-texto" onClick={cerrar}>Cancelar</button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
