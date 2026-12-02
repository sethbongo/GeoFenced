import { createHash, randomBytes } from 'node:crypto';

/** 256-bit cryptographically secure random token, base64url encoded (43 characters). */
export const generateToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

/** SHA-256 hex digest used to store tokens without keeping their original value. */
export const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
