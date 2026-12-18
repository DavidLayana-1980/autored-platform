import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { ownerAlerts, ownerDocumentVault, ownerVehicles } from '@/db/garage-schema';
import { requireGarageSession, verifySameOrigin } from '@/lib/auth';
import type { GarageAlertType, GarageDocumentType } from '@/types/garage';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireGarageSession();
  if (errorResponse) return errorResponse;

  try {
    const ownerId = session.ownerAccountId;
    const body = (await request.json()) as
      | {
          kind: 'DOCUMENT';
          assetId: string;
          docType: GarageDocumentType;
          title: string;
          fileUrl: string;
          expiresOn?: string;
        }
      | {
          kind: 'ALERT';
          assetId: string;
          alertType: GarageAlertType;
          title: string;
          dueDate?: string;
          dueKm?: number;
        };

    if (!body.assetId || !UUID_REGEX.test(body.assetId) || !body.title?.trim()) {
      return NextResponse.json({ error: 'Datos inválidos.' }, { status: 400 });
    }

    const [owned] = await db
      .select({ id: ownerVehicles.id })
      .from(ownerVehicles)
      .where(
        and(eq(ownerVehicles.ownerAccountId, ownerId), eq(ownerVehicles.assetId, body.assetId))
      )
      .limit(1);

    if (!owned) {
      return NextResponse.json({ error: 'Vehículo no autorizado.' }, { status: 403 });
    }

    if (body.kind === 'DOCUMENT') {
      const [created] = await db
        .insert(ownerDocumentVault)
        .values({
          ownerAccountId: ownerId,
          assetId: body.assetId,
          docType: body.docType,
          title: body.title.trim(),
          fileUrl: body.fileUrl || '',
          expiresOn: body.expiresOn || null,
        })
        .returning();
      return NextResponse.json({ document: created }, { status: 201 });
    }

    const [createdAlert] = await db
      .insert(ownerAlerts)
      .values({
        ownerAccountId: ownerId,
        assetId: body.assetId,
        alertType: body.alertType,
        title: body.title.trim(),
        dueDate: body.dueDate || null,
        dueKm: body.dueKm ?? null,
        isResolved: false,
      })
      .returning();

    return NextResponse.json({ alert: createdAlert }, { status: 201 });
  } catch (error) {
    console.error('[POST /api/garage/vault]', error);
    return NextResponse.json({ error: 'Error al guardar en bóveda/alertas.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireGarageSession();
  if (errorResponse) return errorResponse;

  try {
    const ownerId = session.ownerAccountId;
    const body = (await request.json()) as {
      alertId: string;
      isResolved: boolean;
    };

    if (!body.alertId || !UUID_REGEX.test(body.alertId)) {
      return NextResponse.json({ error: 'ID de alerta inválido.' }, { status: 400 });
    }

    const [updated] = await db
      .update(ownerAlerts)
      .set({ isResolved: body.isResolved })
      .where(and(eq(ownerAlerts.id, body.alertId), eq(ownerAlerts.ownerAccountId, ownerId)))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: 'Alerta no encontrada.' }, { status: 404 });
    }

    return NextResponse.json({ alert: updated });
  } catch (error) {
    console.error('[PATCH /api/garage/vault]', error);
    return NextResponse.json({ error: 'Error al actualizar alerta.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireGarageSession();
  if (errorResponse) return errorResponse;

  try {
    const ownerId = session.ownerAccountId;
    const id = request.nextUrl.searchParams.get('id');

    if (!id || !UUID_REGEX.test(id)) {
      return NextResponse.json({ error: 'ID inválido.' }, { status: 400 });
    }

    const deleted = await db
      .delete(ownerDocumentVault)
      .where(and(eq(ownerDocumentVault.id, id), eq(ownerDocumentVault.ownerAccountId, ownerId)))
      .returning({ id: ownerDocumentVault.id });

    if (deleted.length === 0) {
      return NextResponse.json({ error: 'Documento no encontrado.' }, { status: 404 });
    }

    return NextResponse.json({ deletedId: deleted[0].id });
  } catch (error) {
    console.error('[DELETE /api/garage/vault]', error);
    return NextResponse.json({ error: 'Error al eliminar documento.' }, { status: 500 });
  }
}