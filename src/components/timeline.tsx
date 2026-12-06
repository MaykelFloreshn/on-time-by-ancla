import clsx from "clsx";
import { LogIn, LogOut, Utensils, UtensilsCrossed, DoorOpen, DoorClosed, PencilLine } from "lucide-react";
import { fmtTime } from "@/lib/time";
import { EVENT_LABEL } from "@/lib/attendance/calc";
import type { EventType } from "@/db/schema";

const ICON = { CLOCK_IN: LogIn, CLOCK_OUT: LogOut, LUNCH_START: Utensils, LUNCH_END: UtensilsCrossed, BREAK_START: DoorOpen, BREAK_END: DoorClosed } as const;
const TONE: Record<EventType, string> = {
  CLOCK_IN: "bg-emerald-50 text-emerald-600",
  CLOCK_OUT: "bg-brand-50 text-brand",
  LUNCH_START: "bg-amber-50 text-amber-600",
  LUNCH_END: "bg-amber-50 text-amber-600",
  BREAK_START: "bg-sky-50 text-sky-600",
  BREAK_END: "bg-sky-50 text-sky-600",
};

export function Timeline({ events }: { events: { id: string; type: EventType; occurredAt: Date | string; source?: string; voidedAt?: Date | string | null; voidReason?: string | null; notes?: string | null }[] }) {
  return (
    <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[17px] before:top-2 before:w-px before:bg-slate-200">
      {events.map((e) => {
        const Icon = ICON[e.type];
        return (
          <li key={e.id} className={clsx("relative flex items-start gap-3", e.voidedAt && "opacity-50")}>
            <div className={clsx("relative z-10 grid h-9 w-9 shrink-0 place-items-center rounded-xl ring-4 ring-white", TONE[e.type])}>
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1 pt-1">
              <div className="flex items-center justify-between gap-2">
                <span className={clsx("text-sm font-medium", e.voidedAt && "line-through")}>{EVENT_LABEL[e.type]}</span>
                <span className="text-sm font-semibold tabular-nums">{fmtTime(e.occurredAt)}</span>
              </div>
              {e.source === "ADMIN_CORRECTION" && (
                <div className="mt-0.5 flex items-center gap-1 text-xs text-violet-600"><PencilLine className="h-3 w-3" /> {e.notes ?? "Corrección administrativa"}</div>
              )}
              {e.voidedAt && <div className="mt-0.5 text-xs text-rose-600">Anulado: {e.voidReason}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
