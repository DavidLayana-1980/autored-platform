import { NextRequest, NextResponse } from 'next/server';
import { eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { authUsers, ownerAccounts } from '@/db/garage-schema';
import { organizations } from '@/db/schema';
import {
  createSession,
  hashPassword,
  MAX_PASSWORD_LENGTH,
  normalizeEmail,
  setSessionCookie,
  verifySameOrigin,
} from '@/lib/auth';
import { ensurePilotSeedData } from '@/lib/bootstrapDb';

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; cause?: { code?: string } };
  return err.code === '23505' || err.cause?.code === '23505';
}

export async function POST(request: NextRequest) {
  try {
    if (!verifySameOrigin(request)) {
      return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
    }

    const body = (await request.json()) as {
      accountType?: 'WORKSHOP' | 'GARAGE';
      fullName?: string;
      email?: string;
      password?: string;
      whatsappPhone?: string;
      city?: string;
      workshopName?: string;
      ruc?: string;
      claimPilotWorkspace?: boolean;
    };

    const accountType = body.accountType === 'GARAGE' ? 'GARAGE' : 'WORKSHOP';
    const email = normalizeEmail(body.email ?? '');
    const password = body.password ?? '';
    const fullName = body.fullName?.trim() ?? '';
    const shouldClaimPilotWorkspace = body.claimPilotWorkspace === true;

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
        { error: 'Ya existe una cuenta registrada con ese correo.' },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(password);
    const cleanPhone = (body.whatsappPhone ?? '').replace(/\D/g, '').slice(0, 20) || '0990000000';
    const city = body.city?.trim() || 'Quito';

    if (accountType === 'WORKSHOP') {
      const existingWorkshopUsers = await db
        .select({ id: authUsers.id })
        .from(authUsers)
        .where(
          inArray(authUsers.role, [
            'WORKSHOP_OWNER',
            'WORKSHOP_ADVISOR',
            'WORKSHOP_TECHNICIAN',
          ])
        )
        .limit(1);

      let organizationId: string;

      // Solo vincula datos de muestra si se solicita explícitamente en la primera instalación
      if (existingWorkshopUsers.length === 0 && shouldClaimPilotWorkspace) {
        const pilot = await ensurePilotSeedData();
        organizationId = pilot.organizationId;
      } else {
        const tradeName = body.workshopName?.trim() || `Taller de ${fullName}`;
        const cleanRuc = (body.ruc ?? '').replace(/\D/g, '').slice(0, 13) || null;
        const [newOrg] = await db
          .insert(organizations)
          .values({
            tradeName,
            legalName: tradeName,
            ruc: cleanRuc,
            taxRegime: 'RIMPE_EMPRENDEDOR',
            city,
            whatsappPhone: cleanPhone,
            defaultWorkflow: 'DIAGNOSTIC',
            defaultUsageUnit: 'KM',
            specialties: ['Mecánica General', 'Diagnóstico OBD2', 'Enderezada y Pintura'],
            capabilities: {
              subOrders: true,
              benchParts: true,
              stagePipeline: false,
              inventory: true,
              fleets: true,
              partsRfq: true,
              insurance: true,
              sriBilling: true,
              privateLibrary: true,
            },
            isPublicListed: true,
            isVerified: false,
            acceptsSubOrders: true,
          })
          .returning({ id: organizations.id });
        organizationId = newOrg.id;
      }

      const [user] = await db
        .insert(authUsers)
        .values({
          email,
          passwordHash,
          fullName,
          role: 'WORKSHOP_OWNER',
          organizationId,
          ownerAccountId: null,
          isActive: true,
        })
        .returning({
          id: authUsers.id,
          email: authUsers.email,
          fullName: authUsers.fullName,
          role: authUsers.role,
          organizationId: authUsers.organizationId,
          ownerAccountId: authUsers.ownerAccountId,
        });

      const { rawToken, expiresAt } = await createSession(user.id);
      const res = NextResponse.json({ user }, { status: 201 });
      setSessionCookie(res, rawToken, expiresAt);
      return res;
    }

    // Registro propietario AutoRed Garage (B2C)
    const existingGarageUsers = await db
      .select({ id: authUsers.id })
      .from(authUsers)
      .where(eq(authUsers.role, 'GARAGE_OWNER'))
      .limit(1);

    let ownerAccountId: string;

    if (existingGarageUsers.length === 0 && shouldClaimPilotWorkspace) {
      const pilot = await ensurePilotSeedData();
      ownerAccountId = pilot.ownerId;
      await db
        .update(ownerAccounts)
        .set({
          fullName,
          email,
          whatsappPhone: cleanPhone,
          city,
        })
        .where(eq(ownerAccounts.id, ownerAccountId));
    } else {
      // Si ya existe un ownerAccount huérfano con ese correo (ej. del seed inicial), se reutiliza
      const [existingOwnerByEmail] = await db
        .select({ id: ownerAccounts.id })
        .from(ownerAccounts)
        .where(eq(ownerAccounts.email, email))
        .limit(1);

      if (existingOwnerByEmail) {
        const [linkedAuth] = await db
          .select({ id: authUsers.id })
          .from(authUsers)
          .where(eq(authUsers.ownerAccountId, existingOwnerByEmail.id))
          .limit(1);

        if (linkedAuth) {
          return NextResponse.json(
            { error: 'Ya existe una cuenta de Garage asociada a ese correo.' },
            { status: 409 }
          );
        }

        ownerAccountId = existingOwnerByEmail.id;
        await db
          .update(ownerAccounts)
          .set({
            fullName,
            whatsappPhone: cleanPhone,
            city,
          })
          .where(eq(ownerAccounts.id, ownerAccountId));
      } else {
        const [newOwner] = await db
          .insert(ownerAccounts)
          .values({
            fullName,
            email,
            whatsappPhone: cleanPhone,
            city,
          })
          .returning({ id: ownerAccounts.id });
        ownerAccountId = newOwner.id;
      }
    }

    const [user] = await db
      .insert(authUsers)
      .values({
        email,
        passwordHash,
        fullName,
        role: 'GARAGE_OWNER',
        organizationId: null,
        ownerAccountId,
        isActive: true,
      })
      .returning({
        id: authUsers.id,
        email: authUsers.email,
        fullName: authUsers.fullName,
        role: authUsers.role,
        organizationId: authUsers.organizationId,
        ownerAccountId: authUsers.ownerAccountId,
      });

    const { rawToken, expiresAt } = await createSession(user.id);
    const res = NextResponse.json({ user }, { status: 201 });
    setSessionCookie(res, rawToken, expiresAt);
    return res;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return NextResponse.json(
        { error: 'Ya existe una cuenta registrada con ese correo.' },
        { status: 409 }
      );
    }
    console.error('[POST /api/auth/register]', error);
    return NextResponse.json(
      { error: 'No se pudo completar el registro.' },
      { status: 500 }
    );
  }
}