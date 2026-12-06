import { LoginForm } from "./login-form";
export const metadata = { title: "Iniciar sesión" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; expired?: string }> }) {
  const sp = await searchParams;
  return <LoginForm next={sp.next} expired={sp.expired === "1"} />;
}
