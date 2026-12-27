import { BadRequestException } from '@nestjs/common';

const MAGIC: Record<string, number[]> = { jpeg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47], webp: [0x52, 0x49, 0x46, 0x46] };

/** A small picture kept in the database, so no file storage service is needed. The app shrinks it before sending. */
export function photo(value: unknown): string {
  const match = typeof value === 'string' && value.length <= 80_000 && /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || !MAGIC[match[1]].every((byte, i) => Buffer.from(match[2].slice(0, 16), 'base64')[i] === byte)) {
    throw new BadRequestException('Choose a JPG, PNG or WebP picture');
  }
  return value as string;
}
