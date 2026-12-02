import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "Asado 2026 · Tecnología y Producción",
  description: "Organización del asado de fin de año del Departamento de Tecnología y Producción",
  robots: { index: false, follow: false },
};

// Aplica el tema guardado (o el del sistema) antes de pintar, sin parpadeo.
const themeScript = `(function(){try{var t=localStorage.getItem('asado.theme');if(!t){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-AR" suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
