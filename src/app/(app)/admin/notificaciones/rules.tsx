"use client";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { apiFetch, useAction } from "@/components/client";
import { Card } from "@/components/ui";

type Rule = { type: string; name: string; enabled: boolean; inApp: boolean; email: boolean; notifyEmployee: boolean; notifySupervisor: boolean; recipientRoles: string[]; thresholdMinutes: number | null; sendTime: string | null };
const ROLES = [["GERENCIA", "Gerencia"], ["RRHH", "RR. HH."], ["SUPERADMIN", "Superadmin"]];
const THRESHOLD: Record<string, string> = { ENTRY_PENDING: "min después de la hora de entrada", LUNCH_NEAR: "min antes de exceder", DAY_UNCLOSED: "min después de la hora de salida" };

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={clsx("relative h-6 w-11 shrink-0 rounded-full transition", on ? "bg-brand" : "bg-slate-200")}>
      <span className={clsx("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition", on ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

export function RulesEditor({ rules }: { rules: Rule[] }) {
  const router = useRouter();
  const { run } = useAction();
  const save = async (type: string, patch: Partial<Rule>) => { if (await run(() => apiFetch("/api/admin/notification-rules", { method: "PATCH", body: { type, ...patch } }), "Regla actualizada")) router.refresh(); };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {rules.map((r) => (
        <Card key={r.type} className={clsx("p-5", !r.enabled && "opacity-70")}>
          <div className="flex items-start justify-between gap-3">
            <div><div className="font-semibold">{r.name}</div><div className="font-mono text-[11px] text-ink-faint">{r.type}</div></div>
            <Toggle on={r.enabled} onChange={(v) => save(r.type, { enabled: v })} label="Activa" />
          </div>
          <div className="mt-4 grid gap-3 text-sm">
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <label className="flex items-center gap-2"><input type="checkbox" className="rounded text-brand" checked={r.inApp} onChange={(e) => save(r.type, { inApp: e.target.checked })} /> Interna</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="rounded text-brand" checked={r.email} onChange={(e) => save(r.type, { email: e.target.checked })} /> Correo</label>
            </div>
            <div>
              <div className="mb-1.5 text-xs font-medium text-ink-soft">Destinatarios</div>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                <label className="flex items-center gap-2"><input type="checkbox" className="rounded text-brand" checked={r.notifyEmployee} onChange={(e) => save(r.type, { notifyEmployee: e.target.checked })} /> Colaborador</label>
                <label className="flex items-center gap-2"><input type="checkbox" className="rounded text-brand" checked={r.notifySupervisor} onChange={(e) => save(r.type, { notifySupervisor: e.target.checked })} /> Supervisor</label>
                {ROLES.map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" className="rounded text-brand" checked={r.recipientRoles.includes(k)} onChange={(e) => save(r.type, { recipientRoles: e.target.checked ? [...r.recipientRoles, k] : r.recipientRoles.filter((x) => x !== k) })} /> {l}</label>)}
              </div>
            </div>
            {THRESHOLD[r.type] && <label className="flex items-center gap-2"><input type="number" min={0} max={720} className="input h-9 w-24" defaultValue={r.thresholdMinutes ?? ""} onBlur={(e) => save(r.type, { thresholdMinutes: e.target.value === "" ? null : Number(e.target.value) })} /><span className="text-ink-soft">{THRESHOLD[r.type]}</span></label>}
            {r.type === "DAILY_SUMMARY" && <label className="flex items-center gap-2"><span className="text-ink-soft">Enviar a las</span><input type="time" className="input h-9 w-32" defaultValue={r.sendTime ?? "18:00"} onBlur={(e) => save(r.type, { sendTime: e.target.value || null })} /></label>}
          </div>
        </Card>
      ))}
    </div>
  );
}
