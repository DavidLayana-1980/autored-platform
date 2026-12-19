import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { authUsers } from '@/db/garage-schema';
import {
  createSession,
  MAX_PASSWORD_LENGTH,
  normalizeEmail,
  setSessionCookie,
  verifyPassword,
  verifySameOrigin,
} from '@/lib/auth';
import { checkRateLimit, getClientIp, resetRateLimit } from '@/lib/rateLimit';

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_PER_IP = 25;
const MAX_ATTEMPTS_PER_ACCOUNT = 10;

function formatRetryMinutes(seconds: number): string {
  const mins = Math.max(1, Math.ceil(seconds / 60));
  return mins === 1 ? '1 minuto' : `${mins} minutos`;
}

export async function POST(request: NextRequest) {
  try {
    if (!verifySameOrigin(request)) {
      return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
    }

    const clientIp = getClientIp(request);
    const ipLimit = checkRateLimit(
      `login:ip:${clientIp}`,
      MAX_ATTEMPTS_PER_IP,
      LOGIN_WINDOW_MS
    );
    if (!ipLimit.allowed) {
      return NextResponse.json(
        {
          error: `Demasiados intentos de inicio de sesión. Intenta nuevamente en ${formatRetryMinutes(ipLimit.retryAfterSeconds)}.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) },
        }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      email?: unknown;
      password?: unknown;
    };
    const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Ingresa tu correo y contraseña.' },
        { status: 400 }
      );
    }

    const accountLimitKey = `login:acct:${clientIp}:${email.slice(0, 120)}`;
    const accountLimit = checkRateLimit(
      accountLimitKey,
      MAX_ATTEMPTS_PER_ACCOUNT,
      LOGIN_WINDOW_MS
    );
    if (!accountLimit.allowed) {
      return NextResponse.json(
        {
          error: `Demasiados intentos fallidos para esta cuenta. Intenta nuevamente en ${formatRetryMinutes(accountLimit.retryAfterSeconds)}.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(accountLimit.retryAfterSeconds) },
        }
      );
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: 'Correo o contraseña incorrectos.' },
        { status: 401 }
      );
    }

    const [user] = await db
      .select()
      .from(authUsers)
      .where(eq(authUsers.email, email))
      .limit(1);

    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        { error: 'Correo o contraseña incorrectos.' },
        { status: 401 }
      );
    }

    resetRateLimit(accountLimitKey);

    const { rawToken, expiresAt } = await createSession(user.id);
    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        organizationId: user.organizationId,
        ownerAccountId: user.ownerAccountId,
      },
    });
    setSessionCookie(res, rawToken, expiresAt);
    return res;
  } catch (error) {
    console.error('[POST /api/auth/login]', error);
    return NextResponse.json({ error: 'Error al iniciar sesión.' }, { status: 500 });
  }
}