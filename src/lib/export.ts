/** Exportación de reportes a CSV, Excel (.xlsx) y PDF. */
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import type { ReportTable } from "./reports";

const BRAND = "194169";
const NAVY = "121D25";

export function toCSV(t: ReportTable): Buffer {
  const esc = (v: unknown) => {
    let s = String(v ?? "");
    // Evita inyección de fórmulas al abrir el CSV en Excel.
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [t.columns.map((c) => esc(c.label)).join(",")];
  for (const r of t.rows) lines.push(t.columns.map((c) => esc(r[c.key])).join(","));
  if (t.totals) lines.push(t.columns.map((c) => esc(t.totals![c.key] ?? "")).join(","));
  return Buffer.from("﻿" + lines.join("\r\n"), "utf8"); // BOM para acentos en Excel
}

export async function toXLSX(t: ReportTable, meta: { company: string; generatedAt: string; generatedBy: string }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ON TIME by Ancla";
  wb.created = new Date();
  const ws = wb.addWorksheet(t.title.slice(0, 31), { views: [{ state: "frozen", ySplit: 5 }] });
  ws.mergeCells(1, 1, 1, Math.max(2, t.columns.length));
  ws.getCell(1, 1).value = `ON TIME by Ancla — ${t.title}`;
  ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: "FF" + NAVY } };
  ws.getCell(2, 1).value = meta.company;
  ws.getCell(3, 1).value = `${t.subtitle} · Generado ${meta.generatedAt} por ${meta.generatedBy}`;
  ws.getCell(3, 1).font = { size: 9, color: { argb: "FF697586" } };
  const header = ws.getRow(5);
  t.columns.forEach((c, i) => {
    const cell = header.getCell(i + 1);
    cell.value = c.label;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + BRAND } };
    cell.alignment = { vertical: "middle", horizontal: c.numeric ? "right" : "left" };
  });
  header.height = 22;
  t.rows.forEach((r, ri) => {
    const row = ws.getRow(6 + ri);
    t.columns.forEach((c, i) => {
      row.getCell(i + 1).value = r[c.key] as string | number;
      if (ri % 2 === 1) row.getCell(i + 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F6F8" } };
    });
  });
  if (t.totals) {
    const row = ws.getRow(6 + t.rows.length);
    t.columns.forEach((c, i) => {
      row.getCell(i + 1).value = (t.totals![c.key] as string | number) ?? "";
      row.getCell(i + 1).font = { bold: true };
    });
  }
  t.columns.forEach((c, i) => {
    const max = Math.max(c.label.length, ...t.rows.slice(0, 500).map((r) => String(r[c.key] ?? "").length));
    ws.getColumn(i + 1).width = Math.min(50, Math.max(10, max + 2));
  });
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: t.columns.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function toPDF(t: ReportTable, meta: { company: string; generatedAt: string; generatedBy: string }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const landscape = t.columns.length > 6;
    const doc = new PDFDocument({ size: "LETTER", layout: landscape ? "landscape" : "portrait", margin: 36, bufferPages: true, info: { Title: t.title, Author: "ON TIME by Ancla" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const W = doc.page.width - 72;
    const header = () => {
      doc.rect(0, 0, doc.page.width, 64).fill("#" + NAVY);
      doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(15).text("ON TIME", 36, 20, { continued: true }).font("Helvetica").fontSize(10).text("  by Ancla");
      doc.fontSize(9).fillColor("#C9D3DE").text(meta.company, 36, 40);
      doc.fillColor("#" + NAVY).font("Helvetica-Bold").fontSize(13).text(t.title, 36, 80);
      doc.font("Helvetica").fontSize(9).fillColor("#697586").text(`${t.subtitle} · Generado ${meta.generatedAt} por ${meta.generatedBy}`, 36, 98);
      doc.moveDown(0.8);
    };
    header();

    const weights = t.columns.map((c) => (["description", "resolution", "reason", "name"].includes(c.key) ? 2.2 : c.numeric ? 0.9 : 1.2));
    const totalW = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (w / totalW) * W);
    const fs = t.columns.length > 9 ? 7 : 8;

    const drawRow = (vals: string[], y: number, opts: { head?: boolean; zebra?: boolean; bold?: boolean }) => {
      const h = Math.max(16, ...vals.map((v, i) => doc.font(opts.head || opts.bold ? "Helvetica-Bold" : "Helvetica").fontSize(fs).heightOfString(v, { width: widths[i] - 6 }) + 6));
      if (opts.head) doc.rect(36, y, W, h).fill("#" + BRAND);
      else if (opts.zebra) doc.rect(36, y, W, h).fill("#F4F6F8");
      let x = 36;
      vals.forEach((v, i) => {
        doc.fillColor(opts.head ? "#FFFFFF" : "#121D25").font(opts.head || opts.bold ? "Helvetica-Bold" : "Helvetica").fontSize(fs).text(v, x + 3, y + 3, { width: widths[i] - 6, align: t.columns[i].numeric ? "right" : "left" });
        x += widths[i];
      });
      return h;
    };

    let y = doc.y + 4;
    const bottom = doc.page.height - 48;
    const headVals = t.columns.map((c) => c.label);
    y += drawRow(headVals, y, { head: true });
    if (!t.rows.length) {
      doc.fillColor("#697586").font("Helvetica").fontSize(10).text("Sin registros para el período y filtros seleccionados.", 36, y + 10);
    }
    t.rows.forEach((r, i) => {
      const vals = t.columns.map((c) => String(r[c.key] ?? ""));
      const est = 16 + (vals.some((v) => v.length > 60) ? 20 : 0);
      if (y + est > bottom) {
        doc.addPage();
        header();
        y = doc.y + 4;
        y += drawRow(headVals, y, { head: true });
      }
      y += drawRow(vals, y, { zebra: i % 2 === 1 });
    });
    if (t.totals) y += drawRow(t.columns.map((c) => String(t.totals![c.key] ?? "")), y, { bold: true });

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.font("Helvetica").fontSize(7).fillColor("#697586").text(`ON TIME by Ancla · Your time matters. · Página ${i + 1} de ${range.count}`, 36, doc.page.height - 30, { width: W, align: "center", lineBreak: false });
    }
    doc.end();
  });
}
