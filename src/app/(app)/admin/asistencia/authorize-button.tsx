"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, Button, Modal, useAction } from "@/components/client";

export function AuthorizeButton({ lunchId }: { lunchId: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const { run, loading } = useAction();
  const router = useRouter();
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Autorizar exceso</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Autorizar exceso de almuerzo" size="sm" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button><Button loading={loading} disabled={note.trim().length < 3} onClick={async () => { if (await run(() => apiFetch(`/api/lunches/${lunchId}/authorize`, { body: { note } }), "Exceso autorizado")) { setOpen(false); router.refresh(); } }}>Autorizar</Button></>}>
        <label className="block"><span className="label">Motivo de la autorización</span><textarea className="input min-h-[80px]" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
        <p className="mt-2 text-xs text-ink-soft">Las horas y minutos originales se conservan; solo se registra la autorización y se justifica la incidencia.</p>
      </Modal>
    </>
  );
}
