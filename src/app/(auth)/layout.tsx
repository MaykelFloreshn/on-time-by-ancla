import { AnclaLatamLogo, Brand } from "@/components/brand";
import { getSettings } from "@/lib/settings";
import { LiveClock } from "@/components/live-clock";

export const dynamic = "force-dynamic";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const s = await getSettings();
  const logo = s.logoFileId ? "/api/files/public/logo" : null;
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-navy p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full border border-white/[0.06]" />
          <div className="absolute -right-24 -top-24 h-[380px] w-[380px] rounded-full border border-white/[0.08]" />
          <div className="absolute -bottom-56 -left-40 h-[560px] w-[560px] rounded-full bg-brand/40 blur-3xl" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.05)_1px,transparent_0)] [background-size:28px_28px]" />
        </div>
        <div className="relative">
          <Brand logoUrl={logo} light />
        </div>
        <div className="relative max-w-md">
          <LiveClock className="text-[64px] font-light leading-none tracking-tight tabular-nums" withDate />
          <p className="mt-8 text-2xl font-semibold leading-snug">Tu jornada, registrada con precisión.</p>
          <p className="mt-3 text-[15px] leading-relaxed text-brand-200">
            Marca tu entrada, almuerzo y salida en segundos — desde la oficina, en remoto o en campo.
          </p>
        </div>
        <div className="relative flex items-center justify-between text-xs text-brand-200/80">
          <span className="flex items-center gap-3"><AnclaLatamLogo light className="h-5 opacity-80" /><span className="hidden xl:inline">{s.companyName}</span></span>
          <span className="font-semibold tracking-[0.2em] text-white/80">YOUR TIME MATTERS.</span>
        </div>
      </section>
      <section className="flex flex-col justify-center px-6 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Brand logoUrl={logo} />
          </div>
          {children}
        </div>
      </section>
    </div>
  );
}
