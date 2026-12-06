"use client";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { RotateCcw } from "lucide-react";

type Opt = { id: string; name: string };
export function Filters({ departments, employees, show = ["range", "dept", "emp", "mode"], extra, defaults = {} }: { departments?: Opt[]; employees?: Opt[]; show?: ("range" | "date" | "dept" | "emp" | "mode")[]; extra?: React.ReactNode; defaults?: { desde?: string; hasta?: string; fecha?: string } }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(sp.toString());
    if (v) p.set(k, v);
    else p.delete(k);
    router.push(`${path}?${p.toString()}`);
  };
  const sel = "input h-9 w-auto min-w-[150px] py-1.5 text-[13px]";
  return (
    <div className="no-print mb-6 flex flex-wrap items-center gap-2 rounded-2xl bg-white p-2.5 shadow-card ring-1 ring-black/[0.03]">
      {show.includes("range") && (
        <>
          <input type="date" className={sel} value={sp.get("desde") ?? defaults.desde ?? ""} onChange={(e) => set("desde", e.target.value)} aria-label="Desde" />
          <span className="text-xs text-ink-faint">a</span>
          <input type="date" className={sel} value={sp.get("hasta") ?? defaults.hasta ?? ""} onChange={(e) => set("hasta", e.target.value)} aria-label="Hasta" />
        </>
      )}
      {show.includes("date") && <input type="date" className={sel} value={sp.get("fecha") ?? defaults.fecha ?? ""} onChange={(e) => set("fecha", e.target.value)} aria-label="Fecha" />}
      {show.includes("dept") && departments && (
        <select className={sel} value={sp.get("depto") ?? ""} onChange={(e) => set("depto", e.target.value)} aria-label="Departamento">
          <option value="">Todos los departamentos</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      )}
      {show.includes("emp") && employees && (
        <select className={sel} value={sp.get("colaborador") ?? ""} onChange={(e) => set("colaborador", e.target.value)} aria-label="Colaborador">
          <option value="">Todos los colaboradores</option>
          {employees.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      )}
      {show.includes("mode") && (
        <select className={sel} value={sp.get("modalidad") ?? ""} onChange={(e) => set("modalidad", e.target.value)} aria-label="Modalidad">
          <option value="">Todas las modalidades</option>
          <option value="PRESENCIAL">Presencial</option>
          <option value="REMOTO">Remoto</option>
          <option value="EXTERNO">Externo</option>
        </select>
      )}
      {extra}
      {sp.toString() && (
        <button onClick={() => router.push(path)} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-[13px] text-ink-soft hover:bg-slate-100">
          <RotateCcw className="h-3.5 w-3.5" /> Limpiar
        </button>
      )}
    </div>
  );
}
