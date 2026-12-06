"use client";
import { useEffect, useState } from "react";

const TZ = "America/Tegucigalpa";

/** Reloj de referencia visual. La hora oficial de las marcaciones SIEMPRE la asigna el servidor. */
export function LiveClock({ className, withDate, offsetMs = 0, seconds }: { className?: string; withDate?: boolean; offsetMs?: number; seconds?: boolean }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date(Date.now() + offsetMs));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [offsetMs]);
  if (!now) return <div className={className}>&nbsp;</div>;
  const time = now.toLocaleTimeString("es-HN", { hour: "numeric", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}), timeZone: TZ });
  const date = now.toLocaleDateString("es-HN", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
  return (
    <div>
      <div className={className} suppressHydrationWarning>
        {time}
      </div>
      {withDate && (
        <div className="mt-2 text-sm opacity-70 first-letter:uppercase" suppressHydrationWarning>
          {date}
        </div>
      )}
    </div>
  );
}
