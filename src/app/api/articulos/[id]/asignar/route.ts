import { manejar, apiUsuario } from "@/lib/sesion";
import { asignar, sortear } from "@/lib/mercadillo";

// Sin peticionId: reparto del artículo (sorteo si hay más peticiones que unidades). Con peticionId: asignación manual.
export const POST = manejar(async (req, { params }) => {
  const u = await apiUsuario("responsable");
  const { id } = await params;
  const { peticionId } = await req.json().catch(() => ({}));
  const r = peticionId ? await asignar(u, id, String(peticionId)) : await sortear(id, u.id);
  return Response.json({ ok: true, ...r });
});
