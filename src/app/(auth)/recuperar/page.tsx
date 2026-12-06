"use client";
import { useState } from "react";
import { ArrowLeft, Mail } from "lucide-react";
import { apiFetch, Button } from "@/components/client";

export default function Page() {
  const [identifier, setIdentifier] = useState("");
  const [state, setState] = useState<"idle" | "sent" | "no-email">("idle");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const r = await apiFetch<{ emailEnabled: boolean }>("/api/auth/forgot", { body: { identifier } });
      setState(r.emailEnabled ? "sent" : "no-email");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="animate-fade-up">
      <a href="/login" className="mb-8 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Volver
      </a>
      <h1 className="text-[26px] font-semibold tracking-tight">Recuperar contraseña</h1>
      {state === "idle" && (
        <>
          <p className="mt-1.5 text-sm text-ink-soft">Ingresa tu usuario o correo. Si la cuenta existe, recibirás un enlace para crear una nueva contraseña.</p>
          <form onSubmit={submit} className="mt-8 space-y-4">
            {error && <div className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
            <label className="block">
              <span className="label">Usuario o correo</span>
              <input className="input h-12" required value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoCapitalize="none" />
            </label>
            <Button type="submit" size="lg" className="w-full" loading={loading} icon={Mail}>
              Enviar enlace
            </Button>
          </form>
        </>
      )}
      {state === "sent" && <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">Si la cuenta existe, enviamos un enlace a tu correo registrado. Revisa tu bandeja de entrada (válido por 60 minutos).</p>}
      {state === "no-email" && (
        <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          El envío de correos aún no está configurado en la plataforma. Solicita a Recursos Humanos el restablecimiento administrativo de tu contraseña.
        </p>
      )}
    </div>
  );
}
