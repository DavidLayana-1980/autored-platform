import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { assets, organizations, subWorkOrders, workOrders } from '@/db/schema';
import type { CompressedPhoto, SubOrderStatus } from '@/types/autored';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

    const body = (await request.json()) as {
      partnerReport?: string;
      partnerCost?: number | null;
      partnerPhotos?: CompressedPhoto[];
      status?: SubOrderStatus;
    };

    const [updated] = await db
      .update(subWorkOrders)
      .set({
        ...(body.partnerReport !== undefined ? { partnerReport: body.partnerReport } : {}),
        ...(body.partnerCost !== undefined
          ? {
              partnerCost:
                typeof body.partnerCost === 'number' && Number.isFinite(body.partnerCost)
                  ? body.partnerCost.toFixed(2)
                  : null,
            }
          : {}),
        ...(body.partnerPhotos !== undefined ? { partnerPhotos: body.partnerPhotos } : {}),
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

    if (!updated) {
      return NextResponse.json({ error: 'Suborden no encontrada.' }, { status: 404 });
    }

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