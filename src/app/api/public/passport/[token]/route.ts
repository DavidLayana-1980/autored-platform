import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import {
  assets,
  commercialLineItems,
  organizations,
  technicalRecords,
  workOrders,
} from '@/db/schema';
import type { CompressedPhoto, PartOrigin } from '@/types/autored';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Capa 1 estricta — Pasaporte Técnico Público del Vehículo.
 * Solo expone historial técnico compartido (shareInPassport = true), kilometraje y
 * repuestos instalados con su origen y garantía. NUNCA expone precios, cliente ni ledger interno.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    if (!UUID_REGEX.test(token)) {
      return NextResponse.json({ error: 'Pasaporte técnico inválido.' }, { status: 404 });
    }

    const [asset] = await db
      .select({
        id: assets.id,
        assetType: assets.assetType,
        plateDisplay: assets.plateDisplay,
        brand: assets.brand,
        model: assets.model,
        year: assets.year,
        fuelType: assets.fuelType,
        color: assets.color,
        passportToken: assets.passportToken,
      })
      .from(assets)
      .where(eq(assets.passportToken, token))
      .limit(1);

    if (!asset) {
      return NextResponse.json({ error: 'Vehículo no encontrado en AutoRed.' }, { status: 404 });
    }

    const techRows = await db
      .select({
        id: technicalRecords.id,
        workOrderId: technicalRecords.workOrderId,
        customerComplaint: technicalRecords.customerComplaint,
        technicalDiagnosis: technicalRecords.technicalDiagnosis,
        dtcCodes: technicalRecords.dtcCodes,
        receptionPhotos: technicalRecords.receptionPhotos,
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
          eq(technicalRecords.assetId, asset.id),
          eq(technicalRecords.shareInPassport, true)
        )
      )
      .orderBy(desc(technicalRecords.createdAt));

    const orderIds = techRows.map((r) => r.workOrderId);
    const installedPartsRows =
      orderIds.length > 0
        ? await db
            .select({
              workOrderId: commercialLineItems.workOrderId,
              description: commercialLineItems.description,
              partOrigin: commercialLineItems.partOrigin,
              warrantyMonths: commercialLineItems.warrantyMonths,
            })
            .from(commercialLineItems)
            .where(
              and(
                inArray(commercialLineItems.workOrderId, orderIds),
                eq(commercialLineItems.lineType, 'PART'),
                eq(commercialLineItems.approvalState, 'APPROVED')
              )
            )
        : [];

    return NextResponse.json({
      asset,
      entries: techRows.map((row) => ({
        id: row.id,
        date: row.createdAt.toISOString(),
        workshopName: row.workshopName,
        workshopCity: row.workshopCity,
        usageReading: row.usageReading ?? 0,
        usageUnit: row.usageUnit,
        customerComplaint: row.customerComplaint,
        technicalDiagnosis: row.technicalDiagnosis,
        dtcCodes: row.dtcCodes ?? [],
        photos: Array.isArray(row.receptionPhotos)
          ? (row.receptionPhotos as CompressedPhoto[])
          : [],
        installedParts: installedPartsRows
          .filter((p) => p.workOrderId === row.workOrderId)
          .map((p) => ({
            description: p.description,
            origin: (p.partOrigin as PartOrigin | null) ?? 'WORKSHOP_STOCK',
            warrantyMonths: p.warrantyMonths,
          })),
      })),
    });
  } catch (error) {
    console.error('[GET /api/public/passport/[token]]', error);
    return NextResponse.json(
      { error: 'Error al consultar el pasaporte técnico.' },
      { status: 500 }
    );
  }
}