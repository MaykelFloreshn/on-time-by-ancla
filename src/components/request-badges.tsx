import { Badge, type Tone } from "./ui";
export const REQ_STATUS: Record<string, [string, Tone]> = { PENDING: ["Pendiente", "amber"], APPROVED: ["Aprobada", "green"], REJECTED: ["Rechazada", "red"], CANCELLED: ["Cancelada", "slate"] };
export const LEVEL: Record<string, string> = { SUPERVISOR: "Supervisor", HR: "RR. HH.", MANAGEMENT: "Gerencia" };
export function StatusBadge({ status }: { status: string }) {
  const [l, t] = REQ_STATUS[status] ?? [status, "slate"];
  return <Badge tone={t} dot>{l}</Badge>;
}
export function Steps({ steps }: { steps: { id: string; level: string; decision: string; by: string | null; comment: string | null }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {steps.map((s, i) => (
        <span key={s.id} className="inline-flex items-center gap-1.5 text-xs" title={s.comment ?? ""}>
          {i > 0 && <span className="text-ink-faint">→</span>}
          <span className={s.decision === "APPROVED" ? "text-emerald-700" : s.decision === "REJECTED" ? "text-rose-600" : s.decision === "SKIPPED" ? "text-ink-faint line-through" : "text-amber-700"}>
            {LEVEL[s.level]}{s.by ? ` (${s.by})` : ""}
          </span>
        </span>
      ))}
    </div>
  );
}
