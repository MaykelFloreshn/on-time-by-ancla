import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { buildNav } from "@/lib/nav";
import { getSettings } from "@/lib/settings";
import { unreadCount } from "@/lib/notifications";
import { Shell } from "@/components/shell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.mustChangePassword) redirect("/cambiar-contrasena");
  const [settings, unread] = await Promise.all([getSettings(), unreadCount(u.userId)]);
  return (
    <Shell
      sections={buildNav(u)}
      user={{ name: u.employee?.fullName ?? u.username, role: u.role.name, photoFileId: u.employee?.photoFileId ?? null, username: u.username }}
      logoUrl={settings.logoFileId ? "/api/files/public/logo" : null}
      unread={unread}
    >
      {children}
    </Shell>
  );
}
