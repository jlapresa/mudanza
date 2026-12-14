"use server";
import { revalidatePath } from "next/cache";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { signIn } from "@/auth";
import { usuarioActual, ErrorApi } from "@/lib/sesion";
import { comprobarPedido, pedir, retirar } from "@/lib/mercadillo";
import { registrarEnMercadillo } from "@/lib/acceso";
import { urlBase } from "@/lib/avisos";

export type Resultado = { ok: true; enlace?: string } | { ok: false; error: string };

function fallo(e: unknown): Resultado {
  if (isRedirectError(e)) throw e;
  if (e instanceof ErrorApi) return { ok: false, error: e.message };
  console.error(e);
  return { ok: false, error: "No se ha podido guardar. Vuelve a intentarlo en un momento." };
}

/**
 * Pedir un artículo. Quien no ha entrado escribe su nombre y su correo de Quum:
 * se le crea una cuenta del equipo y queda dentro en este navegador.
 */
export async function pedirArticulo(articuloId: string, d: { cantidad: number; comentario?: string; nombre?: string; email?: string }): Promise<Resultado> {
  try {
    const cantidad = Number(d.cantidad) || 1;
    const comentario = d.comentario?.trim().slice(0, 500) || null;
    let u = await usuarioActual();
    let enlace: string | undefined;
    await comprobarPedido(articuloId, cantidad, u?.id);
    if (!u) {
      const r = await registrarEnMercadillo(String(d.email ?? ""), String(d.nombre ?? ""));
      if (typeof r === "string") return { ok: false, error: r };
      await signIn("enlace", { token: r.tokenAcceso, redirect: false });
      u = { id: r.id, rol: r.rol, email: r.email, name: r.nombre };
      enlace = `${urlBase()}/acceso/${r.tokenAcceso}`;
    }
    await pedir(u, articuloId, cantidad, comentario);
    revalidatePath("/mercadillo", "layout");
    revalidatePath("/mis-peticiones");
    return { ok: true, enlace };
  } catch (e) {
    return fallo(e);
  }
}

export async function retirarPeticion(peticionId: string): Promise<Resultado> {
  try {
    const u = await usuarioActual();
    if (!u) return { ok: false, error: "Abre el mercadillo con tu enlace personal para retirar la petición." };
    await retirar(u, peticionId);
    revalidatePath("/mercadillo", "layout");
    revalidatePath("/mis-peticiones");
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}
