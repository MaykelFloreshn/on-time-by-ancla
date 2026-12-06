import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/client";
import { SWRegister } from "@/components/sw-register";

export const metadata: Metadata = {
  title: { default: "ON TIME by Ancla", template: "%s · ON TIME by Ancla" },
  description: "Sistema integral de asistencia y control de jornadas laborales de Ancla Latinoamérica.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/favicon.png", apple: "/icons/icon-192.png" },
  appleWebApp: { capable: true, title: "ON TIME", statusBarStyle: "black-translucent" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#121D25", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-HN">
      <body>
        <ToastProvider>{children}</ToastProvider>
        <SWRegister />
      </body>
    </html>
  );
}
