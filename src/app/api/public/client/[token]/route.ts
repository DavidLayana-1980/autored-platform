import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import {
  assets,
  billingDocuments,
  commercialLineItems,
  customers,
  inspectionItems,
  organizations,
  technicalRecords,
  workOrders,
} from '@/db/schema';
import type { CompressedPhoto } from '@/types/autored';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!UUID_REGEX.test(token)) {
      return NextResponse.json({ error: 'Enlace inválido.' }, { status: 404 });
    }

    const [row] = await db
      .select({
        order: workOrders,
        asset: assets,
        customer: customers,
        org: {
          tradeName: organizations.tradeName,
          city: organizations.city,
          whatsappPhone: organizations.whatsappPhone,
        },
      })
      .from(workOrders)
      .innerJoin(assets, eq(workOrders.assetId, assets.id))
      .innerJoin(customers, eq(workOrders.customerId, customers.id))
      .innerJoin(organizations, eq(workOrders.organizationId, organizations.id))
      .where(eq(workOrders.clientShareToken, token))
      .limit(1);

    if (!row) {
      return NextResponse.json({ error: 'Presupuesto no encontrado.' }, { status: 404 });
    }

    const [tech] = await db
      .select()
      .from(technicalRecords)
      .where(eq(technicalRecords.workOrderId, row.order.id))
      .limit(1);

    const [inspRows, lines] = await Promise.all([
      tech
        ? db
            .select()
            .from(inspectionItems)
            .where(eq(inspectionItems.technicalRecordId, tech.id))
        : Promise.resolve([]),
      db
        .select({
          id: commercialLineItems.id,
          lineType: commercialLineItems.lineType,
          description: commercialLineItems.description,
          partOrigin: commercialLineItems.partOrigin,
          warrantyMonths: commercialLineItems.warrantyMonths,
          quantity: commercialLineItems.quantity,
          unitPrice: commercialLineItems.unitPrice,
          approvalState: commercialLineItems.approvalState,
          approvedAt: commercialLineItems.approvedAt,
        })
        .from(commercialLineItems)
        .where(eq(commercialLineItems.workOrderId, row.order.id)),
    ]);

    return NextResponse.json({
      orderNumber: row.order.orderNumber,
      status: row.order.status,
      stageName: row.order.stageName,
      usageReading: row.order.usageReading,
      usageUnit: row.order.usageUnit,
      workshop: row.org,
      customerFirstName: row.customer.fullName.split(' ')[0] ?? row.customer.fullName,
      asset: {
        plateDisplay: row.asset.plateDisplay,
        brand: row.asset.brand,
        model: row.asset.model,
        year: row.asset.year,
        passportToken: row.asset.passportToken,
      },
      technical: {
        customerComplaint: tech?.customerComplaint ?? '',
        technicalDiagnosis: tech?.technicalDiagnosis ?? '',
        dtcCodes: tech?.dtcCodes ?? [],
        photos: Array.isArray(tech?.receptionPhotos)
          ? (tech.receptionPhotos as CompressedPhoto[])
          : [],
        inspectionItems: inspRows.map((i) => ({
          id: i.id,
          label: i.label,
          systemGroup: i.systemGroup,
          condition: i.condition,
          note: i.findingNote,
        })),
      },
      lines: lines.map((l) => ({
        ...l,
        quantity: Number(l.quantity),
        unitPrice: Number(l.unitPrice),
      })),
    });
  } catch (error) {
    console.error('[GET /api/public/client/[token]]', error);
    return NextResponse.json({ error: 'Error al cargar el presupuesto.' }, { status: 500 });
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
      lineId?: string;
      approvalState?: 'APPROVED' | 'REJECTED';
    };

    if (
      !body.lineId ||
      !UUID_REGEX.test(body.lineId) ||
      (body.approvalState !== 'APPROVED' && body.approvalState !== 'REJECTED')
    ) {
      return NextResponse.json({ error: 'Decisión inválida.' }, { status: 400 });
    }

    const [order] = await db
      .select({
        id: workOrders.id,
        status: workOrders.status,
      })
      .from(workOrders)
      .where(eq(workOrders.clientShareToken, token))
      .limit(1);

    if (!order) {
      return NextResponse.json({ error: 'Orden no encontrada.' }, { status: 404 });
    }

    // Bloquea cambios públicos una vez cerrada o lista para entrega
    if (
      order.status === 'READY_FOR_PICKUP' ||
      order.status === 'DELIVERED' ||
      order.status === 'CANCELLED'
    ) {
      return NextResponse.json(
        {
          error:
            'Esta orden ya fue cerrada o está lista para entrega. Comunícate con el taller para cualquier cambio.',
        },
        { status: 409 }
      );
    }

    const [existingDoc] = await db
      .select({ id: billingDocuments.id })
      .from(billingDocuments)
      .where(eq(billingDocuments.workOrderId, order.id))
      .limit(1);

    if (existingDoc) {
      return NextResponse.json(
        {
          error:
            'Esta orden ya tiene un comprobante emitido. Comunícate con el taller para cualquier cambio.',
        },
        { status: 409 }
      );
    }

    const [updated] = await db
      .update(commercialLineItems)
      .set({
        approvalState: body.approvalState,
        approvedAt: body.approvalState === 'APPROVED' ? new Date() : null,
      })
      .where(
        and(
          eq(commercialLineItems.id, body.lineId),
          eq(commercialLineItems.workOrderId, order.id)
        )
      )
      .returning({
        id: commercialLineItems.id,
        approvalState: commercialLineItems.approvalState,
        approvedAt: commercialLineItems.approvedAt,
      });

    if (!updated) {
      return NextResponse.json({ error: 'Ítem no encontrado en esta orden.' }, { status: 404 });
    }

    // Transición automática AWAITING_APPROVAL -> IN_PROGRESS cuando no quedan ítems pendientes y hay al menos 1 aprobado
    let nextStatus = order.status;
    if (order.status === 'AWAITING_APPROVAL') {
      const allLines = await db
        .select({ approvalState: commercialLineItems.approvalState })
        .from(commercialLineItems)
        .where(eq(commercialLineItems.workOrderId, order.id));

      const hasPending = allLines.some((l) => l.approvalState === 'PENDING');
      const hasApproved = allLines.some((l) => l.approvalState === 'APPROVED');

      if (!hasPending && hasApproved) {
        await db
          .update(workOrders)
          .set({ status: 'IN_PROGRESS', updatedAt: new Date() })
          .where(eq(workOrders.id, order.id));
        nextStatus = 'IN_PROGRESS';
      }
    }

    return NextResponse.json({ line: updated, orderStatus: nextStatus });
  } catch (error) {
    console.error('[PATCH /api/public/client/[token]]', error);
    return NextResponse.json({ error: 'No se pudo guardar tu aprobación.' }, { status: 500 });
  }
}