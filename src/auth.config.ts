import type { NextAuthConfig } from "next-auth";

// Rutas abiertas sin sesión. El mercadillo es público; /a/ y /api/fotos comprueban en la página
// que solo se vea lo que está en el mercadillo. El resto de la web exige sesión.
const PUBLICAS = ["/entrar", "/acceso", "/equipo", "/api/auth", "/api/cron", "/mercadillo", "/mis-peticiones", "/a", "/api/fotos"];

// Configuración sin base de datos, válida para el middleware.
export const authConfig = {
  pages: { signIn: "/entrar" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 90 },
  providers: [],
  callbacks: {
    authorized({ auth, request }) {
      const p = request.nextUrl.pathname;
      if (PUBLICAS.some((r) => p === r || p.startsWith(r + "/"))) return true;
      return !!auth?.user;
    },
  },
} satisfies NextAuthConfig;
