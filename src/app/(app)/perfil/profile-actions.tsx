"use client";
import { useRouter } from "next/navigation";
import { Camera, MapPin, MapPinOff, LogOut, Monitor, Smartphone } from "lucide-react";
import { apiFetch, Button, useAction } from "@/components/client";

export function ProfileActions({ hasConsent }: { hasConsent: boolean }) {
  const router = useRouter();
  const { run, loading } = useAction();
  return (
    <div className="mt-5 flex flex-col gap-2">
      <label className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-white text-sm font-medium shadow-sm ring-1 ring-inset ring-slate-200 hover:bg-slate-50">
        <Camera className="h-4 w-4" /> Cambiar fotografía
        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const fd = new FormData();
          fd.append("file", file);
          if (await run(() => apiFetch("/api/me/photo", { form: fd }), "Fotografía actualizada")) router.refresh();
        }} />
      </label>
      <Button variant="secondary" loading={loading} icon={hasConsent ? MapPinOff : MapPin} onClick={async () => { if (await run(() => apiFetch("/api/me/consent", { body: { consent: !hasConsent } }), hasConsent ? "Consentimiento revocado" : "Consentimiento otorgado")) router.refresh(); }}>
        {hasConsent ? "Revocar consentimiento de ubicación" : "Otorgar consentimiento de ubicación"}
      </Button>
    </div>
  );
}

export function SessionList({ sessions, current }: { sessions: { id: string; userAgent: string | null; ip: string | null; lastSeenAt: string; persistent: boolean }[]; current: string }) {
  const router = useRouter();
  const { run } = useAction();
  const device = (ua: string | null) => (ua ? (/Mobile|Android|iPhone/i.test(ua) ? "Teléfono" : "Computadora") + " · " + (ua.match(/(Chrome|Firefox|Safari|Edg)\/[\d.]+/)?.[1] ?? "Navegador") : "Dispositivo");
  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {sessions.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-6 py-3 text-sm">
            {/Mobile|Android|iPhone/i.test(s.userAgent ?? "") ? <Smartphone className="h-4 w-4 text-ink-soft" /> : <Monitor className="h-4 w-4 text-ink-soft" />}
            <div className="flex-1">
              <div className="font-medium">{device(s.userAgent)} {s.id === current && <span className="ml-1 text-xs font-normal text-emerald-600">· Esta sesión</span>}</div>
              <div className="text-xs text-ink-soft">IP {s.ip ?? "—"} · último uso {new Date(s.lastSeenAt).toLocaleString("es-HN", { timeZone: "America/Tegucigalpa" })}{s.persistent ? " · recordada" : ""}</div>
            </div>
            {s.id !== current && <Button size="sm" variant="ghost" onClick={async () => { if (await run(() => apiFetch("/api/auth/sessions", { body: { sessionId: s.id } }), "Sesión cerrada")) router.refresh(); }}>Cerrar</Button>}
          </li>
        ))}
      </ul>
      {sessions.length > 1 && <div className="px-6 py-4"><Button size="sm" variant="secondary" icon={LogOut} onClick={async () => { if (await run(() => apiFetch("/api/auth/sessions", { body: { allOthers: true } }), "Otras sesiones cerradas")) router.refresh(); }}>Cerrar las demás sesiones</Button></div>}
    </div>
  );
}
