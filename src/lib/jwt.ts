import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

// Use configured env secrets or secure per-process random fallback (never hardcoded literals)
const ACCESS_SECRET =
  process.env['JWT_SECRET'] && process.env['JWT_SECRET'].length >= 16
    ? process.env['JWT_SECRET']
    : crypto.randomBytes(32).toString('hex');

const REFRESH_SECRET =
  process.env['JWT_REFRESH_SECRET'] && process.env['JWT_REFRESH_SECRET'].length >= 16
    ? process.env['JWT_REFRESH_SECRET']
    : crypto.randomBytes(32).toString('hex');

export interface AccessTokenPayload {
  sub: number;
  username: string;
  role: 'admin' | 'staff';
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: number;
  jti: string;
  type: 'refresh';
}

export function signAccessToken(payload: Omit<AccessTokenPayload, 'type'>): string {
  return jwt.sign({ ...payload, type: 'access' }, ACCESS_SECRET, {
    expiresIn: '15m',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, ACCESS_SECRET);
  if (typeof decoded === 'string' || decoded.type !== 'access') {
    throw new Error('Invalid access token');
  }
  return {
    sub: Number(decoded.sub),
    username: String(decoded['username']),
    role: decoded['role'] === 'admin' ? 'admin' : 'staff',
    type: 'access',
  };
}

export function signRefreshToken(userId: number): { token: string; tokenHash: string; expiresAt: Date } {
  const jti = crypto.randomUUID();
  const token = jwt.sign({ sub: userId, jti, type: 'refresh' }, REFRESH_SECRET, {
    expiresIn: '7d',
  });
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  return { token, tokenHash, expiresAt };
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const decoded = jwt.verify(token, REFRESH_SECRET);
  if (typeof decoded === 'string' || decoded.type !== 'refresh') {
    throw new Error('Invalid refresh token');
  }
  return {
    sub: Number(decoded.sub),
    jti: String(decoded['jti']),
    type: 'refresh',
  };
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
