import { z } from "zod";
import { isValidDateStr, isValidHHmm } from "./time";

export const zDate = z.string().refine(isValidDateStr, "Fecha inválida (AAAA-MM-DD)");
export const zTime = z.string().refine(isValidHHmm, "Hora inválida (HH:mm)");
export const zUuid = z.string().uuid("Identificador inválido");
export const zWorkMode = z.enum(["PRESENCIAL", "REMOTO", "EXTERNO"]);
export const zEventType = z.enum(["CLOCK_IN", "LUNCH_START", "LUNCH_END", "BREAK_START", "BREAK_END", "CLOCK_OUT"]);
export const zBreakType = z.enum(["TRAMITE", "COMPRA", "REUNION", "PERSONAL", "TRABAJO", "OTRO"]);
export const zText = (max = 500, min = 0) => z.string().trim().min(min).max(max);
