import { BadRequestException } from '@nestjs/common';

export function text(value: unknown, field: string, max: number, required = false): string | null {
  if (value === undefined || value === null || value === '') {
    if (required) throw new BadRequestException(`${field} is required`);
    return null;
  }
  if (typeof value !== 'string') throw new BadRequestException(`${field} must be text`);
  const v = value.trim();
  if (!v && required) throw new BadRequestException(`${field} is required`);
  return v ? v.slice(0, max) : null;
}

/** Only https links (plus http://localhost for local development) may be stored and later rendered. */
export function webUrl(value: unknown, field: string, required = false): string | null {
  const v = text(value, field, 1200, required);
  if (!v) return null;
  let url: URL;
  try { url = new URL(v); } catch { throw new BadRequestException(`${field} must be a valid URL`); }
  const local = url.protocol === 'http:' && url.hostname === 'localhost';
  if (url.protocol !== 'https:' && !local) throw new BadRequestException(`${field} must use HTTPS`);
  return url.toString();
}

export function date(value: unknown, field: string): Date | null {
  if (!value) return null;
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`Invalid ${field}`);
  return d;
}

export function password(value: unknown): string {
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72) {
    throw new BadRequestException('Password must be 8 to 72 characters');
  }
  return value;
}
