import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ChangePasswordForm } from "@/components/change-password-form";

export const metadata = { title: "Cambiar contraseña" };
export default async function Page() {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  return (
    <div className="animate-fade-up">
      <h1 className="text-[26px] font-semibold tracking-tight">{u.mustChangePassword ? "Crea tu contraseña" : "Cambiar contraseña"}</h1>
      <p className="mt-1.5 text-sm text-ink-soft">
        {u.mustChangePassword ? "Por seguridad, reemplaza la contraseña temporal antes de continuar." : "Actualiza tu contraseña de acceso."}
      </p>
      <div className="mt-8">
        <ChangePasswordForm redirectTo="/" />
      </div>
    </div>
  );
}
