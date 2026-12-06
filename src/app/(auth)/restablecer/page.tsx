"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { KeyRound } from "lucide-react";
import { apiFetch, Button } from "@/components/client";

function Form() {
  const token = useSearchParams().get("token") ?? "";
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw !== pw2) return setError("Las contraseñas no coinciden");
    setLoading(true);
    setError(null);
    try {
      await apiFetch("/api/auth/reset", { body: { token, password: pw } });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }
  if (done)
    return (
      <div className="animate-fade-up">
        <h1 className="text-[26px] font-semibold">Contraseña actualizada</h1>
        <p className="mt-2 text-sm text-ink-soft">Ya puedes ingresar con tu nueva contraseña.</p>
        <a href="/login" className="mt-6 inline-block font-medium text-brand">Ir a iniciar sesión →</a>
      </div>
    );
  return (
    <form onSubmit={submit} className="animate-fade-up space-y-4">
      <h1 className="text-[26px] font-semibold tracking-tight">Nueva contraseña</h1>
      <p className="text-sm text-ink-soft">Mínimo 10 caracteres, con letras y números.</p>
      {error && <div className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      <input className="input h-12" type="password" placeholder="Nueva contraseña" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
      <input className="input h-12" type="password" placeholder="Confirmar contraseña" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
      <Button type="submit" size="lg" className="w-full" loading={loading} icon={KeyRound} disabled={!token}>
        Guardar contraseña
      </Button>
    </form>
  );
}
export default function Page() {
  return (
    <Suspense>
      <Form />
    </Suspense>
  );
}
