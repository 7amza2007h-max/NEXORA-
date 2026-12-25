import { BadRequestException } from '@nestjs/common';
import { closeSync, openSync, readSync, unlinkSync } from 'fs';

export const UPLOAD_TYPES: Record<string, string> = {
  'video/mp4': '.mp4', 'video/webm': '.webm', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp'
};

/** The declared MIME type comes from the client, so confirm it against the file's first bytes. */
export function checkUpload(file: { path: string; mimetype: string }) {
  const head = Buffer.alloc(12);
  const fd = openSync(file.path, 'r');
  try { readSync(fd, head, 0, 12, 0); } finally { closeSync(fd); }
  const at = (offset: number, hex: string) => head.subarray(offset, offset + hex.length / 2).toString('hex') === hex;
  const ok: Record<string, boolean> = {
    'video/mp4': at(4, '66747970'), 'video/webm': at(0, '1a45dfa3'), 'image/jpeg': at(0, 'ffd8ff'),
    'image/png': at(0, '89504e47'), 'image/webp': at(0, '52494646') && at(8, '57454250')
  };
  if (!ok[file.mimetype]) {
    unlinkSync(file.path);
    throw new BadRequestException('The file content does not match its type');
  }
}
