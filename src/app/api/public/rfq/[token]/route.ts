import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import {
  organizations,
  partsQuoteOffers,
  partsQuoteRequests,
  workOrders,
} from '@/db/schema';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_QUALITIES = new Set(['OEM_ORIGINAL', 'AFTERMARKET_AAA', 'USED_VERIFIED'] as const);
type PartQuality = 'OEM_ORIGINAL' | 'AFTERMARKET_AAA' | 'USED_VERIFIED';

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

    const body = (await request.json()) as {
      supplierName?: string;
      supplierCity?: string;
      supplierWhatsapp?: string;
      brandOffered?: string;
      quality?: PartQuality;
      unitCost?: number;
      deliveryHours?: number;
      warrantyMonths?: number;
      inStock?: boolean;
      notes?: string;
    };

    const unitCost = Number(body.unitCost);
    if (
      !body.supplierName?.trim() ||
      !body.supplierWhatsapp?.trim() ||
      !body.brandOffered?.trim() ||
      !Number.isFinite(unitCost) ||
      unitCost <= 0
    ) {
      return NextResponse.json(
        { error: 'Almacén, WhatsApp, marca ofrecida y precio taller válido son obligatorios.' },
        { status: 400 }
      );
    }

    const quality: PartQuality =
      body.quality && VALID_QUALITIES.has(body.quality) ? body.quality : 'AFTERMARKET_AAA';

    const [created] = await db
      .insert(partsQuoteOffers)
      .values({
        requestId: rfq.id,
        supplierName: body.supplierName.trim(),
        supplierCity: body.supplierCity?.trim() || 'Quito',
        supplierWhatsapp: body.supplierWhatsapp.replace(/\D/g, ''),
        brandOffered: body.brandOffered.trim(),
        quality,
        unitCost: unitCost.toFixed(2),
        deliveryHours: Math.max(1, Math.round(Number(body.deliveryHours) || 2)),
        warrantyMonths: Math.max(0, Math.round(Number(body.warrantyMonths) || 6)),
        inStock: body.inStock !== false,
        notes: body.notes?.trim() || null,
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