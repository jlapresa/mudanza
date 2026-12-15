import type { Metadata, Viewport } from "next";
import "./globals.css";
import EstadoCola from "@/components/EstadoCola";

export const metadata: Metadata = {
  title: "Mudanza Quum",
  description: "Inventario y destino de los muebles de la oficina",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icono.svg" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1634ef" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        {children}
        <EstadoCola />
      </body>
    </html>
  );
}
