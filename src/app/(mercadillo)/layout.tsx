import Link from "next/link";
import { Archivo } from "next/font/google";
import { usuarioActual, puedeEditar } from "@/lib/sesion";
import { db } from "@/lib/db";
import "./mercadillo.css";

// Archivo con su eje de anchura: expandida para titulares, estrecha para los códigos de las etiquetas.
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--f-archivo", display: "swap" });

// Parte pública: el mercadillo y las peticiones de cada persona. No exige sesión.
export default async function LayoutMercadillo({ children }: { children: React.ReactNode }) {
  const u = await usuarioActual();
  const pendientes = u ? await db.peticion.count({ where: { usuarioId: u.id, estado: { in: ["abierta", "asignada"] } } }) : 0;
  return (
    <div className={`mc ${archivo.variable}`}>
      <header className="mc-barra">
        <div className="mc-ancho mc-barra-in">
          <Link href="/mercadillo" className="mc-marca">Mercadillo <span>Quum</span></Link>
          <nav aria-label="Mercadillo" className="mc-nav">
            {puedeEditar(u) && <Link href="/">Inventario</Link>}
            <Link href="/mis-peticiones">
              Mis peticiones{pendientes > 0 && <b className="mc-cuenta" aria-label={`, ${pendientes} en curso`}>{pendientes}</b>}
            </Link>
          </nav>
        </div>
      </header>
      <main className="mc-ancho mc-main">{children}</main>
      <footer className="mc-ancho mc-pie">
        <p>Muebles y objetos de la oficina de Quum que no se vienen a la oficina nueva. Solo para el equipo.</p>
      </footer>
    </div>
  );
}
