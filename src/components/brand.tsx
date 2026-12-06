import clsx from "clsx";

/** Símbolo de Ancla Latam (azul sobre claro, blanco sobre oscuro). */
export function BrandMark({ className, light }: { className?: string; light?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={light ? "/brand/ancla-mark-white.png" : "/brand/ancla-mark.png"} alt="" aria-hidden className={clsx("shrink-0 object-contain", className)} />;
}

/** Logotipo: usa el logo cargado en Configuración; si no hay, el sello ON TIME by Ancla con el símbolo de Ancla Latam. */
export function Brand({ logoUrl, light, compact }: { logoUrl?: string | null; light?: boolean; compact?: boolean }) {
  if (logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logoUrl} alt="ON TIME by Ancla" className={clsx("w-auto object-contain", compact ? "h-8" : "h-10")} />;
  }
  return (
    <div className="flex items-center gap-3">
      <BrandMark className={compact ? "h-7 w-8" : "h-8 w-9"} light={light} />
      <span className={clsx("h-7 w-px", light ? "bg-white/25" : "bg-ink/20")} />
      <div className="leading-none">
        <div className={clsx("text-[15px] font-extrabold tracking-[0.04em]", light ? "text-white" : "text-ink")}>ON TIME</div>
        <div className={clsx("mt-1 text-[10px] font-semibold uppercase tracking-[0.24em]", light ? "text-brand-200" : "text-brand")}>by Ancla</div>
      </div>
    </div>
  );
}

/** Logo completo de Ancla Latam (pie de marca corporativo). */
export function AnclaLatamLogo({ light, className }: { light?: boolean; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={light ? "/brand/ancla-latam-white.png" : "/brand/ancla-latam.png"} alt="Ancla Latam" className={clsx("w-auto object-contain", className)} />;
}
