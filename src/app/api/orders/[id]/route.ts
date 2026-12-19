import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import {
  billingDocuments,
  commercialLineItems,
  inspectionItems,
  internalOrderLedger,
  inventoryItems,
  inventoryMovements,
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
  TrafficLight,
  WorkOrderStatus,
} from '@/types/autored';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const VALID_STATUSES = new Set<WorkOrderStatus>([
  'RECEIVED',
  'INSPECTING',
  'AWAITING_APPROVAL',
  'IN_PROGRESS',
  'READY_FOR_PICKUP',
  'DELIVERED',
]);

const VALID_APPROVALS = new Set<ApprovalState>(['PENDING', 'APPROVED', 'REJECTED']);

const VALID_TRAFFIC_LIGHTS = new Set<TrafficLight>(['GREEN', 'YELLOW', 'RED']);

const VALID_PAYMENT_METHODS = new Set<PaymentMethod>([
  'CASH',
  'BANK_TRANSFER',
  'DEUNA',
  'CARD',
  'CREDIT_ACCOUNT',
]);

function normalizeDateColumn(value?: string | null): string | null {
  if (!value || typeof value !== 'string') return null;
  const candidate = value.trim().slice(0, 10);
  return ISO_DATE_REGEX.test(candidate) ? candidate : null;
}

function isSafePhotoUrl(url: string): boolean {
  const trimmed = url.trim();
  return (
    trimmed.startsWith('/api/uploads/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:image/')
  );
}

