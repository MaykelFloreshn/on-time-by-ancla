"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";

export function MonthPicker({ month }: { month: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [y, m] = month.split("-").map(Number);
  const go = (delta: number) => {
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    const p = new URLSearchParams(sp.toString());
    p.set("mes", d.toISOString().slice(0, 7));
    router.push(`${path}?${p.toString()}`);
  };
  const label = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("es-HN", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <div className="inline-flex items-center gap-1 rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
      <button onClick={() => go(-1)} className="rounded-lg p-1.5 text-ink-soft hover:bg-slate-100" aria-label="Mes anterior"><ChevronLeft className="h-4 w-4" /></button>
      <span className="min-w-[140px] text-center text-sm font-medium first-letter:uppercase">{label}</span>
      <button onClick={() => go(1)} className="rounded-lg p-1.5 text-ink-soft hover:bg-slate-100" aria-label="Mes siguiente"><ChevronRight className="h-4 w-4" /></button>
    </div>
  );
}
