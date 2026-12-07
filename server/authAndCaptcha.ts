import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32).toString('hex');

function getSigningKey(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_FALLBACK_KEY;
}

/* ==================== SESSION & CSRF MANAGEMENT ==================== */

interface ActiveSession {
  sessionId: string;
  username: string;
  role: string;
  csrfToken: string;
  expiresAt: number;
}

const activeSessions = new Map<string, ActiveSession>();
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

function signValue(payloadB64: string): string {
  return crypto.createHmac('sha256', getSigningKey()).update(payloadB64).digest('base64url');
}

export function issueAdminSession(username: string, role: string): {
  token: string;
  csrfToken: string;
  username: string;
  role: string;
} {
  // Prune expired sessions opportunistically
  const now = Date.now();
  for (const [id, sess] of activeSessions.entries()) {
    if (sess.expiresAt <= now) {
      activeSessions.delete(id);
    }
  }

  const sessionId = crypto.randomBytes(24).toString('base64url');
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  const expiresAt = now + SESSION_TTL_MS;

  activeSessions.set(sessionId, {
    sessionId,
    username,
    role,
    csrfToken,
    expiresAt,
  });

  const payloadB64 = Buffer.from(JSON.stringify({ sid: sessionId, exp: expiresAt })).toString(
    'base64url'
  );
  const sig = signValue(payloadB64);

  return {
    token: `${payloadB64}.${sig}`,
    csrfToken,
    username,
    role,
  };
}

export function verifySessionToken(token: string): ActiveSession | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = signValue(payloadB64);
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sid?: string;
      exp?: number;
    };
    if (!parsed.sid || !parsed.exp || parsed.exp <= Date.now()) {
      return null;
    }
    const sess = activeSessions.get(parsed.sid);
    if (!sess || sess.expiresAt <= Date.now()) {
      activeSessions.delete(parsed.sid);
      return null;
    }
    return sess;
  } catch {
    return null;
  }
}

export function revokeSessionToken(token: string): void {
  const sess = verifySessionToken(token);
  if (sess) {
    activeSessions.delete(sess.sessionId);
  }
}

export function updateSessionUsername(token: string, newUsername: string): void {
  const sess = verifySessionToken(token);
  if (sess) {
    sess.username = newUsername;
  }
}

export interface AuthenticatedRequest extends Request {
  adminSession?: ActiveSession;
}

export function requireAdminAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const sess = verifySessionToken(token);
  if (!sess) {
    res.status(401).json({ error: 'Session expired or invalid' });
    return;
  }

  // Enforce CSRF token validation on state-changing admin operations
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    const csrfHeader = String(req.headers['x-csrf-token'] || '');
    const a = Buffer.from(csrfHeader);
    const b = Buffer.from(sess.csrfToken);
    if (!csrfHeader || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(403).json({ error: 'Invalid or missing CSRF token' });
      return;
    }
  }

  req.adminSession = sess;
  next();
}

/* ==================== LOGIN ATTEMPT PROTECTION ==================== */

interface AttemptTracker {
  failures: number;
  lockedUntil: number;
  lastAttempt: number;
}

const loginAttempts = new Map<string, AttemptTracker>();
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

export function getAttemptKey(ip: string, username: string): string {
  return `${ip || 'unknown'}::${username.trim().toLowerCase()}`;
}

