"use client";
import { useState } from "react";
import { KeyRound } from "lucide-react";
import { apiFetch, Button, useToast } from "./client";

export function ChangePasswordForm({ redirectTo }: { redirectTo?: string }) {
  const toast = useToast();
  const [cur, setCur] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw !== pw2) return setError("Las contraseñas no coinciden");
    setLoading(true);
    setError(null);
    try {
      await apiFetch("/api/auth/change-password", { body: { currentPassword: cur, newPassword: pw } });
      toast({ tone: "success", title: "Contraseña actualizada", text: "Se cerraron tus otras sesiones abiertas." });
      setCur(""); setPw(""); setPw2("");
      if (redirectTo) window.location.href = redirectTo;
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <div className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      <label className="block"><span className="label">Contraseña actual</span><input className="input" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required /></label>
      <label className="block"><span className="label">Nueva contraseña</span><input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required /><span className="mt-1 block text-xs text-ink-faint">Mínimo 10 caracteres, con letras y números.</span></label>
      <label className="block"><span className="label">Confirmar nueva contraseña</span><input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></label>
      <Button type="submit" loading={loading} icon={KeyRound}>Guardar contraseña</Button>
    </form>
  );
}
