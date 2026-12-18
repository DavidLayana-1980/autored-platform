import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { ownerAlerts, ownerDocumentVault, ownerVehicles } from '@/db/garage-schema';
import { requireGarageSession, verifySameOrigin } from '@/lib/auth';
import type { GarageAlertType, GarageDocumentType } from '@/types/garage';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const VALID_DOC_TYPES = new Set<GarageDocumentType>([
  'MATRICULA',
  'RTV_CERTIFICADO',
  'POLIZA_SEGURO',
  'LICENCIA',
  'FACTURA_COMPRA',
  'OTRO',
]);

const VALID_ALERT_TYPES = new Set<GarageAlertType>([
  'RTV',
  'MATRICULA',
  'INSURANCE',
  'MAINTENANCE',
]);

function isSafeFileUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  if (trimmed.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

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
        and(
          eq(ownerVehicles.ownerAccountId, ownerId),
          eq(ownerVehicles.assetId, body.assetId),
          eq(ownerVehicles.isActive, true)
        )
      )
      .limit(1);

    if (!owned) {
      return NextResponse.json({ error: 'Vehículo no autorizado.' }, { status: 403 });
    }

    if (body.kind === 'DOCUMENT') {
      if (!VALID_DOC_TYPES.has(body.docType)) {
        return NextResponse.json({ error: 'Tipo de documento inválido.' }, { status: 400 });
      }
      const fileUrl = body.fileUrl ?? '';
      if (!isSafeFileUrl(fileUrl)) {
        return NextResponse.json({ error: 'URL de documento no permitida.' }, { status: 400 });
      }
      const expiresOn =
        body.expiresOn && ISO_DATE_REGEX.test(body.expiresOn) ? body.expiresOn : null;

      const [created] = await db
        .insert(ownerDocumentVault)
        .values({
          ownerAccountId: ownerId,
          assetId: body.assetId,
          docType: body.docType,
          title: body.title.trim(),
          fileUrl,
          expiresOn,
        })
        .returning();
      return NextResponse.json({ document: created }, { status: 201 });
    }

    if (body.kind === 'ALERT') {
      if (!VALID_ALERT_TYPES.has(body.alertType)) {
        return NextResponse.json({ error: 'Tipo de alerta inválido.' }, { status: 400 });
      }
      const dueDate = body.dueDate && ISO_DATE_REGEX.test(body.dueDate) ? body.dueDate : null;
      const dueKm =
        typeof body.dueKm === 'number' && Number.isFinite(body.dueKm) && body.dueKm >= 0
          ? Math.round(body.dueKm)
          : null;

      const [createdAlert] = await db
        .insert(ownerAlerts)
        .values({
          ownerAccountId: ownerId,
          assetId: body.assetId,
          alertType: body.alertType,
          title: body.title.trim(),
          dueDate,
          dueKm,
          isResolved: false,
        })
        .returning();
      return NextResponse.json({ alert: createdAlert }, { status: 201 });
    }

    return NextResponse.json({ error: 'Tipo de registro no soportado.' }, { status: 400 });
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

    if (
      !body.alertId ||
      !UUID_REGEX.test(body.alertId) ||
      typeof body.isResolved !== 'boolean'
    ) {
      return NextResponse.json({ error: 'Datos de alerta inválidos.' }, { status: 400 });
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