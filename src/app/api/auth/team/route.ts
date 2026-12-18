import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { authSessions, authUsers } from '@/db/garage-schema';
import {
  hashPassword,
  MAX_PASSWORD_LENGTH,
  normalizeEmail,
  requireWorkshopSession,
  verifySameOrigin,
  WorkshopRole,
} from '@/lib/auth';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ASSIGNABLE_ROLES = new Set<WorkshopRole>([
  'WORKSHOP_OWNER',
  'WORKSHOP_ADVISOR',
  'WORKSHOP_TECHNICIAN',
]);

export async function GET() {
  const { session, errorResponse } = await requireWorkshopSession(['WORKSHOP_OWNER']);
  if (errorResponse) return errorResponse;

  try {
    const members = await db
      .select({
        id: authUsers.id,
        fullName: authUsers.fullName,
        email: authUsers.email,
        role: authUsers.role,
        isActive: authUsers.isActive,
        createdAt: authUsers.createdAt,
      })
      .from(authUsers)
      .where(eq(authUsers.organizationId, session.organizationId))
      .orderBy(desc(authUsers.createdAt));

    return NextResponse.json({ members });
  } catch (error) {
    console.error('[GET /api/auth/team]', error);
    return NextResponse.json({ error: 'Error al listar el equipo del taller.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireWorkshopSession(['WORKSHOP_OWNER']);
  if (errorResponse) return errorResponse;

  try {
    const body = (await request.json()) as {
      fullName?: string;
      email?: string;
      password?: string;
      role?: WorkshopRole;
    };

    const fullName = body.fullName?.trim() ?? '';
    const email = normalizeEmail(body.email ?? '');
    const password = body.password ?? '';
    const role: WorkshopRole =
      body.role && ASSIGNABLE_ROLES.has(body.role) ? body.role : 'WORKSHOP_TECHNICIAN';

    if (
      !fullName ||
      !email ||
      !email.includes('@') ||
      password.length < 8 ||
      password.length > MAX_PASSWORD_LENGTH
    ) {
      return NextResponse.json(
        {
          error:
            'Nombre, correo válido y contraseña entre 8 y 128 caracteres son obligatorios.',
        },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select({ id: authUsers.id })
      .from(authUsers)
      .where(eq(authUsers.email, email))
      .limit(1);

    if (existing) {
      return NextResponse.json(
        { error: 'Ya existe un usuario con ese correo.' },
        { status: 409 }
      );
    }

    const [member] = await db
      .insert(authUsers)
      .values({
        email,
        passwordHash: hashPassword(password),
        fullName,
        role,
        organizationId: session.organizationId,
        ownerAccountId: null,
        isActive: true,
      })
      .returning({
        id: authUsers.id,
        fullName: authUsers.fullName,
        email: authUsers.email,
        role: authUsers.role,
        isActive: authUsers.isActive,
        createdAt: authUsers.createdAt,
      });

    return NextResponse.json({ member }, { status: 201 });
  } catch (error) {
    console.error('[POST /api/auth/team]', error);
    return NextResponse.json({ error: 'No se pudo crear el integrante.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireWorkshopSession(['WORKSHOP_OWNER']);
  if (errorResponse) return errorResponse;

  try {
    const body = (await request.json()) as {
      memberId?: string;
      role?: WorkshopRole;
      isActive?: boolean;
    };

    if (!body.memberId || !UUID_REGEX.test(body.memberId)) {
      return NextResponse.json({ error: 'ID de integrante inválido.' }, { status: 400 });
    }

    if (body.memberId === session.id && body.isActive === false) {
      return NextResponse.json(
        { error: 'No puedes desactivar tu propia cuenta de dueño.' },
        { status: 400 }
      );
    }

    if (body.memberId === session.id && body.role && body.role !== 'WORKSHOP_OWNER') {
      return NextResponse.json(
        { error: 'No puedes quitarte tu propio rol de dueño del taller.' },
        { status: 400 }
      );
    }

    const updates: { role?: WorkshopRole; isActive?: boolean } = {};
    if (body.role && ASSIGNABLE_ROLES.has(body.role)) {
      updates.role = body.role;
    }
    if (typeof body.isActive === 'boolean') {
      updates.isActive = body.isActive;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: 'Debes indicar un rol o estado válido para actualizar.' },
        { status: 400 }
      );
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(authUsers)
        .set(updates)
        .where(
          and(
            eq(authUsers.id, body.memberId!),
            eq(authUsers.organizationId, session.organizationId)
          )
        )
        .returning({
          id: authUsers.id,
          fullName: authUsers.fullName,
          email: authUsers.email,
          role: authUsers.role,
          isActive: authUsers.isActive,
        });

      if (!row) return null;

      if (updates.isActive === false) {
        await tx.delete(authSessions).where(eq(authSessions.userId, row.id));
      }

      return row;
    });

    if (!updated) {
      return NextResponse.json({ error: 'Integrante no encontrado.' }, { status: 404 });
    }

    return NextResponse.json({ member: updated });
  } catch (error) {
    console.error('[PATCH /api/auth/team]', error);
    return NextResponse.json({ error: 'No se pudo actualizar el integrante.' }, { status: 500 });
  }
}