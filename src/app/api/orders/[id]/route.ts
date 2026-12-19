import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import {
  billingDocuments,
  commercialLineItems,
  internalOrderLedger,
  inventoryItems,
  payments,
  subWorkOrders,
  technicalRecords,
  workOrders,
} from '@/db/schema';
import { requireWorkshopSession, verifySameOrigin } from '@/lib/auth';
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

const VALID_STATUSES = new Set<WorkOrderStatus>([
  'RECEIVED',
  'INSPECTING',
  'AWAITING_APPROVAL',
  'IN_PROGRESS',
  'READY_FOR_PICKUP',
  'DELIVERED',
]);

const VALID_APPROVALS = new Set<ApprovalState>(['PENDING', 'APPROVED', 'REJECTED']);

const VALID_PAYMENT_METHODS = new Set<PaymentMethod>([
  'CASH',
  'BANK_TRANSFER',
  'DEUNA',
  'CARD',
  'CREDIT_ACCOUNT',
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireWorkshopSession();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: 'ID de orden inválido.' }, { status: 400 });
    }

    // Verifica que la orden pertenezca estrictamente al taller de la sesión
    const [existing] = await db
      .select()
      .from(workOrders)
      .where(and(eq(workOrders.id, id), eq(workOrders.organizationId, session.organizationId)))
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

    const isTechnician = session.role === 'WORKSHOP_TECHNICIAN';
    const isOwner = session.role === 'WORKSHOP_OWNER';

    // Un técnico no puede alterar presupuestos, cobros ni subórdenes
    if (
      isTechnician &&
      (body.addLine || body.updateLineApproval || body.addPayment || body.addSubOrder)
    ) {
      return NextResponse.json(
        { error: 'El rol Técnico solo puede actualizar el avance y diagnóstico técnico.' },
        { status: 403 }
      );
    }

    if (body.status !== undefined && !VALID_STATUSES.has(body.status)) {
      return NextResponse.json({ error: 'Estado de orden inválido.' }, { status: 400 });
    }

    // Protección de integridad de caja: una orden entregada solo puede reabrirse/modificarse por el Dueño
    if (
      existing.status === 'DELIVERED' &&
      !isOwner &&
      (body.status !== undefined ||
        body.addLine ||
        body.updateLineApproval ||
        body.addPayment ||
        body.addSubOrder)
    ) {
      return NextResponse.json(
        { error: 'Esta orden ya fue entregada. Solo el Dueño puede reabrirla o modificar montos.' },
        { status: 403 }
      );
    }

    // Si la orden ya tiene comprobante emitido, solo el Dueño puede alterar líneas comerciales
    if ((body.addLine || body.updateLineApproval) && !isOwner) {
      const [existingDoc] = await db
        .select({ id: billingDocuments.id })
        .from(billingDocuments)
        .where(
          and(
            eq(billingDocuments.workOrderId, id),
            eq(billingDocuments.organizationId, session.organizationId)
          )
        )
        .limit(1);

      if (existingDoc) {
        return NextResponse.json(
          {
            error:
              'Esta orden ya tiene un comprobante emitido. Solo el Dueño puede ajustar el presupuesto.',
          },
          { status: 409 }
        );
      }
    }

    // 1. Actualizar cabecera de la orden
    if (
      body.status !== undefined ||
      body.stageName !== undefined ||
      (!isTechnician && body.assignedTechnician !== undefined) ||
      body.nextServiceDate !== undefined ||
      body.nextServiceKm !== undefined
    ) {
      await db
        .update(workOrders)
        .set({
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(body.stageName !== undefined ? { stageName: body.stageName } : {}),
          ...(!isTechnician && body.assignedTechnician !== undefined
            ? { assignedTechnician: body.assignedTechnician.trim() || 'Por asignar' }
            : {}),
          ...(body.nextServiceDate !== undefined ? { nextServiceDate: body.nextServiceDate } : {}),
          ...(body.nextServiceKm !== undefined
            ? {
                nextServiceKm:
                  typeof body.nextServiceKm === 'number' && Number.isFinite(body.nextServiceKm)
                    ? Math.max(0, Math.round(body.nextServiceKm))
                    : null,
              }
            : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(workOrders.id, id), eq(workOrders.organizationId, session.organizationId)));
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
        .where(
          and(
            eq(technicalRecords.workOrderId, id),
            eq(technicalRecords.organizationId, session.organizationId)
          )
        );
    }

    // 3. Agregar línea comercial (Capa 2A) + descuento Kardex SOLO si es WORKSHOP_STOCK
    let createdLine = null;
    if (body.addLine) {
      if (
        !body.addLine.description?.trim() ||
        typeof body.addLine.quantity !== 'number' ||
        !Number.isFinite(body.addLine.quantity) ||
        body.addLine.quantity <= 0 ||
        typeof body.addLine.unitPrice !== 'number' ||
        !Number.isFinite(body.addLine.unitPrice) ||
        body.addLine.unitPrice < 0
      ) {
        return NextResponse.json(
          { error: 'Descripción, cantidad (> 0) y precio (>= 0) son obligatorios.' },
          { status: 400 }
        );
      }

      // Verifica que inventoryItemId sea UUID válido y pertenezca al mismo taller
      let verifiedInventoryItemId: string | null = null;
      if (body.addLine.inventoryItemId && UUID_REGEX.test(body.addLine.inventoryItemId)) {
        const [ownedItem] = await db
          .select({ id: inventoryItems.id })
          .from(inventoryItems)
          .where(
            and(
              eq(inventoryItems.id, body.addLine.inventoryItemId),
              eq(inventoryItems.organizationId, session.organizationId)
            )
          )
          .limit(1);

        if (ownedItem) {
          verifiedInventoryItemId = ownedItem.id;
        }
      }

      const [insertedLine] = await db
        .insert(commercialLineItems)
        .values({
          workOrderId: id,
          organizationId: existing.organizationId,
          catalogCode: body.addLine.catalogCode ?? null,
          lineType: body.addLine.lineType,
          description: body.addLine.description.trim(),
          partOrigin: body.addLine.partOrigin ?? null,
          inventoryItemId: verifiedInventoryItemId,
          warrantyMonths: Math.max(0, Math.round(body.addLine.warrantyMonths || 0)),
          quantity: body.addLine.quantity.toFixed(2),
          unitPrice: body.addLine.unitPrice.toFixed(2),
          approvalState: 'PENDING',
        })
        .returning();

      createdLine = insertedLine;

      if (body.addLine.partOrigin === 'WORKSHOP_STOCK' && verifiedInventoryItemId) {
        await deductWorkshopStockForLine({
          organizationId: existing.organizationId,
          workOrderId: id,
          commercialLineId: insertedLine.id,
          inventoryItemId: verifiedInventoryItemId,
          partOrigin: 'WORKSHOP_STOCK',
          quantity: body.addLine.quantity,
          notes: `Orden ${existing.orderNumber}: ${body.addLine.description.trim()}`,
        });
      }
    }

    // 4. Actualizar aprobación de línea (verificando pertenencia a orden y taller)
    if (
      body.updateLineApproval &&
      UUID_REGEX.test(body.updateLineApproval.lineId) &&
      VALID_APPROVALS.has(body.updateLineApproval.approvalState)
    ) {
      await db
        .update(commercialLineItems)
        .set({
          approvalState: body.updateLineApproval.approvalState,
          approvedAt: body.updateLineApproval.approvalState === 'APPROVED' ? new Date() : null,
        })
        .where(
          and(
            eq(commercialLineItems.id, body.updateLineApproval.lineId),
            eq(commercialLineItems.workOrderId, id),
            eq(commercialLineItems.organizationId, session.organizationId)
          )
        );
    }

    // 5. Registrar cobro / abono
    let createdPayment = null;
    if (body.addPayment) {
      if (
        !VALID_PAYMENT_METHODS.has(body.addPayment.method) ||
        typeof body.addPayment.amount !== 'number' ||
        !Number.isFinite(body.addPayment.amount) ||
        body.addPayment.amount <= 0
      ) {
        return NextResponse.json(
          { error: 'Método de pago y monto positivo válido son obligatorios.' },
          { status: 400 }
        );
      }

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
      if (
        !body.addSubOrder.partnerName?.trim() ||
        !body.addSubOrder.componentDescription?.trim()
      ) {
        return NextResponse.json(
          { error: 'Especialista y componente a tercerizar son obligatorios.' },
          { status: 400 }
        );
      }

      const validPartnerCost =
        typeof body.addSubOrder.partnerCost === 'number' &&
        Number.isFinite(body.addSubOrder.partnerCost) &&
        body.addSubOrder.partnerCost >= 0
          ? body.addSubOrder.partnerCost.toFixed(2)
          : null;

      const [sub] = await db
        .insert(subWorkOrders)
        .values({
          workOrderId: id,
          originOrgId: existing.organizationId,
          partnerName: body.addSubOrder.partnerName.trim(),
          partnerWhatsapp: (body.addSubOrder.partnerWhatsapp ?? '').replace(/\D/g, '').slice(0, 20),
          hideCustomerIdentity: Boolean(body.addSubOrder.hideCustomerIdentity),
          componentDescription: body.addSubOrder.componentDescription.trim(),
          technicalBrief: body.addSubOrder.technicalBrief?.trim() || '',
          partnerCost: validPartnerCost,
          status: 'SENT',
        })
        .returning();
      createdSubOrder = sub;
    }

    // 7. Actualizar Capa 3 privada del taller (EXCLUSIVO para Dueño del taller)
    if (isOwner && body.internalLedger) {
      const ledgerUpdates: {
        partsActualCost?: string;
        privateNotes?: string;
        supplierNotes?: string;
        updatedAt: Date;
      } = { updatedAt: new Date() };

      if (
        typeof body.internalLedger.partsActualCost === 'number' &&
        Number.isFinite(body.internalLedger.partsActualCost) &&
        body.internalLedger.partsActualCost >= 0
      ) {
        ledgerUpdates.partsActualCost = body.internalLedger.partsActualCost.toFixed(2);
      }
      if (body.internalLedger.privateNotes !== undefined) {
        ledgerUpdates.privateNotes = body.internalLedger.privateNotes;
      }
      if (body.internalLedger.supplierNotes !== undefined) {
        ledgerUpdates.supplierNotes = body.internalLedger.supplierNotes;
      }

      await db
        .update(internalOrderLedger)
        .set(ledgerUpdates)
        .where(
          and(
            eq(internalOrderLedger.workOrderId, id),
            eq(internalOrderLedger.organizationId, session.organizationId)
          )
        );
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