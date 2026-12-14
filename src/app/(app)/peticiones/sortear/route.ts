import { apiUsuario, manejar } from "@/lib/sesion";
import { sortearTodo } from "@/lib/mercadillo";

export const POST = manejar(async () => {
  const u = await apiUsuario("responsable");
  await sortearTodo(u.id);
  return new Response(null, { status: 303, headers: { location: "/peticiones" } });
});
