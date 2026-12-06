export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "ERROR",
    public details?: unknown,
  ) {
    super(message);
  }
}
export const badRequest = (m: string, code = "BAD_REQUEST", details?: unknown) => new AppError(400, m, code, details);
export const unauthorized = (m = "Debes iniciar sesión") => new AppError(401, m, "UNAUTHORIZED");
export const forbidden = (m = "No tienes permiso para realizar esta acción") => new AppError(403, m, "FORBIDDEN");
export const notFound = (m = "Registro no encontrado") => new AppError(404, m, "NOT_FOUND");
export const conflict = (m: string, code = "CONFLICT") => new AppError(409, m, code);
export const tooMany = (m = "Demasiados intentos. Espera un momento e inténtalo de nuevo.") => new AppError(429, m, "RATE_LIMITED");
