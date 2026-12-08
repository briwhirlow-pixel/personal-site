import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';

const COOKIE_NAME = 'bbb-admin-session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function getSecret(): string {
  return process.env.ADMIN_PASSWORD || '';
}

export function createSessionToken(): string {
  return createHmac('sha256', getSecret()).update('bbb-admin-session-v1').digest('hex');
}

// Compare through a digest so the length never leaks and the compare takes constant time.
function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function verifyPassword(input: unknown): boolean {
  const secret = getSecret();
  // No password configured must never mean "any password works".
  if (!secret || typeof input !== 'string' || input.length === 0) return false;
  return safeEqual(input, secret);
}

export function verifyToken(token: string): boolean {
  if (!getSecret()) return false;
  return safeEqual(token, createSessionToken());
}

export async function isAuthenticated(): Promise<boolean> {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME)?.value;
  if (!token) return false;
  return verifyToken(token);
}

export function sessionCookieOptions() {
  return {
    name: COOKIE_NAME,
    value: createSessionToken(),
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: MAX_AGE,
  };
}

export function clearCookieOptions() {
  return {
    name: COOKIE_NAME,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 0,
  };
}
