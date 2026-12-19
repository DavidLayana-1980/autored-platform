import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '@/db';
import {
  assets,
  commercialLineItems,
  inspectionItems,
  organizations,
  technicalRecords,
  workOrders,
} from '@/db/schema';
import type { CompressedPhoto, PartOrigin, TrafficLight } from '@/types/autored';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type PassportPhoto = CompressedPhoto & { shareInPassport?: boolean };

interface OdometerAuditSummary {
  status: 'CONSISTENT' | 'INCONSISTENCY_DETECTED' | 'SINGLE_READING' | 'NO_READINGS';
  readingsCount: number;
  firstReading: number | null;
  latestReading: number | null;
  unit: 'KM' | 'ENGINE_HOURS' | 'NONE';
  inconsistencyDetail: string | null;
}

interface ActiveWarrantyItem {
  description: string;
  lineType: 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE';
  origin: PartOrigin | null;
  warrantyMonths: number;
  workshopName: string;
  issuedDate: string;
  expiresOn: string;
}

function maskVin(vin?: string | null): string | null {
  if (!vin) return null;
  const clean = vin.trim().toUpperCase();
  if (clean.length < 6) return null;
  const visible = clean.slice(-6);
  const maskedPrefix = '•'.repeat(Math.max(4, clean.length - 6));
  return `${maskedPrefix}${visible}`;
}

function addMonthsIso(baseDate: Date, months: number): string {
  const copy = new Date(baseDate.getTime());
  copy.setUTCMonth(copy.getUTCMonth() + months);
  return copy.toISOString().slice(0, 10);
}

function computeOdometerAudit(
  rows: Array<{
    date: Date;
    usageReading: number | null;
    usageUnit: 'KM' | 'ENGINE_HOURS' | 'NONE';
  }>
): OdometerAuditSummary {
  const chronological = [...rows]
    .filter((r) => typeof r.usageReading === 'number' && r.usageReading > 0)
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  if (chronological.length === 0) {
    return {
      status: 'NO_READINGS',
      readingsCount: 0,
      firstReading: null,
      latestReading: null,
      unit: 'KM',
      inconsistencyDetail: null,
    };
  }

  const unit = chronological[chronological.length - 1]?.usageUnit ?? 'KM';

  if (chronological.length === 1) {
    const only = chronological[0].usageReading ?? 0;
    return {
      status: 'SINGLE_READING',
      readingsCount: 1,
      firstReading: only,
      latestReading: only,
      unit,
      inconsistencyDetail: null,
    };
  }

  let inconsistencyDetail: string | null = null;
  for (let i = 1; i < chronological.length; i += 1) {
    const prev = chronological[i - 1];
    const curr = chronological[i];
    const prevVal = prev.usageReading ?? 0;
    const currVal = curr.usageReading ?? 0;
    if (currVal < prevVal) {
      inconsistencyDetail = `Se registró ${currVal.toLocaleString('es-EC')} el ${curr.date.toISOString().slice(0, 10)}, menor a ${prevVal.toLocaleString('es-EC')} registrado el ${prev.date.toISOString().slice(0, 10)}.`;
      break;
    }
  }

  return {
    status: inconsistencyDetail ? 'INCONSISTENCY_DETECTED' : 'CONSISTENT',
    readingsCount: chronological.length,
    firstReading: chronological[0].usageReading ?? null,
    latestReading: chronological[chronological.length - 1].usageReading ?? null,
    unit,
    inconsistencyDetail,
  };
}

