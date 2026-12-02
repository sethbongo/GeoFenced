export interface ErrorDetail {
  field?: string;
  message: string;
  [key: string]: unknown;
}

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (message = 'The request is invalid.', details?: ErrorDetail[], code = 'INVALID_REQUEST') =>
  new AppError(400, code, message, details);
export const unauthorized = (message = 'Authentication is required.', code = 'UNAUTHORIZED') =>
  new AppError(401, code, message);
export const forbidden = (message = 'You do not have permission to perform this action.', code = 'FORBIDDEN') =>
  new AppError(403, code, message);
export const notFound = (message = 'The requested resource was not found.', code = 'NOT_FOUND') =>
  new AppError(404, code, message);
export const conflict = (message: string, code = 'CONFLICT', details?: ErrorDetail[]) =>
  new AppError(409, code, message, details);
export const unprocessable = (message: string, code = 'VALIDATION_ERROR', details?: ErrorDetail[]) =>
  new AppError(422, code, message, details);
