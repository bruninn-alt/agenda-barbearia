export class AppError extends Error {
  constructor(readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 503, readonly code: string, message: string, readonly extra: Record<string, unknown> = {}) {
    super(message);
    this.name = 'AppError';
  }
}
export const conflict = (code: string, message: string, extra?: Record<string, unknown>) => new AppError(409, code, message, extra);
export const invalid = (code: string, message: string) => new AppError(422, code, message);
export const notFound = (message = 'Não encontramos este registro.') => new AppError(404, 'nao_encontrado', message);
