import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { assets, organizations, subWorkOrders, workOrders } from '@/db/schema';
import type { CompressedPhoto, SubOrderStatus } from '@/types/autored';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALLOWED_PARTNER_STATUSES = new Set<SubOrderStatus>(['IN_PROGRESS', 'READY']);

function isSafePhotoUrl(url: string): boolean {
  const clean = url.trim();
  return (
    clean.startsWith('/api/uploads/') ||
    clean.startsWith('https://') ||
    clean.startsWith('data:image/')
  );
}

function sanitizePartnerPhotos(raw: unknown): CompressedPhoto[] | null {
  if (!Array.isArray(raw)) return null;
  const cleaned: CompressedPhoto[] = [];

  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<CompressedPhoto>;
    if (typeof candidate.url !== 'string' || !isSafePhotoUrl(candidate.url)) continue;

    cleaned.push({
      id: typeof candidate.id === 'string' && candidate.id.trim() ? candidate.id.slice(0, 64) : `sub-ph-${cleaned.length + 1}`,
      url: candidate.url.trim(),
      caption:
        typeof candidate.caption === 'string' && candidate.caption.trim()
          ? candidate.caption.trim().slice(0, 160)
          : 'Evidencia de especialista',
      originalKb:
        typeof candidate.originalKb === 'number' && Number.isFinite(candidate.originalKb)
          ? Math.max(1, Math.round(candidate.originalKb))
          : undefined,
      compressedKb:
        typeof candidate.compressedKb === 'number' && Number.isFinite(candidate.compressedKb)
          ? Math.max(1, Math.round(candidate.compressedKb))
          : 1,
      createdAt:
        typeof candidate.createdAt === 'string' && candidate.createdAt.trim()
          ? candidate.createdAt
          : new Date().toISOString(),
    });
  }

  return cleaned;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!UUID_REGEX.test(token)) {
      return NextResponse.json({ error: 'Enlace de suborden inválido.' }, { status: 404 });
    }

    // Privacidad bidireccional: NO hace join con customers ni commercial_line_items
    const [row] = await db
      .select({
        sub: subWorkOrders,
        orderNumber: workOrders.orderNumber,
        originWorkshop: {
          tradeName: organizations.tradeName,
          city: organizations.city,
          whatsappPhone: organizations.whatsappPhone,
        },
        asset: {
          brand: assets.brand,
          model: assets.model,
          year: assets.year,
          fuelType: assets.fuelType,
          plateDisplay: assets.plateDisplay,
        },
      })
      .from(subWorkOrders)
      .innerJoin(workOrders, eq(subWorkOrders.workOrderId, workOrders.id))
      .innerJoin(organizations, eq(subWorkOrders.originOrgId, organizations.id))
      .innerJoin(assets, eq(workOrders.assetId, assets.id))
      .where(eq(subWorkOrders.guestToken, token))
      .limit(1);

    if (!row) {
      return NextResponse.json({ error: 'Suborden no encontrada.' }, { status: 404 });
    }

    return NextResponse.json({
      id: row.sub.id,
      orderNumber: row.orderNumber,
      originWorkshop: row.originWorkshop,
      partnerName: row.sub.partnerName,
      hideCustomerIdentity: row.sub.hideCustomerIdentity,
      componentDescription: row.sub.componentDescription,
      technicalBrief: row.sub.technicalBrief,
      originPhotos: Array.isArray(row.sub.originPhotos)
        ? (row.sub.originPhotos as CompressedPhoto[])
        : [],
      partnerReport: row.sub.partnerReport ?? '',
      partnerPhotos: Array.isArray(row.sub.partnerPhotos)
        ? (row.sub.partnerPhotos as CompressedPhoto[])
        : [],
      partnerCost: row.sub.partnerCost !== null ? Number(row.sub.partnerCost) : null,
      status: row.sub.status,
      vehicleReference: {
        brand: row.asset.brand,
        model: row.asset.model,
        year: row.asset.year,
        fuelType: row.asset.fuelType,
        plateDisplay: row.sub.hideCustomerIdentity ? null : row.asset.plateDisplay,
      },
    });
  } catch (error) {
    console.error('[GET /api/public/sub/[token]]', error);
    return NextResponse.json({ error: 'Error al consultar la suborden.' }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!UUID_REGEX.test(token)) {
      return NextResponse.json({ error: 'Enlace inválido.' }, { status: 404 });
    }

    const [existing] = await db
      .select({ id: subWorkOrders.id, status: subWorkOrders.status })
      .from(subWorkOrders)
      .where(eq(subWorkOrders.guestToken, token))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'Suborden no encontrada.' }, { status: 404 });
    }

    if (existing.status === 'SETTLED') {
      return NextResponse.json(
        { error: 'Esta suborden ya fue liquidada y cerrada por el taller origen.' },
        { status: 409 }
      );
    }

    const body = (await request.json()) as {
      partnerReport?: string;
      partnerCost?: number | null;
      partnerPhotos?: unknown;
      status?: SubOrderStatus;
    };

    if (body.status !== undefined && !ALLOWED_PARTNER_STATUSES.has(body.status)) {
      return NextResponse.json(
        { error: 'Estado inválido para actualización del especialista.' },
        { status: 400 }
      );
    }

    let formattedCost: string | null | undefined = undefined;
    if (body.partnerCost !== undefined) {
      if (body.partnerCost === null) {
        formattedCost = null;
      } else if (
        typeof body.partnerCost === 'number' &&
        Number.isFinite(body.partnerCost) &&
        body.partnerCost >= 0
      ) {
        formattedCost = body.partnerCost.toFixed(2);
      } else {
        return NextResponse.json(
          { error: 'El costo inter-taller debe ser un valor numérico mayor o igual a 0.' },
          { status: 400 }
        );
      }
    }

    let safePhotos: CompressedPhoto[] | undefined = undefined;
    if (body.partnerPhotos !== undefined) {
      const sanitized = sanitizePartnerPhotos(body.partnerPhotos);
      if (!sanitized) {
        return NextResponse.json(
          { error: 'El formato de evidencias fotográficas es inválido.' },
          { status: 400 }
        );
      }
      safePhotos = sanitized;
    }

    const [updated] = await db
      .update(subWorkOrders)
      .set({
        ...(body.partnerReport !== undefined
          ? { partnerReport: String(body.partnerReport).slice(0, 4000) }
          : {}),
        ...(formattedCost !== undefined ? { partnerCost: formattedCost } : {}),
        ...(safePhotos !== undefined ? { partnerPhotos: safePhotos } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        updatedAt: new Date(),
      })
      .where(eq(subWorkOrders.guestToken, token))
      .returning({
        id: subWorkOrders.id,
        status: subWorkOrders.status,
        partnerCost: subWorkOrders.partnerCost,
        partnerReport: subWorkOrders.partnerReport,
      });

    return NextResponse.json({
      subOrder: {
        ...updated,
        partnerCost: updated.partnerCost !== null ? Number(updated.partnerCost) : null,
      },
    });
  } catch (error) {
    console.error('[PATCH /api/public/sub/[token]]', error);
    return NextResponse.json({ error: 'No se pudo actualizar la suborden.' }, { status: 500 });
  }
}