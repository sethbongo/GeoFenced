import { z, type ZodType } from 'zod';
import { AppError } from './errors.js';

function toDetails(error: z.ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || undefined,
    message: issue.message,
  }));
}

/** Validates a request body. Failures produce 422 VALIDATION_ERROR. */
export function parseBody<T extends ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data ?? {});
  if (!result.success) throw new AppError(422, 'VALIDATION_ERROR', 'Some fields are invalid.', toDetails(result.error));
  return result.data;
}

/** Validates query strings or route params. Failures produce 400 INVALID_REQUEST. */
export function parseQuery<T extends ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new AppError(400, 'INVALID_REQUEST', 'Some query parameters are invalid.', toDetails(result.error));
  }
  return result.data;
}

export const uuidParam = z.object({ id: z.uuid('Must be a valid identifier.') });

export const parseId = (params: unknown) => parseQuery(uuidParam, params).id;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Trimmed string with ASCII control characters removed. */
export const cleanString = (max: number, min = 1) =>
  z
    .string()
    .transform((s) => s.replace(CONTROL_CHARS, '').trim())
    .pipe(
      z
        .string()
        .min(min, min === 1 ? 'This field is required.' : `Must be at least ${min} characters.`)
        .max(max, `Must be at most ${max} characters.`),
    );

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be at most 128 characters.')
  .regex(/[A-Za-z]/, 'Password must contain a letter.')
  .regex(/[0-9]/, 'Password must contain a number.');

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Must be a valid email address.').max(254));
