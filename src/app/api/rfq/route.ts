import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { partsQuoteOffers, partsQuoteRequests, workOrders } from '@/db/schema';
import { requireWorkshopSession, verifySameOrigin } from '@/lib/auth';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  const { session, errorResponse } = await requireWorkshopSession([
    'WORKSHOP_OWNER',
    'WORKSHOP_ADVISOR',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const organizationId = session.organizationId;

    const reqRows = await db
      .select({
        req: partsQuoteRequests,
        orderNumber: workOrders.orderNumber,
      })
      .from(partsQuoteRequests)
      .innerJoin(workOrders, eq(partsQuoteRequests.workOrderId, workOrders.id))
      .where(eq(partsQuoteRequests.organizationId, organizationId))
      .orderBy(desc(partsQuoteRequests.createdAt));

    const reqIds = reqRows.map((r) => r.req.id);
    const offerRows =
      reqIds.length > 0
        ? await db
            .select()
            .from(partsQuoteOffers)
            .where(inArray(partsQuoteOffers.requestId, reqIds))
            .orderBy(desc(partsQuoteOffers.createdAt))
        : [];

    return NextResponse.json({
      organizationId,
      requests: reqRows.map(({ req, orderNumber }) => ({
        id: req.id,
        workOrderId: req.workOrderId,
        orderNumber,
        partDescription: req.partDescription,
        oemCode: req.oemCode ?? undefined,
        quantity: req.quantity,
        vehicleReference: req.vehicleReference,
        status: req.status,
        awardedOfferId: req.awardedOfferId ?? undefined,
        createdAt: req.createdAt.toISOString(),
        offers: offerRows
          .filter((o) => o.requestId === req.id)
          .map((o) => ({
            id: o.id,
            supplierName: o.supplierName,
            supplierCity: o.supplierCity,
            supplierWhatsapp: o.supplierWhatsapp,
            brandOffered: o.brandOffered,
            quality: o.quality,
            unitCost: Number(o.unitCost),
            deliveryHours: o.deliveryHours,
            warrantyMonths: o.warrantyMonths,
            inStock: o.inStock,
            notes: o.notes ?? undefined,
            createdAt: o.createdAt.toISOString(),
          })),
      })),
    });
  } catch (error) {
    console.error('[GET /api/rfq]', error);
    return NextResponse.json(
      { error: 'Error al listar cotizaciones de repuestos.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireWorkshopSession([
    'WORKSHOP_OWNER',
    'WORKSHOP_ADVISOR',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const organizationId = session.organizationId;
    const body = (await request.json()) as {
      workOrderId: string;
      partDescription: string;
      oemCode?: string;
      quantity?: number;
      vehicleReference: string;
    };

    if (
      !body.workOrderId ||
      !UUID_REGEX.test(body.workOrderId) ||
      !body.partDescription?.trim() ||
      !body.vehicleReference?.trim()
    ) {
      return NextResponse.json(
        { error: 'Orden de trabajo, repuesto y vehículo son obligatorios.' },
        { status: 400 }
      );
    }

    // Verifica que la orden pertenezca al taller de la sesión
    const [ownedOrder] = await db
      .select({ id: workOrders.id })
      .from(workOrders)
      .where(
        and(eq(workOrders.id, body.workOrderId), eq(workOrders.organizationId, organizationId))
      )
      .limit(1);

    if (!ownedOrder) {
      return NextResponse.json({ error: 'Orden de trabajo no autorizada.' }, { status: 403 });
    }

    const validQuantity =
      typeof body.quantity === 'number' && Number.isFinite(body.quantity)
        ? Math.max(1, Math.round(body.quantity))
        : 1;

    const [created] = await db
      .insert(partsQuoteRequests)
      .values({
        organizationId,
        workOrderId: body.workOrderId,
        partDescription: body.partDescription.trim(),
        oemCode: body.oemCode?.trim() || null,
        quantity: validQuantity,
        vehicleReference: body.vehicleReference.trim(),
        status: 'OPEN',
      })
      .returning();

    return NextResponse.json({ request: created }, { status: 201 });
  } catch (error) {
    console.error('[POST /api/rfq]', error);
    return NextResponse.json(
      { error: 'No se pudo crear la solicitud de cotización.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireWorkshopSession([
    'WORKSHOP_OWNER',
    'WORKSHOP_ADVISOR',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const organizationId = session.organizationId;
    const body = (await request.json()) as {
      requestId: string;
      awardedOfferId: string;
    };

    if (!UUID_REGEX.test(body.requestId) || !UUID_REGEX.test(body.awardedOfferId)) {
      return NextResponse.json({ error: 'IDs de cotización inválidos.' }, { status: 400 });
    }

    // Verifica que la solicitud pertenezca al taller y que la oferta pertenezca a esa solicitud
    const [ownedRequest] = await db
      .select({ id: partsQuoteRequests.id })
      .from(partsQuoteRequests)
      .where(
        and(
          eq(partsQuoteRequests.id, body.requestId),
          eq(partsQuoteRequests.organizationId, organizationId)
        )
      )
      .limit(1);

    if (!ownedRequest) {
      return NextResponse.json({ error: 'Solicitud no encontrada.' }, { status: 404 });
    }

    const [matchingOffer] = await db
      .select({ id: partsQuoteOffers.id })
      .from(partsQuoteOffers)
      .where(
        and(
          eq(partsQuoteOffers.id, body.awardedOfferId),
          eq(partsQuoteOffers.requestId, body.requestId)
        )
      )
      .limit(1);

    if (!matchingOffer) {
      return NextResponse.json(
        { error: 'La oferta indicada no pertenece a esta solicitud.' },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(partsQuoteRequests)
      .set({
        status: 'AWARDED',
        awardedOfferId: matchingOffer.id,
      })
      .where(
        and(
          eq(partsQuoteRequests.id, body.requestId),
          eq(partsQuoteRequests.organizationId, organizationId)
        )
      )
      .returning();

    return NextResponse.json({ request: updated });
  } catch (error) {
    console.error('[PATCH /api/rfq]', error);
    return NextResponse.json({ error: 'No se pudo adjudicar la oferta.' }, { status: 500 });
  }
}