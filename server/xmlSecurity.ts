import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { XMLBuilder, XMLParser } from 'fast-xml-parser';

const fileLocks = new Map<string, Promise<void>>();

/**
 * Serializes asynchronous operations per file path to prevent concurrent XML corruption.
 */
export async function withFileLock<T>(targetPath: string, fn: () => Promise<T>): Promise<T> {
  const key = path.resolve(targetPath);
  const previous = fileLocks.get(key) ?? Promise.resolve();

  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });

  const chained = previous.then(() => current);
  fileLocks.set(key, chained);

  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (fileLocks.get(key) === chained) {
      fileLocks.delete(key);
    }
  }
}

/**
 * Atomically writes UTF-8 text to disk using a temporary file and rename.
 */
export async function writeFileAtomic(targetPath: string, content: string): Promise<void> {
  const dir = path.dirname(targetPath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${targetPath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, content, { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmpPath, targetPath);
}

/**
 * Parses XML safely with XXE protection: rejects DOCTYPE/ENTITY declarations
 * and disables entity expansion in fast-xml-parser.
 */
export function parseXmlSafe<T = Record<string, unknown>>(xmlString: string): T {
  if (typeof xmlString !== 'string' || !xmlString.trim()) {
    throw new Error('Empty or invalid XML payload');
  }

  // Block XML External Entity (XXE) & DTD expansion payloads explicitly
  if (/<!DOCTYPE\b|<!ENTITY\b/i.test(xmlString)) {
    throw new Error('Rejected XML containing DOCTYPE or ENTITY declarations');
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    processEntities: false,
    parseTagValue: false,
    trimValues: true,
    isArray: (tagName) =>
      tagName === 'Page' ||
      tagName === 'Image' ||
      tagName === 'Admin' ||
      tagName === 'Video',
  });

  return parser.parse(xmlString) as T;
}

/**
 * Builds well-formed UTF-8 XML with standard declaration and entity escaping.
 */
export function buildXml(rootObj: Record<string, unknown>): string {
  const builder = new XMLBuilder({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    format: true,
    indentBy: '  ',
    processEntities: true,
    suppressEmptyNode: false,
  });

  const body = builder.build(rootObj).trimStart();
  return `<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`;
}

/**
 * Hashes a password with Node scrypt and a 16-byte cryptographically random salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

/**
 * Constant-time password verification against a stored scrypt hash.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3) {
    return false;
  }
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) {
    return false;
  }
  const expected = Buffer.from(hexDigest, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) {
    return false;
  }
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Validates and extracts an 11-character YouTube video ID from trusted YouTube URLs only.
 */
export function extractYouTubeId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const allowedHosts = new Set([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'youtu.be',
    'www.youtu.be',
    'youtube-nocookie.com',
    'www.youtube-nocookie.com',
  ]);

  if (!allowedHosts.has(host)) {
    return null;
  }

  let candidateId: string | null = null;
  if (host.includes('youtu.be')) {
    candidateId = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? null;
  } else if (parsed.pathname.startsWith('/embed/')) {
    candidateId = parsed.pathname.split('/')[2] ?? null;
  } else if (parsed.pathname.startsWith('/shorts/')) {
    candidateId = parsed.pathname.split('/')[2] ?? null;
  } else if (parsed.pathname === '/watch') {
    candidateId = parsed.searchParams.get('v');
  }

  if (!candidateId || !/^[a-zA-Z0-9_-]{11}$/.test(candidateId)) {
    return null;
  }

  return candidateId;
}

export function toSafeYouTubeEmbedUrl(rawUrl: string): string | null {
  const id = extractYouTubeId(rawUrl);
  return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
}

/**
 * Validates image binary signatures (magic bytes) to prevent spoofed MIME uploads and SVG XSS.
 */
export function detectSafeImageType(buffer: Buffer): { ext: string; mime: string } | null {
  if (!buffer || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png' };
  }

  // GIF: GIF87a or GIF89a
  const header6 = buffer.subarray(0, 6).toString('ascii');
  if (header6 === 'GIF87a' || header6 === 'GIF89a') {
    return { ext: '.gif', mime: 'image/gif' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }

  return null;
}

/**
 * Confines untrusted filename/path segments strictly within baseDir using trailing path.sep check.
 */
export function resolveConfinedPath(baseDir: string, untrustedSegment: string): string {
  const safeName = path.basename(untrustedSegment);
  if (!safeName || safeName === '.' || safeName === '..') {
    throw new Error('Invalid file path');
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, safeName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Path traversal rejected');
  }
  return resolvedTarget;
}

/**
 * Sanitizes URLs stored in CMS fields to allow only safe relative paths or http/https URLs.
 */
export function sanitizeMediaOrLinkUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
