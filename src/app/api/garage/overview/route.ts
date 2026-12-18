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
import { requireGarageSession, verifySameOrigin } from '@/lib/auth';
import type { PartOrigin, WorkOrderStatus } from '@/types/autored';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  const { session, errorResponse } = await requireGarageSession();
  if (errorResponse) return errorResponse;

  try {
    const ownerId = session.ownerAccountId;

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
      .where(eq(ownerVehicles.ownerAccountId, ownerId))
      .orderBy(desc(ownerVehicles.linkedAt));

    const allAssetIds = linkedVehicles.map((v) => v.assetId);
    // Solo los vehículos activos con sincronización habilitada reciben historial/órdenes en vivo
    const activeSyncedAssetIds = linkedVehicles
      .filter((v) => v.isActive && v.allowWorkshopHistorySync)
      .map((v) => v.assetId);

    if (allAssetIds.length === 0) {
      return NextResponse.json({
        owner: { ...owner, email: owner.email ?? '', idNumber: owner.idNumber ?? undefined },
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
            inArray(ownerPrivateExpenses.assetId, allAssetIds)
          )
        )
        .orderBy(desc(ownerPrivateExpenses.expenseDate)),
      db
        .select()
        .from(ownerDocumentVault)
        .where(
          and(
            eq(ownerDocumentVault.ownerAccountId, ownerId),
            inArray(ownerDocumentVault.assetId, allAssetIds)
          )
        )
        .orderBy(desc(ownerDocumentVault.createdAt)),
      db
        .select()
        .from(ownerAlerts)
        .where(
          and(
            eq(ownerAlerts.ownerAccountId, ownerId),
            inArray(ownerAlerts.assetId, allAssetIds)
          )
        )
        .orderBy(desc(ownerAlerts.createdAt)),
      // Capa 1 Técnica (solo registros públicos del Pasaporte en vehículos activos sincronizados)
      activeSyncedAssetIds.length > 0
        ? db
            .select({
              id: technicalRecords.id,
              workOrderId: technicalRecords.workOrderId,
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
                inArray(technicalRecords.assetId, activeSyncedAssetIds),
                eq(technicalRecords.shareInPassport, true)
              )
            )
            .orderBy(desc(technicalRecords.createdAt))
        : Promise.resolve([]),
      // Capa 2A Comercial cliente (solo vehículos activos; NUNCA consulta Capa 3 ni subórdenes)
      activeSyncedAssetIds.length > 0
        ? db
            .select({
              id: workOrders.id,
              orderNumber: workOrders.orderNumber,
              assetId: workOrders.assetId,
              status: workOrders.status,
              stageName: workOrders.stageName,
              usageReading: workOrders.usageReading,
              usageUnit: workOrders.usageUnit,
              nextServiceKm: workOrders.nextServiceKm,
              nextServiceDate: workOrders.nextServiceDate,
              clientShareToken: workOrders.clientShareToken,
              updatedAt: workOrders.updatedAt,
              workshopName: organizations.tradeName,
              workshopCity: organizations.city,
              workshopWhatsapp: organizations.whatsappPhone,
            })
            .from(workOrders)
            .innerJoin(organizations, eq(workOrders.organizationId, organizations.id))
            .where(inArray(workOrders.assetId, activeSyncedAssetIds))
            .orderBy(desc(workOrders.updatedAt))
        : Promise.resolve([]),
    ]);

    const allOrderIds = Array.from(
      new Set([...orderRows.map((o) => o.id), ...passportRows.map((p) => p.workOrderId)])
    );

    const [lines, techByOrder] =
      allOrderIds.length > 0
        ? await Promise.all([
            db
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
              .where(inArray(commercialLineItems.workOrderId, allOrderIds)),
            db
              .select({
                workOrderId: technicalRecords.workOrderId,
                customerComplaint: technicalRecords.customerComplaint,
                technicalDiagnosis: technicalRecords.technicalDiagnosis,
                dtcCodes: technicalRecords.dtcCodes,
              })
              .from(technicalRecords)
              .where(inArray(technicalRecords.workOrderId, allOrderIds)),
          ])
        : [[], []];

    const plateByAsset = new Map(
      linkedVehicles.map((v) => [
        v.assetId,
        {
          plateDisplay: v.plateDisplay ?? 'SIN-PLACA',
          plateNormalized: v.plateNormalized ?? '',
        },
      ])
    );

    return NextResponse.json({
      owner: {
        ...owner,
        email: owner.email ?? '',
        idNumber: owner.idNumber ?? undefined,
      },
      vehicles: linkedVehicles.map((v) => {
        const latestOrder = orderRows.find((o) => o.assetId === v.assetId);
        const latestExpOdo = expenses.find(
          (e) => e.assetId === v.assetId && typeof e.odometerReading === 'number'
        )?.odometerReading;
        const bestReading = Math.max(latestOrder?.usageReading ?? 0, latestExpOdo ?? 0);

        return {
          id: v.id,
          assetId: v.assetId,
          nickname: v.nickname ?? `${v.brand} ${v.model}`,
          assetType: v.assetType,
          plateDisplay: v.plateDisplay ?? 'SIN-PLACA',
          plateNormalized: v.plateNormalized ?? '',
          vin: v.vin ?? undefined,
          brand: v.brand,
          model: v.model,
          year: v.year ?? 2022,
          fuelType: v.fuelType ?? 'Gasolina',
          color: v.color ?? 'Sin definir',
          currentUsageReading: bestReading,
          usageUnit: latestOrder?.usageUnit ?? 'KM',
          nextServiceKm: latestOrder?.nextServiceKm ?? undefined,
          nextServiceDate: latestOrder?.nextServiceDate ?? undefined,
          rtvCalendarMonth: v.rtvCalendarMonth ?? null,
          isActive: v.isActive,
          allowWorkshopHistorySync: v.allowWorkshopHistorySync,
          passportToken: v.passportToken,
        };
      }),
      expenses: expenses.map((e) => ({
        id: e.id,
        assetId: e.assetId,
        category: e.category,
        amount: Number(e.amount),
        odometerReading: e.odometerReading ?? undefined,
        expenseDate: e.expenseDate,
        notes: e.notes ?? '',
        receiptUrl: e.receiptUrl ?? undefined,
        createdAt: e.createdAt.toISOString(),
      })),
      documents: documents.map((d) => ({
        id: d.id,
        assetId: d.assetId,
        docType: d.docType,
        title: d.title,
        fileUrl: d.fileUrl,
        expiresOn: d.expiresOn ?? undefined,
        createdAt: d.createdAt.toISOString(),
      })),
      alerts: alerts.map((a) => ({
        id: a.id,
        assetId: a.assetId,
        alertType: a.alertType,
        title: a.title,
        dueDate: a.dueDate ?? undefined,
        dueKm: a.dueKm ?? undefined,
        isResolved: a.isResolved,
        createdAt: a.createdAt.toISOString(),
      })),
      passportRecords: passportRows.map((p) => ({
        id: p.id,
        assetId: p.assetId,
        plateNormalized: plateByAsset.get(p.assetId)?.plateNormalized ?? '',
        date: p.createdAt.toISOString().slice(0, 10),
        workshopName: p.workshopName,
        workshopCity: p.workshopCity,
        usageReading: p.usageReading ?? undefined,
        usageUnit: p.usageUnit,
        customerComplaint: p.customerComplaint ?? '',
        technicalDiagnosis: p.technicalDiagnosis ?? '',
        dtcCodes: p.dtcCodes,
        installedParts: lines
          .filter((l) => l.workOrderId === p.workOrderId && l.approvalState === 'APPROVED')
          .map((l) => ({
            description: l.description,
            origin: (l.partOrigin as PartOrigin | null) ?? undefined,
            warrantyMonths: l.warrantyMonths,
          })),
      })),
      activeWorkshopOrders: orderRows.map((order) => {
        const tech = techByOrder.find((t) => t.workOrderId === order.id);
        const normalizedStatus: WorkOrderStatus =
          order.status === 'CANCELLED' ? 'DELIVERED' : order.status;

        return {
          id: order.id,
          orderNumber: order.orderNumber,
          assetId: order.assetId,
          plateDisplay: plateByAsset.get(order.assetId)?.plateDisplay ?? 'SIN-PLACA',
          workshopName: order.workshopName,
          workshopCity: order.workshopCity,
          workshopWhatsapp: order.workshopWhatsapp,
          status: normalizedStatus,
          stageName: order.stageName ?? undefined,
          usageReading: order.usageReading ?? undefined,
          usageUnit: order.usageUnit,
          clientShareToken: order.clientShareToken,
          customerComplaint: tech?.customerComplaint ?? '',
          technicalDiagnosis: tech?.technicalDiagnosis ?? '',
          dtcCodes: tech?.dtcCodes ?? [],
          lines: lines
            .filter((l) => l.workOrderId === order.id)
            .map((l) => ({
              id: l.id,
              lineType: l.lineType as 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE',
              description: l.description,
              partOrigin: (l.partOrigin as PartOrigin | null) ?? undefined,
              warrantyMonths: l.warrantyMonths,
              quantity: Number(l.quantity),
              unitPrice: Number(l.unitPrice),
              approvalState: l.approvalState,
              approvedAt: l.approvedAt?.toISOString(),
            })),
          updatedAt: order.updatedAt.toISOString(),
        };
      }),
    });
  } catch (error) {
    console.error('[GET /api/garage/overview]', error);
    return NextResponse.json(
      { error: 'Error al consultar el resumen de AutoRed Garage.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireGarageSession();
  if (errorResponse) return errorResponse;

  try {
    const ownerId = session.ownerAccountId;
    const body = (await request.json()) as {
      lineId?: string;
      approvalState?: 'APPROVED' | 'REJECTED';
    };

    if (
      !body.lineId ||
      !UUID_REGEX.test(body.lineId) ||
      (body.approvalState !== 'APPROVED' && body.approvalState !== 'REJECTED')
    ) {
      return NextResponse.json({ error: 'Datos de aprobación inválidos.' }, { status: 400 });
    }

    // Verifica que la línea pertenezca a un vehículo activo del propietario autenticado
    const [ownershipCheck] = await db
      .select({
        lineId: commercialLineItems.id,
        workOrderId: workOrders.id,
        orderStatus: workOrders.status,
      })
      .from(commercialLineItems)
      .innerJoin(workOrders, eq(commercialLineItems.workOrderId, workOrders.id))
      .innerJoin(
        ownerVehicles,
        and(
          eq(ownerVehicles.assetId, workOrders.assetId),
          eq(ownerVehicles.ownerAccountId, ownerId),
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

    // Solo avanza a IN_PROGRESS si estaba en AWAITING_APPROVAL, no quedan pendientes y hay al menos 1 aprobado
    if (ownershipCheck.orderStatus === 'AWAITING_APPROVAL') {
      const [pendingRemaining, approvedRows] = await Promise.all([
        db
          .select({ id: commercialLineItems.id })
          .from(commercialLineItems)
          .where(
            and(
              eq(commercialLineItems.workOrderId, ownershipCheck.workOrderId),
              eq(commercialLineItems.approvalState, 'PENDING')
            )
          )
          .limit(1),
        db
          .select({ id: commercialLineItems.id })
          .from(commercialLineItems)
          .where(
            and(
              eq(commercialLineItems.workOrderId, ownershipCheck.workOrderId),
              eq(commercialLineItems.approvalState, 'APPROVED')
            )
          )
          .limit(1),
      ]);

      if (pendingRemaining.length === 0 && approvedRows.length > 0) {
        await db
          .update(workOrders)
          .set({ status: 'IN_PROGRESS', updatedAt: new Date() })
          .where(eq(workOrders.id, ownershipCheck.workOrderId));
      }
    }

    return NextResponse.json({ line: updated });
  } catch (error) {
    console.error('[PATCH /api/garage/overview]', error);
    return NextResponse.json(
      { error: 'No se pudo actualizar la aprobación del presupuesto.' },
      { status: 500 }
    );
  }
}