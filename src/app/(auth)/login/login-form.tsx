"use client";
import { useState } from "react";
import { Eye, EyeOff, LogIn, AlertCircle } from "lucide-react";
import { apiFetch, Button } from "@/components/client";

export function LoginForm({ next, expired }: { next?: string; expired?: boolean }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(expired ? "Tu sesión expiró. Ingresa nuevamente." : null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const r = await apiFetch<{ mustChangePassword: boolean }>("/api/auth/login", { body: { username, password, remember } });
      const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
      window.location.href = r.mustChangePassword ? "/cambiar-contrasena" : safeNext;
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <div className="animate-fade-up">
      <h1 className="text-[26px] font-semibold tracking-tight text-ink">Bienvenido</h1>
      <p className="mt-1.5 text-sm text-ink-soft">Ingresa con tu usuario corporativo para registrar tu jornada.</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 ring-1 ring-rose-100" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}
        <label className="block">
          <span className="label">Usuario o correo</span>
          <input className="input h-12" autoComplete="username" autoCapitalize="none" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="nombre.apellido" />
        </label>
        <label className="block">
          <span className="label">Contraseña</span>
          <div className="relative">
            <input className="input h-12 pr-11" type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••••" />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-ink-faint hover:text-ink" aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}>
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </label>
        <div className="flex items-center justify-between pt-1">
          <label className="flex items-center gap-2 text-sm text-ink-soft">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand focus:ring-brand-500" />
            Mantener sesión en este dispositivo
          </label>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={loading} icon={LogIn}>
          Ingresar
        </Button>
        <div className="pt-2 text-center">
          <a href="/recuperar" className="text-sm font-medium text-brand hover:text-brand-700">
            ¿Olvidaste tu contraseña?
          </a>
        </div>
      </form>
    </div>
  );
}
