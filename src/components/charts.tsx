"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend, Cell } from "recharts";

/* Paleta validada (ver skill dataviz): Presencial / Remoto / Externo. Serie única: azul. */
export const MODE_COLORS = { PRESENCIAL: "#2F6BB0", REMOTO: "#1F9E89", EXTERNO: "#C77A14" } as const;
const SINGLE = "#2F6BB0";
const AXIS = { fontSize: 11, fill: "#697586" };
const GRID = "#EEF1F4";
const tooltipStyle = { borderRadius: 12, border: "none", boxShadow: "0 12px 32px -8px rgba(18,29,37,.18)", fontSize: 12, color: "#121D25" };

const short = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("es-HN", { day: "numeric", month: "short" });

export function TrendChart({ data }: { data: { date: string; days: number; late: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="date" tickFormatter={short} tick={AXIS} axisLine={false} tickLine={false} minTickGap={24} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(l) => short(String(l))} cursor={{ stroke: "#AFC5DC", strokeWidth: 1 }} />
        <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: "#121D25" }} />
        <Line type="monotone" dataKey="days" name="Jornadas registradas" stroke={SINGLE} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} />
        <Line type="monotone" dataKey="late" name="Con tardanza" stroke="#C77A14" strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function PunctualityChart({ data }: { data: { week: string; pct: number | null; total: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barCategoryGap="28%">
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="week" tickFormatter={(w) => "Sem. " + short(w)} tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis domain={[0, 100]} tickFormatter={(v) => v + "%"} tick={AXIS} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(l) => "Semana del " + short(String(l))} formatter={(v, _n, p) => [v == null ? "Sin datos" : `${v}% puntual (${(p.payload as { total: number }).total} jornadas)`, "Puntualidad"]} cursor={{ fill: "rgba(47,107,176,0.06)" }} />
        <Bar dataKey="pct" name="Puntualidad" fill={SINGLE} radius={[4, 4, 0, 0]} maxBarSize={36} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ModesChart({ data }: { data: { mode: keyof typeof MODE_COLORS; n: number }[] }) {
  const total = data.reduce((s, d) => s + d.n, 0) || 1;
  const L = { PRESENCIAL: "Presencial", REMOTO: "Remoto", EXTERNO: "Externo" };
  return (
    <div className="space-y-4">
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-slate-100">
        {data.filter((d) => d.n).map((d) => <div key={d.mode} title={`${L[d.mode]}: ${d.n}`} style={{ width: `${(d.n / total) * 100}%`, background: MODE_COLORS[d.mode] }} />)}
      </div>
      <ul className="space-y-2.5">
        {data.map((d) => (
          <li key={d.mode} className="flex items-center gap-3 text-sm">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: MODE_COLORS[d.mode] }} />
            <span className="flex-1">{L[d.mode]}</span>
            <span className="font-semibold tabular-nums">{d.n}</span>
            <span className="w-12 text-right text-ink-soft tabular-nums">{Math.round((d.n / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HBarChart({ data, dataKey, nameKey, unit }: { data: Record<string, string | number>[]; dataKey: string; nameKey: string; unit?: string }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(160, data.length * 38)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 64, left: 4, bottom: 0 }} barCategoryGap="30%">
        <CartesianGrid stroke={GRID} horizontal={false} />
        <XAxis type="number" tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey={nameKey} tick={{ ...AXIS, fill: "#121D25" }} axisLine={false} tickLine={false} width={150} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v}${unit ?? ""}`, ""]} cursor={{ fill: "rgba(47,107,176,0.06)" }} />
        <Bar dataKey={dataKey} fill={SINGLE} radius={[0, 4, 4, 0]} maxBarSize={20} label={{ position: "right", fontSize: 11, fill: "#121D25", formatter: (v: unknown) => `${v}${unit ?? ""}` }}>
          {data.map((_, i) => <Cell key={i} fill={SINGLE} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
