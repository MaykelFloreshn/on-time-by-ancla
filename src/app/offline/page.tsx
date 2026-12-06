import { WifiOff } from "lucide-react";
export const metadata = { title: "Sin conexión" };
export default function Offline() {
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas p-6 text-center">
      <div className="max-w-sm">
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-white shadow-card"><WifiOff className="h-6 w-6 text-ink-soft" /></div>
        <h1 className="text-xl font-semibold">Sin conexión</h1>
        <p className="mt-2 text-sm text-ink-soft">ON TIME necesita internet para registrar tus marcaciones con la hora oficial del servidor. Ninguna marcación se guarda sin conexión.</p>
        <a href="/" className="mt-6 inline-flex h-11 items-center rounded-xl bg-brand px-5 text-sm font-medium text-white">Reintentar</a>
      </div>
    </div>
  );
}