/**
 * Capa 1 estricta — Pasaporte Técnico Público del Vehículo (enfoque compraventa Ecuador).
 * Expone historial técnico compartido (shareInPassport = true), auditoría de odómetro,
 * trabajos/repuestos aprobados con garantía e inspección semáforo.
 * NUNCA expone precios, datos del cliente ni márgenes internos del taller.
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
        vin: assets.vin,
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
        orderStatus: workOrders.status,
        orderNumber: workOrders.orderNumber,
        usageReading: workOrders.usageReading,
        usageUnit: workOrders.usageUnit,
        workshopId: organizations.id,
        workshopName: organizations.tradeName,
        workshopCity: organizations.city,
        workshopSector: organizations.sector,
        workshopVerified: organizations.isVerified,
      })
      .from(technicalRecords)
      .innerJoin(workOrders, eq(technicalRecords.workOrderId, workOrders.id))
      .innerJoin(organizations, eq(technicalRecords.organizationId, organizations.id))
      .where(
        and(
          eq(technicalRecords.assetId, asset.id),
          eq(technicalRecords.shareInPassport, true),
          ne(workOrders.status, 'CANCELLED')
        )
      )
      .orderBy(desc(technicalRecords.createdAt));

    const orderIds = techRows.map((r) => r.workOrderId);
    const techIds = techRows.map((r) => r.id);

    const [approvedItemsRows, inspRows] = await Promise.all([
      orderIds.length > 0
        ? db
            .select({
              workOrderId: commercialLineItems.workOrderId,
              lineType: commercialLineItems.lineType,
              description: commercialLineItems.description,
              partOrigin: commercialLineItems.partOrigin,
              warrantyMonths: commercialLineItems.warrantyMonths,
            })
            .from(commercialLineItems)
            .where(
              and(
                inArray(commercialLineItems.workOrderId, orderIds),
                eq(commercialLineItems.approvalState, 'APPROVED')
              )
            )
        : Promise.resolve([]),
      techIds.length > 0
        ? db
            .select({
              technicalRecordId: inspectionItems.technicalRecordId,
              label: inspectionItems.label,
              systemGroup: inspectionItems.systemGroup,
              condition: inspectionItems.condition,
              findingNote: inspectionItems.findingNote,
            })
            .from(inspectionItems)
            .where(inArray(inspectionItems.technicalRecordId, techIds))
        : Promise.resolve([]),
    ]);

    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);

    const activeWarranties: ActiveWarrantyItem[] = [];
    const distinctWorkshopIds = new Set<string>();
    const verifiedWorkshopIds = new Set<string>();
    let sealedVisitsCount = 0;

    const entries = techRows.map((row) => {
      const isSealed =
        row.orderStatus === 'READY_FOR_PICKUP' || row.orderStatus === 'DELIVERED';
      if (isSealed) sealedVisitsCount += 1;
      distinctWorkshopIds.add(row.workshopId);
      if (row.workshopVerified) verifiedWorkshopIds.add(row.workshopId);

      const entryApprovedItems = approvedItemsRows
        .filter((item) => item.workOrderId === row.workOrderId)
        .map((item) => {
          const lineType = item.lineType as 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE';
          const origin = (item.partOrigin as PartOrigin | null) ?? null;

          if (item.warrantyMonths > 0) {
            const expiresOn = addMonthsIso(row.createdAt, item.warrantyMonths);
            if (expiresOn >= todayIso) {
              activeWarranties.push({
                description: item.description,
                lineType,
                origin,
                warrantyMonths: item.warrantyMonths,
                workshopName: row.workshopName,
                issuedDate: row.createdAt.toISOString().slice(0, 10),
                expiresOn,
              });
            }
          }

          return {
            lineType,
            description: item.description,
            origin,
            warrantyMonths: item.warrantyMonths,
          };
        });

      const entryInsp = inspRows.filter((i) => i.technicalRecordId === row.id);
      const okCount = entryInsp.filter((i) => i.condition === 'GREEN').length;
      const attentionCount = entryInsp.filter((i) => i.condition === 'YELLOW').length;
      const urgentCount = entryInsp.filter((i) => i.condition === 'RED').length;
      const flaggedItems = entryInsp
        .filter((i) => i.condition === 'YELLOW' || i.condition === 'RED')
        .slice(0, 8)
        .map((i) => ({
          label: i.label,
          systemGroup: i.systemGroup,
          condition: i.condition as TrafficLight,
          note: i.findingNote ?? null,
        }));

      const rawPhotos = Array.isArray(row.receptionPhotos)
        ? (row.receptionPhotos as PassportPhoto[])
        : [];
      // Respeta bandera privada por foto si fue desmarcada del pasaporte público
      const publicPhotos = rawPhotos
        .filter((p) => p && typeof p.url === 'string' && p.shareInPassport !== false)
        .map((p) => ({
          id: p.id,
          url: p.url,
          caption: p.caption,
          compressedKb: p.compressedKb,
          createdAt: p.createdAt,
        }));

      return {
        id: row.id,
        orderNumber: row.orderNumber,
        date: row.createdAt.toISOString(),
        isSealed,
        orderStatus: row.orderStatus,
        workshopName: row.workshopName,
        workshopCity: row.workshopCity,
        workshopSector: row.workshopSector ?? null,
        workshopVerified: row.workshopVerified,
        usageReading: row.usageReading ?? 0,
        usageUnit: row.usageUnit,
        customerComplaint: row.customerComplaint,
        technicalDiagnosis: row.technicalDiagnosis,
        dtcCodes: row.dtcCodes ?? [],
        photos: publicPhotos,
        inspectionSummary:
          entryInsp.length > 0
            ? {
                total: entryInsp.length,
                okCount,
                attentionCount,
                urgentCount,
                flaggedItems,
              }
            : null,
        approvedServices: entryApprovedItems,
        // Retrocompatibilidad con consumidores previos
        installedParts: entryApprovedItems
          .filter((i) => i.lineType === 'PART')
          .map((p) => ({
            description: p.description,
            origin: (p.origin ?? 'WORKSHOP_STOCK') as PartOrigin,
            warrantyMonths: p.warrantyMonths,
          })),
      };
    });

    const odometerAudit = computeOdometerAudit(
      techRows.map((r) => ({
        date: r.createdAt,
        usageReading: r.usageReading,
        usageUnit: r.usageUnit,
      }))
    );

    const fingerprint = crypto
      .createHash('sha256')
      .update(`${asset.passportToken}:${techRows.length}:${sealedVisitsCount}`)
      .digest('hex')
      .slice(0, 8)
      .toUpperCase();

    return NextResponse.json({
      generatedAt: now.toISOString(),
      verificationCode: `AR-${fingerprint.slice(0, 4)}-${fingerprint.slice(4)}`,
      asset: {
        id: asset.id,
        assetType: asset.assetType,
        plateDisplay: asset.plateDisplay,
        vinMasked: maskVin(asset.vin),
        brand: asset.brand,
        model: asset.model,
        year: asset.year,
        fuelType: asset.fuelType,
        color: asset.color,
        passportToken: asset.passportToken,
      },
      summary: {
        totalVisits: techRows.length,
        sealedVisits: sealedVisitsCount,
        distinctWorkshops: distinctWorkshopIds.size,
        verifiedWorkshops: verifiedWorkshopIds.size,
        activeWarrantiesCount: activeWarranties.length,
      },
      odometerAudit,
      activeWarranties: activeWarranties.slice(0, 12),
      entries,
    });
  } catch (error) {
    console.error('[GET /api/public/passport/[token]]', error);
    return NextResponse.json(
      { error: 'Error al consultar el pasaporte técnico.' },
      { status: 500 }
    );
  }
}