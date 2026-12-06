"use client";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { CheckCheck, Bell, Coffee, Clock, AlertTriangle, Inbox, FileBarChart } from "lucide-react";
import { apiFetch, Button, useAction } from "@/components/client";

type N = { id: string; type: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string; emailStatus: string | null };
const ICON: Record<string, typeof Bell> = { LUNCH_NEAR: Coffee, LUNCH_EXCEEDED: Coffee, LATE: Clock, ENTRY_PENDING: Clock, DAY_UNCLOSED: Clock, INCIDENT_NEW: AlertTriangle, REQUEST_PENDING: Inbox, REQUEST_APPROVED: Inbox, REQUEST_REJECTED: Inbox, DAILY_SUMMARY: FileBarChart };

export function NotificationList({ items }: { items: N[] }) {
  const router = useRouter();
  const { run, loading } = useAction();
  const unread = items.filter((i) => !i.readAt).length;
  const open = async (n: N) => {
    if (!n.readAt) await apiFetch("/api/notifications/read", { body: { ids: [n.id] } }).catch(() => {});
    if (n.link) window.location.href = n.link;
    else router.refresh();
  };
  return (
    <div>
      <div className="flex items-center justify-between px-6 py-4">
        <span className="text-sm text-ink-soft">{unread} sin leer</span>
        {unread > 0 && <Button size="sm" variant="secondary" icon={CheckCheck} loading={loading} onClick={async () => { if (await run(() => apiFetch("/api/notifications/read", { body: { all: true } }))) router.refresh(); }}>Marcar todas como leídas</Button>}
      </div>
      <ul className="divide-y divide-slate-100 border-t border-slate-100">
        {items.map((n) => {
          const I = ICON[n.type] ?? Bell;
          return (
            <li key={n.id}>
              <button onClick={() => open(n)} className={clsx("flex w-full items-start gap-3 px-6 py-4 text-left transition hover:bg-slate-50", !n.readAt && "bg-brand-50/40")}>
                <div className={clsx("grid h-9 w-9 shrink-0 place-items-center rounded-xl", n.readAt ? "bg-slate-100 text-ink-soft" : "bg-brand text-white")}><I className="h-4 w-4" /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className={clsx("text-sm", !n.readAt && "font-semibold")}>{n.title}</span>
                    <span className="shrink-0 text-xs text-ink-faint">{new Date(n.createdAt).toLocaleString("es-HN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Tegucigalpa" })}</span>
                  </div>
                  <p className="mt-0.5 whitespace-pre-line text-sm text-ink-soft">{n.body}</p>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
