import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { permissions, rolePermissions, roles } from "@/db/schema";
import { api, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { logChange } from "@/lib/crud";
import { badRequest } from "@/lib/errors";
import { PERMISSIONS, SUPERADMIN_ONLY, type PermissionKey } from "@/lib/permissions";

const Body = z.object({ roleKey: z.string(), permission: z.string(), granted: z.boolean() });

/** Matriz de permisos por rol (solo Superadmin). El rol SUPERADMIN no se puede modificar. */
export const PATCH = api(async (req) => {
  const u = await requirePermission("settings.manage");
  const b = await parseBody(req, Body);
  if (b.roleKey === "SUPERADMIN") throw badRequest("Los permisos del Superadministrador no se pueden modificar");
  if (!(b.permission in PERMISSIONS)) throw badRequest("Permiso inválido");
  if (SUPERADMIN_ONLY.includes(b.permission as PermissionKey)) throw badRequest("Este permiso es exclusivo del Superadministrador");
  const [role] = await db.select().from(roles).where(eq(roles.key, b.roleKey));
  const [perm] = await db.select().from(permissions).where(eq(permissions.key, b.permission));
  if (!role || !perm) throw badRequest("Rol o permiso no encontrado");
  if (b.granted) await db.insert(rolePermissions).values({ roleId: role.id, permissionId: perm.id }).onConflictDoNothing();
  else await db.delete(rolePermissions).where(and(eq(rolePermissions.roleId, role.id), eq(rolePermissions.permissionId, perm.id)));
  await logChange(u, "ROLE_PERMISSION_" + (b.granted ? "GRANT" : "REVOKE"), "role", role.key, null, { permission: b.permission });
  return { ok: true };
});
