import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  clearSessionCookie,
  deleteSessionByRawToken,
  SESSION_COOKIE_NAME,
  verifySameOrigin,
} from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    if (!verifySameOrigin(request)) {
      return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
    }

    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (rawToken) {
      await deleteSessionByRawToken(rawToken);
    }

    const res = NextResponse.json({ ok: true });
    clearSessionCookie(res);
    return res;
  } catch (error) {
    console.error('[POST /api/auth/logout]', error);
    return NextResponse.json({ error: 'Error al cerrar sesión.' }, { status: 500 });
  }
}