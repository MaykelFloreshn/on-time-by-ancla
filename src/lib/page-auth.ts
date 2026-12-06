import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser, type SessionUser } from "./auth";
import type { PermissionKey } from "./permissions";

/** Protección de rutas de página (el backend vuelve a validar en cada API). */
export async function pageUser(perm?: PermissionKey | PermissionKey[]): Promise<SessionUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.mustChangePassword) redirect("/cambiar-contrasena");
  if (perm) {
    const list = Array.isArray(perm) ? perm : [perm];
    if (!list.some((p) => u.permissions.has(p))) redirect("/?denegado=1");
  }
  return u;
}
