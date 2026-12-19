import { NextRequest, NextResponse } from 'next/server';
import { and, count, desc, eq, ne } from 'drizzle-orm';
import { db } from '@/db';
import { assets, customers, workOrders } from '@/db/schema';
import { requireWorkshopSession } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { normalizePlate } from '@/utils/whatsapp';

const LOOKUP_WINDOW_MS = 5 * 60 * 1000;
const MAX_LOOKUPS_PER_WINDOW = 60;

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await requireWorkshopSession();
  if (errorResponse) return errorResponse;

  try {
    const clientIp = getClientIp(request);
    const rate = checkRateLimit(
      `assets:lookup:${session.organizationId}:${clientIp}`,
      MAX_LOOKUPS_PER_WINDOW,
      LOOKUP_WINDOW_MS
    );
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas consultas de placa seguidas. Intenta en unos segundos.' },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds) },
        }
      );
    }

    const rawPlate = request.nextUrl.searchParams.get('plate') ?? '';
    const normalized = normalizePlate(rawPlate);

    if (normalized.length < 5 || normalized.length > 16) {
      return NextResponse.json({ found: false });
    }

    const [asset] = await db
      .select({
        id: assets.id,
        assetType: assets.assetType,
        plateNormalized: assets.plateNormalized,
        plateDisplay: assets.plateDisplay,
        vin: assets.vin,
        brand: assets.brand,
        model: assets.model,
        year: assets.year,
        fuelType: assets.fuelType,
        color: assets.color,
        passportToken: assets.passportToken,
      })
      .from(assets)
      .where(eq(assets.plateNormalized, normalized))
      .limit(1);

    if (!asset) {
      return NextResponse.json({ found: false });
    }

    // Historial estrictamente aislado al taller autenticado (jamás filtra clientes de otros talleres)
    const [lastOrgOrder] = await db
      .select({
        orderId: workOrders.id,
        usageReading: workOrders.usageReading,
        usageUnit: workOrders.usageUnit,
        createdAt: workOrders.createdAt,
        customerId: customers.id,
        customerFullName: customers.fullName,
        customerWhatsapp: customers.whatsappPhone,
      })
      .from(workOrders)
      .innerJoin(customers, eq(workOrders.customerId, customers.id))
      .where(
        and(
          eq(workOrders.assetId, asset.id),
          eq(workOrders.organizationId, session.organizationId),
          ne(workOrders.status, 'CANCELLED')
        )
      )
      .orderBy(desc(workOrders.createdAt))
      .limit(1);

    const [visitStats] = await db
      .select({ total: count() })
      .from(workOrders)
      .where(
        and(
          eq(workOrders.assetId, asset.id),
          eq(workOrders.organizationId, session.organizationId),
          ne(workOrders.status, 'CANCELLED')
        )
      );

    const visitCount = Number(visitStats?.total ?? 0);
    const hasWorkshopHistory = Boolean(lastOrgOrder && visitCount > 0);

    return NextResponse.json({
      found: true,
      hasWorkshopHistory,
      visitCount,
      lastVisitAt: lastOrgOrder ? lastOrgOrder.createdAt.toISOString() : null,
      lastUsageReading: lastOrgOrder?.usageReading ?? null,
      lastUsageUnit: lastOrgOrder?.usageUnit ?? null,
      asset: {
        id: asset.id,
        assetType: asset.assetType,
        plateNormalized: asset.plateNormalized,
        plateDisplay: asset.plateDisplay,
        vin: hasWorkshopHistory ? asset.vin : null,
        brand: asset.brand,
        model: asset.model,
        year: asset.year,
        fuelType: asset.fuelType,
        color: asset.color,
        passportToken: asset.passportToken,
      },
      customer: hasWorkshopHistory && lastOrgOrder
        ? {
            id: lastOrgOrder.customerId,
            fullName: lastOrgOrder.customerFullName,
            whatsappPhone: lastOrgOrder.customerWhatsapp,
          }
        : null,
    });
  } catch (error) {
    console.error('[GET /api/assets/lookup]', error);
    return NextResponse.json(
      { error: 'Error al consultar la placa.' },
      { status: 500 }
    );
  }
}