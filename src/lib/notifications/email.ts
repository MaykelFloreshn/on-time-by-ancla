/**
 * Envío de correo por SMTP. Si SMTP no está configurado, NO se simula el envío:
 * las notificaciones por correo quedan marcadas como SKIPPED y se informa en Configuración.
 */
import nodemailer, { type Transporter } from "nodemailer";

let transporter: Transporter | null | undefined;

export function emailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

function getTransporter(): Transporter | null {
  if (transporter !== undefined) return transporter;
  if (!emailConfigured()) return (transporter = null);
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
  });
  return transporter;
}

export async function sendEmail(to: string, subject: string, text: string): Promise<"SENT" | "FAILED" | "SKIPPED"> {
  const t = getTransporter();
  if (!t) return "SKIPPED";
  try {
    await t.sendMail({ from: process.env.SMTP_FROM, to, subject, text });
    return "SENT";
  } catch (e) {
    console.error("[email] Error enviando correo", e);
    return "FAILED";
  }
}