export function checkLoginLockout(key: string): { locked: boolean; retryAfterSec: number } {
  const entry = loginAttempts.get(key);
  if (!entry) return { locked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (entry.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000),
    };
  }
  if (entry.lockedUntil > 0 && entry.lockedUntil <= now) {
    loginAttempts.delete(key);
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordFailedLogin(key: string): {
  locked: boolean;
  attemptsRemaining: number;
  retryAfterSec: number;
} {
  const now = Date.now();
  const existing = loginAttempts.get(key) ?? {
    failures: 0,
    lockedUntil: 0,
    lastAttempt: now,
  };

  existing.failures += 1;
  existing.lastAttempt = now;

  if (existing.failures >= MAX_LOGIN_ATTEMPTS) {
    existing.lockedUntil = now + LOCKOUT_DURATION_MS;
    loginAttempts.set(key, existing);
    return {
      locked: true,
      attemptsRemaining: 0,
      retryAfterSec: Math.ceil(LOCKOUT_DURATION_MS / 1000),
    };
  }

  loginAttempts.set(key, existing);
  return {
    locked: false,
    attemptsRemaining: MAX_LOGIN_ATTEMPTS - existing.failures,
    retryAfterSec: 0,
  };
}

export function clearFailedLogins(key: string): void {
  loginAttempts.delete(key);
}

/* ==================== SERVER-SIDE CRYPTOGRAPHIC SVG CAPTCHA ==================== */

const usedCaptchaNonces = new Map<string, number>();
const CAPTCHA_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CAPTCHA_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function generateCaptchaChallenge(): {
  challengeToken: string;
  svgDataUri: string;
  expiresInSeconds: number;
} {
  const now = Date.now();
  for (const [nonce, exp] of usedCaptchaNonces.entries()) {
    if (exp <= now) usedCaptchaNonces.delete(nonce);
  }

  let code = '';
  for (let i = 0; i < 5; i++) {
    const idx = crypto.randomInt(0, CAPTCHA_ALPHABET.length);
    code += CAPTCHA_ALPHABET[idx];
  }

  const nonce = crypto.randomBytes(12).toString('hex');
  const exp = now + CAPTCHA_TTL_MS;
  const answerHash = crypto
    .createHmac('sha256', getSigningKey())
    .update(`${nonce}:${code}`)
    .digest('hex');

  const payloadB64 = Buffer.from(JSON.stringify({ nonce, answerHash, exp })).toString('base64url');
  const sig = signValue(payloadB64);
  const challengeToken = `${payloadB64}.${sig}`;

  // Render crisp SVG challenge with distortion and interference curves
  const charsSvg = code
    .split('')
    .map((ch, idx) => {
      const x = 26 + idx * 32 + crypto.randomInt(-3, 4);
      const y = 36 + crypto.randomInt(-5, 6);
      const rot = crypto.randomInt(-18, 19);
      const fill = idx % 2 === 0 ? '#0F172A' : '#1E40AF';
      return `<text x="${x}" y="${y}" font-family="monospace" font-size="26" font-weight="700" fill="${fill}" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
    })
    .join('');

  const line1Y1 = crypto.randomInt(10, 45);
  const line1Y2 = crypto.randomInt(10, 45);
  const line2Y1 = crypto.randomInt(12, 46);
  const line2Y2 = crypto.randomInt(12, 46);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="190" height="54" viewBox="0 0 190 54">
    <rect width="190" height="54" rx="6" fill="#F1F5F9" />
    <path d="M 8 ${line1Y1} Q 95 ${crypto.randomInt(4, 50)} 182 ${line1Y2}" stroke="#94A3B8" stroke-width="1.4" fill="none" />
    <path d="M 10 ${line2Y1} Q 95 ${crypto.randomInt(4, 50)} 180 ${line2Y2}" stroke="#CBD5E1" stroke-width="1.6" fill="none" />
    ${charsSvg}
  </svg>`;

  const svgDataUri = `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;

  return {
    challengeToken,
    svgDataUri,
    expiresInSeconds: Math.floor(CAPTCHA_TTL_MS / 1000),
  };
}

export function verifyCaptchaChallenge(challengeToken: string, userAnswer: string): boolean {
  if (!challengeToken || !userAnswer) return false;
  const parts = challengeToken.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return false;

  const expectedSig = signValue(payloadB64);
  const sigA = Buffer.from(providedSig);
  const sigB = Buffer.from(expectedSig);
  if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      nonce?: string;
      answerHash?: string;
      exp?: number;
    };
    if (!parsed.nonce || !parsed.answerHash || !parsed.exp) return false;
    if (parsed.exp <= Date.now()) return false;
    if (usedCaptchaNonces.has(parsed.nonce)) return false;

    const normalized = userAnswer.trim().toUpperCase();
    const expectedHash = crypto
      .createHmac('sha256', getSigningKey())
      .update(`${parsed.nonce}:${normalized}`)
      .digest('hex');

    const hashA = Buffer.from(expectedHash, 'hex');
    const hashB = Buffer.from(parsed.answerHash, 'hex');
    if (hashA.length !== hashB.length || !crypto.timingSafeEqual(hashA, hashB)) {
      return false;
    }

    // Consume nonce on success so it cannot be replayed
    usedCaptchaNonces.set(parsed.nonce, parsed.exp);
    return true;
  } catch {
    return false;
  }
}
