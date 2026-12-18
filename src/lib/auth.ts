import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '@/db';
import { authSessions, authUsers } from '@/db/garage-schema';

export type UserRole =
  | 'WORKSHOP_OWNER'
  | 'WORKSHOP_ADVISOR'
  | 'WORKSHOP_TECHNICIAN'
  | 'GARAGE_OWNER';

export type WorkshopRole =
  | 'WORKSHOP_OWNER'
  | 'WORKSHOP_ADVISOR'
  | 'WORKSHOP_TECHNICIAN';

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  organizationId: string | null;
  ownerAccountId: string | null;
}

export const SESSION_COOKIE_NAME = 'autored_session';
export const MAX_PASSWORD_LENGTH = 128;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 días

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || password.length > MAX_PASSWORD_LENGTH) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function createSession(userId: string): Promise<{
  rawToken: string;
  expiresAt: Date;
}> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(authSessions).values({
    userId,
    tokenHash,
    expiresAt,
  });

  return { rawToken, expiresAt };
}

export async function deleteSessionByRawToken(rawToken: string): Promise<void> {
  const tokenHash = hashSessionToken(rawToken);
  await db.delete(authSessions).where(eq(authSessions.tokenHash, tokenHash));
}

export function setSessionCookie(
  response: NextResponse,
  rawToken: string,
  expiresAt: Date
): void {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

/** Verifica mismo origen en mutaciones autenticadas por cookie */
export function verifySameOrigin(request: NextRequest): boolean {
  const rawHost = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  const expectedHost = rawHost?.split(',')[0]?.trim().toLowerCase();
  if (!expectedHost) return false;

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  const referer = request.headers.get('referer');
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  return true;
}

export async function getCurrentSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const [row] = await db
    .select({
      user: {
        id: authUsers.id,
        email: authUsers.email,
        fullName: authUsers.fullName,
        role: authUsers.role,
        organizationId: authUsers.organizationId,
        ownerAccountId: authUsers.ownerAccountId,
        isActive: authUsers.isActive,
      },
    })
    .from(authSessions)
    .innerJoin(authUsers, eq(authSessions.userId, authUsers.id))
    .where(and(eq(authSessions.tokenHash, tokenHash), gt(authSessions.expiresAt, now)))
    .limit(1);

  if (!row || !row.user.isActive) return null;

  return {
    id: row.user.id,
    email: row.user.email,
    fullName: row.user.fullName,
    role: row.user.role,
    organizationId: row.user.organizationId,
    ownerAccountId: row.user.ownerAccountId,
  };
}

export async function requireWorkshopSession(allowedRoles?: WorkshopRole[]): Promise<
  | { session: SessionUser & { organizationId: string; role: WorkshopRole }; errorResponse: null }
  | { session: null; errorResponse: NextResponse }
> {
  const session = await getCurrentSession();
  if (!session) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Debes iniciar sesión para acceder a AutoRed Talleres.' },
        { status: 401 }
      ),
    };
  }

  if (session.role === 'GARAGE_OWNER' || !session.organizationId) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Acceso restringido a cuentas de taller.' },
        { status: 403 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Tu rol en el taller no tiene permiso para esta acción.' },
        { status: 403 }
      ),
    };
  }

  return {
    session: {
      ...session,
      organizationId: session.organizationId,
      role: session.role,
    },
    errorResponse: null,
  };
}

export async function requireGarageSession(): Promise<
  | { session: SessionUser & { ownerAccountId: string; role: 'GARAGE_OWNER' }; errorResponse: null }
  | { session: null; errorResponse: NextResponse }
> {
  const session = await getCurrentSession();
  if (!session) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Debes iniciar sesión para acceder a AutoRed Garage.' },
        { status: 401 }
      ),
    };
  }

  if (session.role !== 'GARAGE_OWNER' || !session.ownerAccountId) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Solo el propietario del vehículo puede acceder a su bóveda y gastos en Garage.' },
        { status: 403 }
      ),
    };
  }

  return {
    session: {
      ...session,
      ownerAccountId: session.ownerAccountId,
      role: 'GARAGE_OWNER',
    },
    errorResponse: null,
  };
}