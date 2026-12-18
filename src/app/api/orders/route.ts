import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import {
  assets,
  commercialLineItems,
  customers,
  inspectionItems,
  internalOrderLedger,
  payments,
  subWorkOrders,
  technicalRecords,
  workOrders,
} from '@/db/schema';
import { ensurePilotSeedData } from '@/lib/bootstrapDb';
import type {
  AssetType,
  CompressedPhoto,
  PartOrigin,
  SubOrderStatus,
  TrafficLight,
  UsageUnit,
  WorkOrder,
  WorkOrderStatus,
  WorkflowMode,
} from '@/types/autored';
import { formatPlateDisplay, normalizePlate } from '@/utils/whatsapp';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  try {
    const pilot = await ensurePilotSeedData();
    const requestedOrgId = request.nextUrl.searchParams.get('organizationId');
    const organizationId =
      requestedOrgId && UUID_REGEX.test(requestedOrgId) ? requestedOrgId : pilot.organizationId;

    const orderRows = await db
      .select({
        order: workOrders,
        asset: assets,
        customer: customers,
      })
      .from(workOrders)
      .innerJoin(assets, eq(workOrders.assetId, assets.id))
      .innerJoin(customers, eq(workOrders.customerId, customers.id))
      .where(eq(workOrders.organizationId, organizationId))
      .orderBy(desc(workOrders.updatedAt));

    if (orderRows.length === 0) {
      return NextResponse.json({ organizationId, orders: [] });
    }

    const orderIds = orderRows.map((r) => r.order.id);

    const [techRows, lineRows, payRows, subRows, ledgerRows] = await Promise.all([
      db.select().from(technicalRecords).where(inArray(technicalRecords.workOrderId, orderIds)),
      db
        .select()
        .from(commercialLineItems)
        .where(inArray(commercialLineItems.workOrderId, orderIds)),
      db.select().from(payments).where(inArray(payments.workOrderId, orderIds)),
      db.select().from(subWorkOrders).where(inArray(subWorkOrders.workOrderId, orderIds)),
      db
        .select()
        .from(internalOrderLedger)
        .where(inArray(internalOrderLedger.workOrderId, orderIds)),
    ]);

    const techIds = techRows.map((t) => t.id);
    const inspRows =
      techIds.length > 0
        ? await db
            .select()
            .from(inspectionItems)
            .where(inArray(inspectionItems.technicalRecordId, techIds))
        : [];

    const hydrated: WorkOrder[] = orderRows.map(({ order, asset, customer }) => {
      const tech = techRows.find((t) => t.workOrderId === order.id);
      const ledger = ledgerRows.find((l) => l.workOrderId === order.id);
      const orderLines = lineRows.filter((l) => l.workOrderId === order.id);
      const orderPayments = payRows.filter((p) => p.workOrderId === order.id);
      const orderSubs = subRows.filter((s) => s.workOrderId === order.id);
      const orderInsp = tech
        ? inspRows.filter((i) => i.technicalRecordId === tech.id)
        : [];

      const normalizedStatus: WorkOrderStatus =
        order.status === 'CANCELLED' ? 'DELIVERED' : order.status;

      return {
        id: order.id,
        orderNumber: order.orderNumber,
        organizationId: order.organizationId,
        workflowMode: order.workflowMode,
        status: normalizedStatus,
        stageName: order.stageName ?? undefined,
        asset: {
          id: asset.id,
          assetType: asset.assetType,
          plateNormalized: asset.plateNormalized ?? undefined,
          plateDisplay: asset.plateDisplay ?? undefined,
          vin: asset.vin ?? undefined,
          brand: asset.brand,
          model: asset.model,
          year: asset.year ?? undefined,
          fuelType: asset.fuelType ?? undefined,
          color: asset.color ?? undefined,
          componentCategory: asset.componentCategory ?? undefined,
          componentSerial: asset.componentSerial ?? undefined,
          passportToken: asset.passportToken,
        },
        customer: {
          id: customer.id,
          fullName: customer.fullName,
          whatsappPhone: customer.whatsappPhone,
          idNumber: customer.idNumber ?? undefined,
        },
        usageReading: order.usageReading ?? undefined,
        usageUnit: order.usageUnit,
        fuelLevelPct: order.fuelLevelPct ?? undefined,
        assignedTechnician: order.assignedTechnician ?? 'Por asignar',
        clientShareToken: order.clientShareToken,
        nextServiceDate: order.nextServiceDate ?? undefined,
        nextServiceKm: order.nextServiceKm ?? undefined,
        billingDocType: 'PROFORMA',
        synced: true,
        createdAt: order.createdAt.toISOString(),
        updatedAt: order.updatedAt.toISOString(),
        technical: {
          customerComplaint: tech?.customerComplaint ?? '',
          technicalDiagnosis: tech?.technicalDiagnosis ?? '',
          dtcCodes: tech?.dtcCodes ?? [],
          photos: Array.isArray(tech?.receptionPhotos)
            ? (tech.receptionPhotos as CompressedPhoto[])
            : [],
          inspectionItems: orderInsp.map((i) => ({
            id: i.id,
            code: i.catalogCode ?? i.id,
            label: i.label,
            systemGroup: i.systemGroup,
            condition: i.condition as TrafficLight,
            note: i.findingNote ?? undefined,
            photoUrl: i.photoUrl ?? undefined,
          })),
          shareInPassport: tech?.shareInPassport ?? true,
        },
        commercialLines: orderLines.map((l) => ({
          id: l.id,
          catalogCode: l.catalogCode ?? undefined,
          lineType: l.lineType as 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE',
          description: l.description,
          partOrigin: (l.partOrigin as PartOrigin | null) ?? undefined,
          warrantyMonths: l.warrantyMonths,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
          approvalState: l.approvalState,
          approvedAt: l.approvedAt?.toISOString(),
          linkedSubOrderId: l.linkedSubOrderId ?? undefined,
        })),
        payments: orderPayments.map((p) => ({
          id: p.id,
          method: p.method,
          amount: Number(p.amount),
          referenceCode: p.referenceCode ?? undefined,
          paidAt: p.paidAt.toISOString(),
        })),
        subOrders: orderSubs.map((s) => {
          const normalizedSubStatus: SubOrderStatus =
            s.status === 'RECEIVED_BY_PARTNER'
              ? 'IN_PROGRESS'
              : s.status === 'RETURNED'
                ? 'READY'
                : s.status;

          return {
            id: s.id,
            guestToken: s.guestToken,
            partnerName: s.partnerName,
            partnerWhatsapp: s.partnerWhatsapp,
            hideCustomerIdentity: s.hideCustomerIdentity,
            componentDescription: s.componentDescription,
            technicalBrief: s.technicalBrief,
            originPhotos: Array.isArray(s.originPhotos)
              ? (s.originPhotos as CompressedPhoto[])
              : [],
            partnerReport: s.partnerReport ?? undefined,
            partnerPhotos: Array.isArray(s.partnerPhotos)
              ? (s.partnerPhotos as CompressedPhoto[])
              : [],
            partnerCost: s.partnerCost !== null ? Number(s.partnerCost) : null,
            status: normalizedSubStatus,
            createdAt: s.createdAt.toISOString(),
          };
        }),
        internalLedger: {
          partsActualCost: ledger ? Number(ledger.partsActualCost) : 0,
          privateNotes: ledger?.privateNotes ?? '',
          supplierNotes: ledger?.supplierNotes ?? '',
        },
      };
    });

    return NextResponse.json({ organizationId, orders: hydrated });
  } catch (error) {
    console.error('[GET /api/orders]', error);
    return NextResponse.json({ error: 'Error al listar órdenes de trabajo.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const pilot = await ensurePilotSeedData();
    const body = (await request.json()) as {
      organizationId?: string;
      workflowMode?: WorkflowMode;
      stageName?: string;
      assignedTechnician?: string;
      usageReading?: number;
      usageUnit?: UsageUnit;
      fuelLevelPct?: number;
      customer: {
        fullName: string;
        whatsappPhone: string;
        idNumber?: string;
      };
      asset: {
        assetType: AssetType;
        plate?: string;
        vin?: string;
        brand: string;
        model: string;
        year?: number;
        fuelType?: string;
        color?: string;
        componentCategory?: string;
        componentSerial?: string;
      };
      customerComplaint?: string;
      photos?: CompressedPhoto[];
      inspectionItems?: Array<{
        code: string;
        label: string;
        systemGroup: string;
        condition: TrafficLight;
        note?: string;
      }>;
      initialLines?: Array<{
        catalogCode?: string;
        lineType: 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE';
        description: string;
        partOrigin?: PartOrigin;
        warrantyMonths: number;
        quantity: number;
        unitPrice: number;
      }>;
    };

    const organizationId =
      body.organizationId && UUID_REGEX.test(body.organizationId)
        ? body.organizationId
        : pilot.organizationId;

    if (!body.customer?.fullName?.trim() || !body.asset?.brand?.trim()) {
      return NextResponse.json(
        { error: 'Nombre del cliente y marca/pieza del activo son obligatorios.' },
        { status: 400 }
      );
    }

    const plateNorm = body.asset.plate ? normalizePlate(body.asset.plate) : null;
    const plateDisp = plateNorm ? formatPlateDisplay(plateNorm) : null;

    const result = await db.transaction(async (tx) => {
      // 1. Buscar o crear cliente dentro del taller
      const cleanPhone = body.customer.whatsappPhone.replace(/\D/g, '') || '0990000000';
      let [customer] = await tx
        .select()
        .from(customers)
        .where(
          and(
            eq(customers.organizationId, organizationId),
            eq(customers.whatsappPhone, cleanPhone)
          )
        )
        .limit(1);

      if (!customer) {
        [customer] = await tx
          .insert(customers)
          .values({
            organizationId,
            fullName: body.customer.fullName.trim(),
            whatsappPhone: cleanPhone,
            idNumber: body.customer.idNumber?.trim() || null,
          })
          .returning();
      }

      // 2. Buscar o crear activo neutro por placa (conecta automáticamente con AutoRed Garage)
      let asset;
      if (plateNorm && body.asset.assetType !== 'STANDALONE_PART') {
        [asset] = await tx
          .select()
          .from(assets)
          .where(eq(assets.plateNormalized, plateNorm))
          .limit(1);
      }

      if (!asset) {
        [asset] = await tx
          .insert(assets)
          .values({
            assetType: body.asset.assetType,
            plateNormalized: plateNorm,
            plateDisplay: plateDisp,
            vin: body.asset.vin?.trim().toUpperCase() || null,
            brand: body.asset.brand.trim(),
            model: body.asset.model?.trim() || 'Sin especificar',
            year: body.asset.year ?? null,
            fuelType: body.asset.fuelType ?? null,
            color: body.asset.color ?? null,
            componentCategory: body.asset.componentCategory ?? null,
            componentSerial: body.asset.componentSerial ?? null,
          })
          .returning();
      }

      // 3. Crear orden de trabajo
      const orderNumber = `OT-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
      const [order] = await tx
        .insert(workOrders)
        .values({
          organizationId,
          orderNumber,
          assetId: asset.id,
          customerId: customer.id,
          workflowMode: body.workflowMode ?? 'DIAGNOSTIC',
          status: 'RECEIVED',
          stageName: body.stageName ?? null,
          usageReading: body.usageReading ?? null,
          usageUnit: body.usageUnit ?? 'KM',
          fuelLevelPct: body.fuelLevelPct ?? null,
          assignedTechnician: body.assignedTechnician?.trim() || 'Por asignar',
        })
        .returning();

      // 4. Capa 1: Registro técnico
      const [tech] = await tx
        .insert(technicalRecords)
        .values({
          workOrderId: order.id,
          assetId: asset.id,
          organizationId,
          customerComplaint: body.customerComplaint?.trim() || '',
          technicalDiagnosis: '',
          dtcCodes: [],
          receptionPhotos: body.photos ?? [],
          shareInPassport: true,
        })
        .returning();

      if (body.inspectionItems && body.inspectionItems.length > 0) {
        await tx.insert(inspectionItems).values(
          body.inspectionItems.map((item) => ({
            technicalRecordId: tech.id,
            catalogCode: item.code,
            label: item.label,
            systemGroup: item.systemGroup,
            condition: item.condition,
            findingNote: item.note ?? null,
          }))
        );
      }

      // 5. Capa 2A: Líneas iniciales
      if (body.initialLines && body.initialLines.length > 0) {
        await tx.insert(commercialLineItems).values(
          body.initialLines.map((line) => ({
            workOrderId: order.id,
            organizationId,
            catalogCode: line.catalogCode ?? null,
            lineType: line.lineType,
            description: line.description,
            partOrigin: line.partOrigin ?? null,
            warrantyMonths: line.warrantyMonths,
            quantity: line.quantity.toFixed(2),
            unitPrice: line.unitPrice.toFixed(2),
            approvalState: 'PENDING' as const,
          }))
        );
      }

      // 6. Capa 3: Ledger interno privado
      await tx.insert(internalOrderLedger).values({
        workOrderId: order.id,
        organizationId,
        partsActualCost: '0.00',
        privateNotes: '',
        supplierNotes: '',
      });

      return { order, asset, customer };
    });

    return NextResponse.json(
      {
        id: result.order.id,
        orderNumber: result.order.orderNumber,
        clientShareToken: result.order.clientShareToken,
        passportToken: result.asset.passportToken,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[POST /api/orders]', error);
    return NextResponse.json({ error: 'No se pudo crear la orden de trabajo.' }, { status: 500 });
  }
}