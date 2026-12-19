import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import { db } from '@/db';
import {
  assetOwnerships,
  assets,
  customers,
  fleetAccounts,
  workOrders,
} from '@/db/schema';
import { requireWorkshopSession, verifySameOrigin } from '@/lib/auth';
import type { UsageUnit } from '@/types/autored';
import type { FleetAccount } from '@/types/autored-extended';
import { formatPlateDisplay, normalizePlate } from '@/utils/whatsapp';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_USAGE_UNITS = new Set<UsageUnit>(['KM', 'MILES', 'ENGINE_HOURS', 'NONE']);

export async function GET() {
  const { session, errorResponse } = await requireWorkshopSession();
  if (errorResponse) return errorResponse;

  // El rol Técnico no gestiona cuentas corporativas ni crédito de flotas
  if (session.role === 'WORKSHOP_TECHNICIAN') {
    return NextResponse.json({
      organizationId: session.organizationId,
      fleets: [],
    });
  }

  try {
    const orgId = session.organizationId;

    const fleetRows = await db
      .select()
      .from(fleetAccounts)
      .where(eq(fleetAccounts.organizationId, orgId))
      .orderBy(desc(fleetAccounts.createdAt));

    if (fleetRows.length === 0) {
      return NextResponse.json({ organizationId: orgId, fleets: [] });
    }

    const ownershipRows = await db
      .select({
        fleetAccountId: assetOwnerships.fleetAccountId,
        assetId: assets.id,
        plateDisplay: assets.plateDisplay,
        plateNormalized: assets.plateNormalized,
        brand: assets.brand,
        model: assets.model,
        year: assets.year,
      })
      .from(assetOwnerships)
      .innerJoin(assets, eq(assetOwnerships.assetId, assets.id))
      .where(
        and(
          eq(assetOwnerships.organizationId, orgId),
          eq(assetOwnerships.isCurrent, true),
          isNotNull(assetOwnerships.fleetAccountId)
        )
      );

    const assetIds = Array.from(new Set(ownershipRows.map((r) => r.assetId)));
    const latestOrderByAsset = new Map<
      string,
      {
        id: string;
        status: string;
        usageReading: number;
        usageUnit: UsageUnit;
        nextServiceKm?: number;
      }
    >();

    if (assetIds.length > 0) {
      const orderRows = await db
        .select({
          id: workOrders.id,
          assetId: workOrders.assetId,
          status: workOrders.status,
          usageReading: workOrders.usageReading,
          usageUnit: workOrders.usageUnit,
          nextServiceKm: workOrders.nextServiceKm,
          createdAt: workOrders.createdAt,
        })
        .from(workOrders)
        .where(
          and(eq(workOrders.organizationId, orgId), inArray(workOrders.assetId, assetIds))
        )
        .orderBy(desc(workOrders.createdAt));

      for (const ord of orderRows) {
        if (!latestOrderByAsset.has(ord.assetId)) {
          latestOrderByAsset.set(ord.assetId, {
            id: ord.id,
            status: ord.status,
            usageReading: ord.usageReading ?? 0,
            usageUnit: ord.usageUnit as UsageUnit,
            nextServiceKm: ord.nextServiceKm ?? undefined,
          });
        }
      }
    }

    const fleets: FleetAccount[] = fleetRows.map((f) => {
      const vehicles = ownershipRows
        .filter((r) => r.fleetAccountId === f.id && r.plateNormalized)
        .map((r) => {
          const latest = latestOrderByAsset.get(r.assetId);
          const isActiveOrder =
            latest &&
            latest.status !== 'DELIVERED' &&
            latest.status !== 'CANCELLED';

          let health: 'GREEN' | 'YELLOW' | 'RED' = 'GREEN';
          if (
            latest?.nextServiceKm &&
            latest.usageReading >= latest.nextServiceKm
          ) {
            health = 'RED';
          } else if (
            isActiveOrder ||
            (latest?.nextServiceKm && latest.nextServiceKm - latest.usageReading <= 1000)
          ) {
            health = 'YELLOW';
          }

          return {
            plateDisplay: r.plateDisplay ?? formatPlateDisplay(r.plateNormalized ?? ''),
            plateNormalized: r.plateNormalized ?? '',
            brand: r.brand,
            model: r.model,
            year: r.year ?? 2022,
            lastUsageReading: latest?.usageReading ?? 0,
            usageUnit: latest?.usageUnit ?? 'KM',
            nextServiceKm: latest?.nextServiceKm,
            health,
            activeOrderId: isActiveOrder ? latest.id : undefined,
          };
        });

      return {
        id: f.id,
        companyName: f.companyName,
        ruc: f.ruc ?? '',
        managerName: f.managerName,
        managerWhatsapp: f.managerWhatsapp,
        creditDays: f.creditDays,
        portalToken: f.portalToken,
        vehicles,
      };
    });

    return NextResponse.json({ organizationId: orgId, fleets });
  } catch (error) {
    console.error('[GET /api/fleets]', error);
    return NextResponse.json(
      { error: 'Error al cargar las cuentas de flotas.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireWorkshopSession();
  if (errorResponse) return errorResponse;

  if (session.role === 'WORKSHOP_TECHNICIAN') {
    return NextResponse.json(
      { error: 'Solo el Dueño o Asesor puede gestionar flotas y vehículos corporativos.' },
      { status: 403 }
    );
  }

  try {
    const orgId = session.organizationId;
    const body = (await request.json()) as {
      action?: 'CREATE_FLEET' | 'ADD_VEHICLE';
      // CREATE_FLEET
      companyName?: string;
      ruc?: string;
      managerName?: string;
      managerWhatsapp?: string;
      creditDays?: number;
      // ADD_VEHICLE
      fleetId?: string;
      plate?: string;
      brand?: string;
      model?: string;
      year?: number;
      lastUsageReading?: number;
      usageUnit?: UsageUnit;
    };

    if (body.action === 'ADD_VEHICLE') {
      if (!body.fleetId || !UUID_REGEX.test(body.fleetId)) {
        return NextResponse.json({ error: 'Cuenta de flota inválida.' }, { status: 400 });
      }

      const [fleet] = await db
        .select()
        .from(fleetAccounts)
        .where(and(eq(fleetAccounts.id, body.fleetId), eq(fleetAccounts.organizationId, orgId)))
        .limit(1);

      if (!fleet) {
        return NextResponse.json({ error: 'Flota no encontrada.' }, { status: 404 });
      }

      const plateNormalized = normalizePlate(body.plate ?? '');
      if (plateNormalized.length < 5) {
        return NextResponse.json(
          { error: 'Ingresa una placa ecuatoriana válida (ej. PBX-4821).' },
          { status: 400 }
        );
      }

      const brand = body.brand?.trim();
      if (!brand) {
        return NextResponse.json({ error: 'La marca del vehículo es obligatoria.' }, { status: 400 });
      }

      const model = body.model?.trim() || 'Vehículo de flota';
      const plateDisplay = formatPlateDisplay(plateNormalized);
      const year =
        typeof body.year === 'number' && Number.isFinite(body.year) && body.year >= 1950 && body.year <= 2035
          ? Math.round(body.year)
          : 2022;
      const usageReading =
        typeof body.lastUsageReading === 'number' && Number.isFinite(body.lastUsageReading)
          ? Math.max(0, Math.round(body.lastUsageReading))
          : 0;
      const usageUnit: UsageUnit =
        body.usageUnit && VALID_USAGE_UNITS.has(body.usageUnit) ? body.usageUnit : 'KM';

      // 1. Buscar o crear activo por placa
      let [asset] = await db
        .select()
        .from(assets)
        .where(eq(assets.plateNormalized, plateNormalized))
        .limit(1);

      if (!asset) {
        const [createdAsset] = await db
          .insert(assets)
          .values({
            assetType: 'VEHICLE_LIGHT',
            plateNormalized,
            plateDisplay,
            brand,
            model,
            year,
          })
          .returning();
        asset = createdAsset;
      }

      // 2. Buscar o crear cliente corporativo para la flota
      let [fleetCustomer] = await db
        .select()
        .from(customers)
        .where(and(eq(customers.organizationId, orgId), eq(customers.fleetAccountId, fleet.id)))
        .limit(1);

      if (!fleetCustomer) {
        const [createdCustomer] = await db
          .insert(customers)
          .values({
            organizationId: orgId,
            fleetAccountId: fleet.id,
            fullName: `${fleet.companyName} (${fleet.managerName})`,
            idNumber: fleet.ruc,
            whatsappPhone: fleet.managerWhatsapp,
          })
          .returning();
        fleetCustomer = createdCustomer;
      }

      // 3. Vincular propiedad activa a la flota (sin duplicar)
      const [existingLink] = await db
        .select({ id: assetOwnerships.id })
        .from(assetOwnerships)
        .where(
          and(
            eq(assetOwnerships.organizationId, orgId),
            eq(assetOwnerships.assetId, asset.id),
            eq(assetOwnerships.fleetAccountId, fleet.id),
            eq(assetOwnerships.isCurrent, true)
          )
        )
        .limit(1);

      if (!existingLink) {
        await db.insert(assetOwnerships).values({
          assetId: asset.id,
          customerId: fleetCustomer.id,
          fleetAccountId: fleet.id,
          organizationId: orgId,
          isCurrent: true,
        });
      }

      const vehicle: FleetAccount['vehicles'][number] = {
        plateDisplay,
        plateNormalized,
        brand: asset.brand,
        model: asset.model,
        year: asset.year ?? year,
        lastUsageReading: usageReading,
        usageUnit,
        nextServiceKm: usageReading > 0 ? usageReading + 5000 : undefined,
        health: 'GREEN',
      };

      return NextResponse.json({ vehicle }, { status: 201 });
    }

    // CREATE_FLEET
    const companyName = body.companyName?.trim();
    const managerName = body.managerName?.trim();
    if (!companyName || !managerName) {
      return NextResponse.json(
        { error: 'Empresa / titular y nombre del encargado son obligatorios.' },
        { status: 400 }
      );
    }

    const rucClean = (body.ruc ?? '').replace(/\D/g, '').slice(0, 13) || null;
    const whatsappClean =
      (body.managerWhatsapp ?? '').replace(/\D/g, '').slice(0, 20) || '0990000000';
    const creditDays =
      typeof body.creditDays === 'number' && Number.isFinite(body.creditDays)
        ? Math.max(0, Math.min(180, Math.round(body.creditDays)))
        : 15;

    const [created] = await db
      .insert(fleetAccounts)
      .values({
        organizationId: orgId,
        companyName: companyName.slice(0, 120),
        ruc: rucClean,
        managerName: managerName.slice(0, 100),
        managerWhatsapp: whatsappClean,
        creditDays,
      })
      .returning();

    const fleet: FleetAccount = {
      id: created.id,
      companyName: created.companyName,
      ruc: created.ruc ?? '',
      managerName: created.managerName,
      managerWhatsapp: created.managerWhatsapp,
      creditDays: created.creditDays,
      portalToken: created.portalToken,
      vehicles: [],
    };

    return NextResponse.json({ fleet }, { status: 201 });
  } catch (error) {
    console.error('[POST /api/fleets]', error);
    return NextResponse.json(
      { error: 'Error al guardar la información de la flota.' },
      { status: 500 }
    );
  }
}