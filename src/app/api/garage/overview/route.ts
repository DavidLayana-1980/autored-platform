import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import {
  ownerAccounts,
  ownerAlerts,
  ownerDocumentVault,
  ownerPrivateExpenses,
  ownerVehicles,
} from '@/db/garage-schema';
import {
  assets,
  commercialLineItems,
  organizations,
  technicalRecords,
  workOrders,
} from '@/db/schema';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * GET /api/garage/overview?ownerId=<uuid>
 *
 * Muralla de privacidad B2C <-> B2B:
 *  - Lee tablas privadas owner_* filtradas estrictamente por ownerId.
 *  - Lee Capa 1 (technical_records con shareInPassport = true) sin precios.
 *  - Lee Capa 2A (work_orders + commercial_line_items aprobables por el cliente).
 *  - JAMÁS consulta internal_order_ledger ni sub_work_orders.
 */
export async function GET(request: NextRequest) {
  try {
    const ownerId = request.nextUrl.searchParams.get('ownerId');
    if (!ownerId || !UUID_REGEX.test(ownerId)) {
      return NextResponse.json(
        { error: 'Parámetro ownerId (UUID) es obligatorio.' },
        { status: 400 }
      );
    }

    const [owner] = await db
      .select({
        id: ownerAccounts.id,
        fullName: ownerAccounts.fullName,
        email: ownerAccounts.email,
        whatsappPhone: ownerAccounts.whatsappPhone,
        idNumber: ownerAccounts.idNumber,
        city: ownerAccounts.city,
      })
      .from(ownerAccounts)
      .where(eq(ownerAccounts.id, ownerId))
      .limit(1);

    if (!owner) {
      return NextResponse.json({ error: 'Propietario no encontrado.' }, { status: 404 });
    }

    const linkedVehicles = await db
      .select({
        id: ownerVehicles.id,
        assetId: ownerVehicles.assetId,
        nickname: ownerVehicles.nickname,
        rtvCalendarMonth: ownerVehicles.rtvCalendarMonth,
        isActive: ownerVehicles.isActive,
        allowWorkshopHistorySync: ownerVehicles.allowWorkshopHistorySync,
        assetType: assets.assetType,
        plateDisplay: assets.plateDisplay,
        plateNormalized: assets.plateNormalized,
        vin: assets.vin,
        brand: assets.brand,
        model: assets.model,
        year: assets.year,
        fuelType: assets.fuelType,
        color: assets.color,
        passportToken: assets.passportToken,
      })
      .from(ownerVehicles)
      .innerJoin(assets, eq(ownerVehicles.assetId, assets.id))
      .where(and(eq(ownerVehicles.ownerAccountId, ownerId), eq(ownerVehicles.isActive, true)))
      .orderBy(desc(ownerVehicles.linkedAt));

    const assetIds = linkedVehicles.map((v) => v.assetId);

    if (assetIds.length === 0) {
      return NextResponse.json({
        owner,
        vehicles: [],
        expenses: [],
        documents: [],
        alerts: [],
        passportRecords: [],
        activeWorkshopOrders: [],
      });
    }

    const [expenses, documents, alerts, passportRows, orderRows] = await Promise.all([
      db
        .select()
        .from(ownerPrivateExpenses)
        .where(
          and(
            eq(ownerPrivateExpenses.ownerAccountId, ownerId),
            inArray(ownerPrivateExpenses.assetId, assetIds)
          )
        )
        .orderBy(desc(ownerPrivateExpenses.expenseDate)),

      db
        .select()
        .from(ownerDocumentVault)
        .where(
          and(
            eq(ownerDocumentVault.ownerAccountId, ownerId),
            inArray(ownerDocumentVault.assetId, assetIds)
          )
        )
        .orderBy(desc(ownerDocumentVault.createdAt)),

      db
        .select()
        .from(ownerAlerts)
        .where(
          and(
            eq(ownerAlerts.ownerAccountId, ownerId),
            inArray(ownerAlerts.assetId, assetIds)
          )
        )
        .orderBy(desc(ownerAlerts.createdAt)),

      // Capa 1 Técnica (solo registros públicos del Pasaporte, cero precios)
      db
        .select({
          id: technicalRecords.id,
          assetId: technicalRecords.assetId,
          customerComplaint: technicalRecords.customerComplaint,
          technicalDiagnosis: technicalRecords.technicalDiagnosis,
          dtcCodes: technicalRecords.dtcCodes,
          createdAt: technicalRecords.createdAt,
          usageReading: workOrders.usageReading,
          usageUnit: workOrders.usageUnit,
          workshopName: organizations.tradeName,
          workshopCity: organizations.city,
        })
        .from(technicalRecords)
        .innerJoin(workOrders, eq(technicalRecords.workOrderId, workOrders.id))
        .innerJoin(organizations, eq(technicalRecords.organizationId, organizations.id))
        .where(
          and(
            inArray(technicalRecords.assetId, assetIds),
            eq(technicalRecords.shareInPassport, true)
          )
        )
        .orderBy(desc(technicalRecords.createdAt)),

      // Capa 2A Comercial cliente (sin costos internos ni subórdenes)
      db
        .select({
          id: workOrders.id,
          orderNumber: workOrders.orderNumber,
          assetId: workOrders.assetId,
          status: workOrders.status,
          stageName: workOrders.stageName,
          usageReading: workOrders.usageReading,
          usageUnit: workOrders.usageUnit,
          clientShareToken: workOrders.clientShareToken,
          updatedAt: workOrders.updatedAt,
          workshopName: organizations.tradeName,
          workshopCity: organizations.city,
          workshopWhatsapp: organizations.whatsappPhone,
        })
        .from(workOrders)
        .innerJoin(organizations, eq(workOrders.organizationId, organizations.id))
        .where(inArray(workOrders.assetId, assetIds))
        .orderBy(desc(workOrders.updatedAt)),
    ]);

    const orderIds = orderRows.map((o) => o.id);
    const lines =
      orderIds.length > 0
        ? await db
            .select({
              id: commercialLineItems.id,
              workOrderId: commercialLineItems.workOrderId,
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
            .where(inArray(commercialLineItems.workOrderId, orderIds))
        : [];

    return NextResponse.json({
      owner,
      vehicles: linkedVehicles,
      expenses: expenses.map((e) => ({
        ...e,
        amount: Number(e.amount),
      })),
      documents,
      alerts,
      passportRecords: passportRows,
      activeWorkshopOrders: orderRows.map((order) => ({
        ...order,
        lines: lines
          .filter((l) => l.workOrderId === order.id)
          .map((l) => ({
            ...l,
            quantity: Number(l.quantity),
            unitPrice: Number(l.unitPrice),
          })),
      })),
    });
  } catch (error) {
    console.error('[GET /api/garage/overview]', error);
    return NextResponse.json(
      { error: 'Error al consultar el resumen de AutoRed Garage.' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/garage/overview
 * Permite al propietario aprobar o rechazar una línea comercial (Capa 2A)
 * únicamente si el vehículo está vinculado activamente a su cuenta Garage.
 */
export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      ownerId?: string;
      lineId?: string;
      approvalState?: 'APPROVED' | 'REJECTED';
    };

    if (
      !body.ownerId ||
      !UUID_REGEX.test(body.ownerId) ||
      !body.lineId ||
      !UUID_REGEX.test(body.lineId) ||
      (body.approvalState !== 'APPROVED' && body.approvalState !== 'REJECTED')
    ) {
      return NextResponse.json({ error: 'Datos de aprobación inválidos.' }, { status: 400 });
    }

    const [ownershipCheck] = await db
      .select({
        lineId: commercialLineItems.id,
      })
      .from(commercialLineItems)
      .innerJoin(workOrders, eq(commercialLineItems.workOrderId, workOrders.id))
      .innerJoin(
        ownerVehicles,
        and(
          eq(ownerVehicles.assetId, workOrders.assetId),
          eq(ownerVehicles.ownerAccountId, body.ownerId),
          eq(ownerVehicles.isActive, true)
        )
      )
      .where(eq(commercialLineItems.id, body.lineId))
      .limit(1);

    if (!ownershipCheck) {
      return NextResponse.json(
        { error: 'No tienes permiso para modificar este presupuesto.' },
        { status: 403 }
      );
    }

    const [updated] = await db
      .update(commercialLineItems)
      .set({
        approvalState: body.approvalState,
        approvedAt: new Date(),
      })
      .where(eq(commercialLineItems.id, body.lineId))
      .returning({
        id: commercialLineItems.id,
        approvalState: commercialLineItems.approvalState,
        approvedAt: commercialLineItems.approvedAt,
      });

    return NextResponse.json({ line: updated });
  } catch (error) {
    console.error('[PATCH /api/garage/overview]', error);
    return NextResponse.json(
      { error: 'No se pudo actualizar la aprobación del presupuesto.' },
      { status: 500 }
    );
  }
}