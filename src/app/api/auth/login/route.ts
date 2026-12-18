import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { authUsers } from '@/db/garage-schema';
import {
  createSession,
  normalizeEmail,
  setSessionCookie,
  verifyPassword,
  verifySameOrigin,
} from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    if (!verifySameOrigin(request)) {
      return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
    }

    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };

    const email = normalizeEmail(body.email ?? '');
    const password = body.password ?? '';

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Ingresa tu correo y contraseña.' },
        { status: 400 }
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