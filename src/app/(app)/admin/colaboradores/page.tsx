import clsx from "clsx";
import { and, asc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { Users, Search } from "lucide-react";
import { db } from "@/db";
import { departments, employees, positions, roles, users } from "@/db/schema";
import { pageUser } from "@/lib/page-auth";
import { getScope } from "@/lib/scope";
import { employeeFormOptions } from "@/lib/employee-options";
import { Avatar, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { NewEmployeeButton } from "@/components/employee-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Colaboradores" };
const MODE = { PRESENCIAL: "Presencial", REMOTO: "Remoto", EXTERNO: "Externo" } as const;

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; depto?: string; estado?: string }> }) {
  const u = await pageUser("employees.view");
  const sp = await searchParams;
  const scope = await getScope(u);
  const c: SQL[] = [];
  if (!scope.all) c.push(inArray(employees.id, scope.employeeIds.length ? scope.employeeIds : ["00000000-0000-0000-0000-000000000000"]));
  if (sp.q) c.push(or(ilike(employees.fullName, `%${sp.q}%`), ilike(employees.employeeCode, `%${sp.q}%`), ilike(users.username, `%${sp.q}%`))!);
  if (sp.depto && /^[0-9a-f-]{36}$/.test(sp.depto)) c.push(eq(employees.departmentId, sp.depto));
  if (sp.estado !== "todos") c.push(eq(employees.active, sp.estado !== "inactivos"));
  const rows = await db
    .select({ e: employees, username: users.username, status: users.status, lockedUntil: users.lockedUntil, role: roles.name, dept: departments.name, pos: positions.name })
    .from(employees)
    .innerJoin(users, eq(users.id, employees.userId))
    .innerJoin(roles, eq(roles.id, users.roleId))
    .leftJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(positions, eq(positions.id, employees.positionId))
    .where(and(...c))
    .orderBy(asc(employees.fullName));
  const canManage = u.permissions.has("employees.manage");
  const opts = canManage ? await employeeFormOptions(u) : null;
  const deps = await db.select().from(departments).orderBy(asc(departments.name));
  return (
    <div className="animate-fade-up">
      <PageHeader title="Colaboradores" subtitle={`${rows.length} ${rows.length === 1 ? "registro" : "registros"}`} actions={opts && <NewEmployeeButton options={opts} />} />
      <form className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl bg-white p-2.5 shadow-card">
        <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" /><input name="q" defaultValue={sp.q} className="input h-9 pl-9 text-[13px]" placeholder="Buscar por nombre, código o usuario" /></div>
        <select name="depto" defaultValue={sp.depto ?? ""} className="input h-9 w-auto py-1.5 text-[13px]"><option value="">Todos los departamentos</option>{deps.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <select name="estado" defaultValue={sp.estado ?? ""} className="input h-9 w-auto py-1.5 text-[13px]"><option value="">Activos</option><option value="inactivos">Inactivos</option><option value="todos">Todos</option></select>
        <button className="h-9 rounded-xl bg-navy px-4 text-[13px] font-medium text-white">Filtrar</button>
      </form>
      <Card>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Colaborador</th><th>Código</th><th>Departamento</th><th>Cargo</th><th>Modalidad</th><th>Rol</th><th>Cuenta</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const locked = r.status === "LOCKED" || (r.lockedUntil && r.lockedUntil > new Date());
                  return (
                    <tr key={r.e.id}>
                      <td><a href={`/admin/colaboradores/${r.e.id}`} className="flex items-center gap-3"><Avatar name={r.e.fullName} fileId={r.e.photoFileId} size={34} /><div><div className="font-medium hover:text-brand">{r.e.fullName}</div><div className="text-xs text-ink-soft">@{r.username}</div></div></a></td>
                      <td className="font-mono text-xs">{r.e.employeeCode}</td>
                      <td className="text-ink-soft">{r.dept ?? "—"}</td>
                      <td className="text-ink-soft">{r.pos ?? "—"}</td>
                      <td>{MODE[r.e.workMode]}</td>
                      <td className="whitespace-nowrap">{r.role}</td>
                      <td>{!r.e.active ? <Badge tone="slate">Inactiva</Badge> : locked ? <Badge tone="red" dot>Bloqueada</Badge> : <Badge tone="green" dot>Activa</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={Users} title="Sin resultados" />
        )}
      </Card>
      <span className={clsx("hidden")} />
    </div>
  );
}
