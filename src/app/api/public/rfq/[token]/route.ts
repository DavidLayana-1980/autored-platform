import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import {
  organizations,
  partsQuoteOffers,
  partsQuoteRequests,
  workOrders,
} from '@/db/schema';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_QUALITIES = new Set(['OEM_ORIGINAL', 'AFTERMARKET_AAA', 'USED_VERIFIED'] as const);
type PartQuality = 'OEM_ORIGINAL' | 'AFTERMARKET_AAA' | 'USED_VERIFIED';

const RFQ_WINDOW_MS = 15 * 60 * 1000;
const MAX_OFFERS_PER_TOKEN_IP = 10;
const MAX_OFFERS_PER_IP = 30;

function formatRetryMinutes(seconds: number): string {
  const mins = Math.max(1, Math.ceil(seconds / 60));
  return mins === 1 ? '1 minuto' : `${mins} minutos`;
}

/**
 * Enlace público RFQ para almacenes de repuestos (sin login).
 * Nunca expone ofertas de otros proveedores ni datos del cliente final.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!UUID_REGEX.test(token)) {
      return NextResponse.json({ error: 'Solicitud de cotización inválida.' }, { status: 404 });
    }

    const [row] = await db
      .select({
        req: partsQuoteRequests,
        orderNumber: workOrders.orderNumber,
        workshop: {
          tradeName: organizations.tradeName,
          city: organizations.city,
          whatsappPhone: organizations.whatsappPhone,
        },
      })
      .from(partsQuoteRequests)
      .innerJoin(workOrders, eq(partsQuoteRequests.workOrderId, workOrders.id))
      .innerJoin(organizations, eq(partsQuoteRequests.organizationId, organizations.id))
      .where(eq(partsQuoteRequests.id, token))
      .limit(1);

    if (!row) {
      return NextResponse.json({ error: 'Cotización no encontrada.' }, { status: 404 });
    }

    return NextResponse.json({
      id: row.req.id,
      orderNumber: row.orderNumber,
      partDescription: row.req.partDescription,
      oemCode: row.req.oemCode,
      quantity: row.req.quantity,
      vehicleReference: row.req.vehicleReference,
      status: row.req.status,
      createdAt: row.req.createdAt.toISOString(),
      workshop: row.workshop,
    });
  } catch (error) {
    console.error('[GET /api/public/rfq/[token]]', error);
    return NextResponse.json(
      { error: 'Error al consultar la solicitud de cotización.' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!UUID_REGEX.test(token)) {
      return NextResponse.json({ error: 'Solicitud inválida.' }, { status: 404 });
    }

    const clientIp = getClientIp(request);
    const ipLimit = checkRateLimit(`rfq:ip:${clientIp}`, MAX_OFFERS_PER_IP, RFQ_WINDOW_MS);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        {
          error: `Has enviado demasiadas cotizaciones seguidas. Intenta nuevamente en ${formatRetryMinutes(ipLimit.retryAfterSeconds)}.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) },
        }
      );
    }

    const tokenLimit = checkRateLimit(
      `rfq:token:${clientIp}:${token}`,
      MAX_OFFERS_PER_TOKEN_IP,
      RFQ_WINDOW_MS
    );
    if (!tokenLimit.allowed) {
      return NextResponse.json(
        {
          error: `Demasiados envíos para esta cotización. Intenta nuevamente en ${formatRetryMinutes(tokenLimit.retryAfterSeconds)}.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(tokenLimit.retryAfterSeconds) },
        }
      );
    }

    const [rfq] = await db
      .select()
      .from(partsQuoteRequests)
      .where(eq(partsQuoteRequests.id, token))
      .limit(1);

    if (!rfq) {
      return NextResponse.json({ error: 'Solicitud de cotización no encontrada.' }, { status: 404 });
    }

    if (rfq.status === 'AWARDED' || rfq.status === 'CANCELLED') {
      return NextResponse.json(
        { error: 'Esta solicitud de cotización ya fue cerrada por el taller.' },
        { status: 409 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      supplierName?: unknown;
      supplierCity?: unknown;
      supplierWhatsapp?: unknown;
      brandOffered?: unknown;
      quality?: unknown;
      unitCost?: unknown;
      deliveryHours?: unknown;
      warrantyMonths?: unknown;
      inStock?: unknown;
      notes?: unknown;
    };

    const supplierName =
      typeof body.supplierName === 'string' ? body.supplierName.trim().slice(0, 140) : '';
    const supplierCity =
      typeof body.supplierCity === 'string' && body.supplierCity.trim()
        ? body.supplierCity.trim().slice(0, 80)
        : 'Quito';
    const supplierWhatsapp =
      typeof body.supplierWhatsapp === 'string'
        ? body.supplierWhatsapp.replace(/\D/g, '').slice(0, 15)
        : '';
    const brandOffered =
      typeof body.brandOffered === 'string' ? body.brandOffered.trim().slice(0, 120) : '';
    const notes =
      typeof body.notes === 'string' && body.notes.trim()
        ? body.notes.trim().slice(0, 600)
        : null;

    const unitCost = Number(body.unitCost);
    if (
      !supplierName ||
      supplierWhatsapp.length < 7 ||
      !brandOffered ||
      !Number.isFinite(unitCost) ||
      unitCost <= 0 ||
      unitCost > 999999
    ) {
      return NextResponse.json(
        {
          error:
            'Almacén, WhatsApp válido (mín. 7 dígitos), marca ofrecida y precio taller válido son obligatorios.',
        },
        { status: 400 }
      );
    }

    const rawQuality = typeof body.quality === 'string' ? body.quality : '';
    const quality: PartQuality = VALID_QUALITIES.has(rawQuality as PartQuality)
      ? (rawQuality as PartQuality)
      : 'AFTERMARKET_AAA';

    const deliveryHours = Math.min(720, Math.max(1, Math.round(Number(body.deliveryHours) || 2)));
    const warrantyMonths = Math.min(120, Math.max(0, Math.round(Number(body.warrantyMonths) || 6)));

    const [created] = await db
      .insert(partsQuoteOffers)
      .values({
        requestId: rfq.id,
        supplierName,
        supplierCity,
        supplierWhatsapp,
        brandOffered,
        quality,
        unitCost: unitCost.toFixed(2),
        deliveryHours,
        warrantyMonths,
        inStock: body.inStock !== false,
        notes,
      })
      .returning();

    if (rfq.status === 'OPEN') {
      await db
        .update(partsQuoteRequests)
        .set({ status: 'COMPARING' })
        .where(eq(partsQuoteRequests.id, rfq.id));
    }

    return NextResponse.json(
      {
        offer: {
          ...created,
          unitCost: Number(created.unitCost),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[POST /api/public/rfq/[token]]', error);
    return NextResponse.json(
      { error: 'No se pudo registrar tu cotización.' },
      { status: 500 }
    );
  }
}