function sanitizePhotos(photos: CompressedPhoto[]): CompressedPhoto[] {
  return photos
    .filter((p) => p && typeof p.url === 'string' && isSafePhotoUrl(p.url))
    .slice(0, 24)
    .map((p) => ({
      id: typeof p.id === 'string' && p.id.trim() ? p.id.trim().slice(0, 64) : `ph-${Date.now()}`,
      url: p.url.trim(),
      caption: typeof p.caption === 'string' ? p.caption.trim().slice(0, 140) : 'Evidencia técnica',
      originalKb:
        typeof p.originalKb === 'number' && Number.isFinite(p.originalKb)
          ? Math.max(0, Math.round(p.originalKb))
          : undefined,
      compressedKb:
        typeof p.compressedKb === 'number' && Number.isFinite(p.compressedKb)
          ? Math.max(0, Math.round(p.compressedKb))
          : 0,
      createdAt:
        typeof p.createdAt === 'string' && p.createdAt.trim()
          ? p.createdAt
          : new Date().toISOString(),
      shareInPassport: p.shareInPassport !== false,
    }));
}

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
        inspectionItems?: Array<{
          id: string;
          condition: TrafficLight;
          note?: string;
        }>;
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
      removeLineId?: string;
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

    // Un técnico no puede alterar presupuestos, eliminar ítems, registrar cobros ni subórdenes
    if (
      isTechnician &&
      (body.addLine ||
        body.updateLineApproval ||
        body.removeLineId ||
        body.addPayment ||
        body.addSubOrder)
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
      ((body.status !== undefined && body.status !== 'DELIVERED') ||
        body.addLine ||
        body.updateLineApproval ||
        body.removeLineId ||
        body.addPayment ||
        body.addSubOrder)
    ) {
      return NextResponse.json(
        { error: 'Esta orden ya fue entregada. Solo el Dueño puede reabrirla o modificar montos.' },
        { status: 403 }
      );
    }

    // Si la orden ya tiene comprobante emitido, solo el Dueño puede alterar líneas comerciales
    if ((body.addLine || body.updateLineApproval || body.removeLineId) && !isOwner) {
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
            ? { assignedTechnician: body.assignedTechnician.trim() || 'Por asignar' }
            : {}),
          ...(body.nextServiceDate !== undefined
            ? { nextServiceDate: normalizeDateColumn(body.nextServiceDate) }
            : {}),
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

    // 2. Actualizar Capa 1 (técnica + ítems de inspección semáforo)
    if (body.technical) {
      const [techRecord] = await db
        .select({ id: technicalRecords.id })
        .from(technicalRecords)
        .where(
          and(
            eq(technicalRecords.workOrderId, id),
            eq(technicalRecords.organizationId, session.organizationId)
          )
        )
        .limit(1);

      if (techRecord) {
        const sanitizedPhotos =
          body.technical.photos !== undefined ? sanitizePhotos(body.technical.photos) : undefined;

        const hasTechnicalFieldUpdates =
          body.technical.customerComplaint !== undefined ||
          body.technical.technicalDiagnosis !== undefined ||
          body.technical.dtcCodes !== undefined ||
          sanitizedPhotos !== undefined ||
          body.technical.shareInPassport !== undefined;

        if (hasTechnicalFieldUpdates) {
          await db
            .update(technicalRecords)
            .set({
              ...(body.technical.customerComplaint !== undefined
                ? { customerComplaint: body.technical.customerComplaint }
                : {}),
              ...(body.technical.technicalDiagnosis !== undefined
                ? { technicalDiagnosis: body.technical.technicalDiagnosis }
                : {}),
              ...(body.technical.dtcCodes !== undefined
                ? { dtcCodes: body.technical.dtcCodes.slice(0, 30) }
                : {}),
              ...(sanitizedPhotos !== undefined ? { receptionPhotos: sanitizedPhotos } : {}),
              ...(body.technical.shareInPassport !== undefined
                ? { shareInPassport: body.technical.shareInPassport }
                : {}),
            })
            .where(eq(technicalRecords.id, techRecord.id));
        }

        if (Array.isArray(body.technical.inspectionItems)) {
          for (const item of body.technical.inspectionItems) {
            if (!item || !UUID_REGEX.test(item.id) || !VALID_TRAFFIC_LIGHTS.has(item.condition)) {
              continue;
            }
            const cleanNote =
              typeof item.note === 'string' ? item.note.trim().slice(0, 300) || null : null;

            await db
              .update(inspectionItems)
              .set({
                condition: item.condition,
                ...(item.note !== undefined ? { findingNote: cleanNote } : {}),
              })
              .where(
                and(
                  eq(inspectionItems.id, item.id),
                  eq(inspectionItems.technicalRecordId, techRecord.id)
                )
              );
          }
        }
      }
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

    // 4B. Eliminar línea comercial + devolución atómica de Kardex si descontó bodega propia
    let removedLineId: string | null = null;
    if (body.removeLineId !== undefined) {
      if (!UUID_REGEX.test(body.removeLineId)) {
        return NextResponse.json({ error: 'ID de ítem inválido.' }, { status: 400 });
      }

      const [lineToDelete] = await db
        .select()
        .from(commercialLineItems)
        .where(
          and(
            eq(commercialLineItems.id, body.removeLineId),
            eq(commercialLineItems.workOrderId, id),
            eq(commercialLineItems.organizationId, session.organizationId)
          )
        )
        .limit(1);

      if (!lineToDelete) {
        return NextResponse.json({ error: 'Ítem del presupuesto no encontrado.' }, { status: 404 });
      }

      if (lineToDelete.approvalState === 'APPROVED' && !isOwner) {
        return NextResponse.json(
          { error: 'Solo el Dueño puede eliminar un ítem ya aprobado por el cliente.' },
          { status: 403 }
        );
      }

      await db.transaction(async (tx) => {
        if (lineToDelete.partOrigin === 'WORKSHOP_STOCK' && lineToDelete.inventoryItemId) {
          const [outMovement] = await tx
            .select()
            .from(inventoryMovements)
            .where(
              and(
                eq(inventoryMovements.organizationId, session.organizationId),
                eq(inventoryMovements.commercialLineId, lineToDelete.id),
                eq(inventoryMovements.movementType, 'WORK_ORDER_OUT')
              )
            )
            .limit(1);

          if (outMovement) {
            const [invItem] = await tx
              .select()
              .from(inventoryItems)
              .where(
                and(
                  eq(inventoryItems.id, lineToDelete.inventoryItemId),
                  eq(inventoryItems.organizationId, session.organizationId)
                )
              )
              .for('update')
              .limit(1);

            if (invItem) {
              const qtyToRestore = Math.abs(Number(outMovement.quantityDelta));
              const nextStock = Number((Number(invItem.stockOnHand) + qtyToRestore).toFixed(2));

              await tx
                .update(inventoryItems)
                .set({
                  stockOnHand: String(nextStock),
                  updatedAt: new Date(),
                })
                .where(eq(inventoryItems.id, invItem.id));

              await tx.insert(inventoryMovements).values({
                organizationId: session.organizationId,
                inventoryItemId: invItem.id,
                workOrderId: id,
                commercialLineId: null,
                movementType: 'RETURN_IN',
                quantityDelta: String(qtyToRestore),
                balanceAfter: String(nextStock),
                unitCost: invItem.averageCost,
                notes: `Devolución automática por eliminación en orden ${existing.orderNumber}: ${lineToDelete.description}`,
              });
            }
          }
        }

        await tx
          .delete(commercialLineItems)
          .where(
            and(
              eq(commercialLineItems.id, lineToDelete.id),
              eq(commercialLineItems.workOrderId, id),
              eq(commercialLineItems.organizationId, session.organizationId)
            )
          );
      });

      removedLineId = lineToDelete.id;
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
      removedLineId,
      createdPayment,
      createdSubOrder,
    });
  } catch (error) {
    console.error('[PATCH /api/orders/[id]]', error);
    return NextResponse.json({ error: 'Error al actualizar la orden.' }, { status: 500 });
  }
}