import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import {
  commercialLineItems,
  internalOrderLedger,
  payments,
  subWorkOrders,
  technicalRecords,
  workOrders,
} from '@/db/schema';
import { deductWorkshopStockForLine } from '@/lib/inventory';
import type {
  ApprovalState,
  CompressedPhoto,
  PartOrigin,
  PaymentMethod,
  WorkOrderStatus,
} from '@/types/autored';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: 'ID de orden inválido.' }, { status: 400 });
    }

    const [existing] = await db
      .select()
      .from(workOrders)
      .where(eq(workOrders.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: 'Orden no encontrada.' }, { status: 404 });
    }

    const body = (await request.json()) as {
      status?: WorkOrderStatus;
      stageName?: string | null;
      assignedTechnician?: string;
      nextServiceDate?: string | null;
      nextServiceKm?: number | null;
      technical?: {
        customerComplaint?: string;
        technicalDiagnosis?: string;
        dtcCodes?: string[];
        photos?: CompressedPhoto[];
        shareInPassport?: boolean;
      };
      addLine?: {
        catalogCode?: string;
        lineType: 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE';
        description: string;
        partOrigin?: PartOrigin;
        inventoryItemId?: string;
        warrantyMonths: number;
        quantity: number;
        unitPrice: number;
      };
      updateLineApproval?: {
        lineId: string;
        approvalState: ApprovalState;
      };
      addPayment?: {
        method: PaymentMethod;
        amount: number;
        referenceCode?: string;
      };
      addSubOrder?: {
        partnerName: string;
        partnerWhatsapp: string;
        hideCustomerIdentity: boolean;
        componentDescription: string;
        technicalBrief: string;
        partnerCost?: number | null;
      };
      internalLedger?: {
        partsActualCost?: number;
        privateNotes?: string;
        supplierNotes?: string;
      };
    };

    // 1. Actualizar cabecera de la orden
    if (
      body.status !== undefined ||
      body.stageName !== undefined ||
      body.assignedTechnician !== undefined ||
      body.nextServiceDate !== undefined ||
      body.nextServiceKm !== undefined
    ) {
      await db
        .update(workOrders)
        .set({
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(body.stageName !== undefined ? { stageName: body.stageName } : {}),
          ...(body.assignedTechnician !== undefined
            ? { assignedTechnician: body.assignedTechnician }
            : {}),
          ...(body.nextServiceDate !== undefined ? { nextServiceDate: body.nextServiceDate } : {}),
          ...(body.nextServiceKm !== undefined ? { nextServiceKm: body.nextServiceKm } : {}),
          updatedAt: new Date(),
        })
        .where(eq(workOrders.id, id));
    }

    // 2. Actualizar Capa 1 (técnica)
    if (body.technical) {
      await db
        .update(technicalRecords)
        .set({
          ...(body.technical.customerComplaint !== undefined
            ? { customerComplaint: body.technical.customerComplaint }
            : {}),
          ...(body.technical.technicalDiagnosis !== undefined
            ? { technicalDiagnosis: body.technical.technicalDiagnosis }
            : {}),
          ...(body.technical.dtcCodes !== undefined ? { dtcCodes: body.technical.dtcCodes } : {}),
          ...(body.technical.photos !== undefined
            ? { receptionPhotos: body.technical.photos }
            : {}),
          ...(body.technical.shareInPassport !== undefined
            ? { shareInPassport: body.technical.shareInPassport }
            : {}),
        })
        .where(eq(technicalRecords.workOrderId, id));
    }

    // 3. Agregar línea comercial (Capa 2A) + descuento Kardex SOLO si es WORKSHOP_STOCK
    let createdLine = null;
    if (body.addLine) {
      const [insertedLine] = await db
        .insert(commercialLineItems)
        .values({
          workOrderId: id,
          organizationId: existing.organizationId,
          catalogCode: body.addLine.catalogCode ?? null,
          lineType: body.addLine.lineType,
          description: body.addLine.description,
          partOrigin: body.addLine.partOrigin ?? null,
          inventoryItemId:
            body.addLine.inventoryItemId && UUID_REGEX.test(body.addLine.inventoryItemId)
              ? body.addLine.inventoryItemId
              : null,
          warrantyMonths: body.addLine.warrantyMonths,
          quantity: body.addLine.quantity.toFixed(2),
          unitPrice: body.addLine.unitPrice.toFixed(2),
          approvalState: 'PENDING',
        })
        .returning();

      createdLine = insertedLine;

      if (body.addLine.partOrigin === 'WORKSHOP_STOCK' && body.addLine.inventoryItemId) {
        await deductWorkshopStockForLine({
          organizationId: existing.organizationId,
          workOrderId: id,
          commercialLineId: insertedLine.id,
          inventoryItemId: body.addLine.inventoryItemId,
          partOrigin: 'WORKSHOP_STOCK',
          quantity: body.addLine.quantity,
          notes: `Orden ${existing.orderNumber}: ${body.addLine.description}`,
        });
      }
    }

    // 4. Actualizar aprobación de línea
    if (body.updateLineApproval && UUID_REGEX.test(body.updateLineApproval.lineId)) {
      await db
        .update(commercialLineItems)
        .set({
          approvalState: body.updateLineApproval.approvalState,
          approvedAt: new Date(),
        })
        .where(eq(commercialLineItems.id, body.updateLineApproval.lineId));
    }

    // 5. Registrar cobro / abono
    let createdPayment = null;
    if (body.addPayment && body.addPayment.amount > 0) {
      const [pay] = await db
        .insert(payments)
        .values({
          workOrderId: id,
          organizationId: existing.organizationId,
          method: body.addPayment.method,
          amount: body.addPayment.amount.toFixed(2),
          referenceCode: body.addPayment.referenceCode?.trim() || null,
        })
        .returning();
      createdPayment = pay;
    }

    // 6. Crear suborden inter-taller (Capa 2B) con Guest Link UUID real
    let createdSubOrder = null;
    if (body.addSubOrder) {
      const [sub] = await db
        .insert(subWorkOrders)
        .values({
          workOrderId: id,
          originOrgId: existing.organizationId,
          partnerName: body.addSubOrder.partnerName.trim(),
          partnerWhatsapp: body.addSubOrder.partnerWhatsapp.replace(/\D/g, ''),
          hideCustomerIdentity: body.addSubOrder.hideCustomerIdentity,
          componentDescription: body.addSubOrder.componentDescription.trim(),
          technicalBrief: body.addSubOrder.technicalBrief.trim(),
          partnerCost:
            typeof body.addSubOrder.partnerCost === 'number'
              ? body.addSubOrder.partnerCost.toFixed(2)
              : null,
          status: 'SENT',
        })
        .returning();
      createdSubOrder = sub;
    }

    // 7. Actualizar Capa 3 privada del taller
    if (body.internalLedger) {
      await db
        .update(internalOrderLedger)
        .set({
          ...(body.internalLedger.partsActualCost !== undefined
            ? { partsActualCost: body.internalLedger.partsActualCost.toFixed(2) }
            : {}),
          ...(body.internalLedger.privateNotes !== undefined
            ? { privateNotes: body.internalLedger.privateNotes }
            : {}),
          ...(body.internalLedger.supplierNotes !== undefined
            ? { supplierNotes: body.internalLedger.supplierNotes }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(internalOrderLedger.workOrderId, id));
    }

    return NextResponse.json({
      ok: true,
      createdLine,
      createdPayment,
      createdSubOrder,
    });
  } catch (error) {
    console.error('[PATCH /api/orders/[id]]', error);
    return NextResponse.json({ error: 'Error al actualizar la orden.' }, { status: 500 });
  }
}