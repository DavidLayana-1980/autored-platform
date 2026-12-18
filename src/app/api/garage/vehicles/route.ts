import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { ownerVehicles } from '@/db/garage-schema';
import { assets } from '@/db/schema';
import { requireGarageSession, verifySameOrigin } from '@/lib/auth';
import type { AssetType } from '@/types/autored';
import { getRtvMonthFromPlate } from '@/utils/ecuadorRtv';
import { formatPlateDisplay, normalizePlate } from '@/utils/whatsapp';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_ASSET_TYPES = new Set<AssetType>([
  'VEHICLE_LIGHT',
  'VEHICLE_HEAVY',
  'MOTORCYCLE',
  'MACHINERY',
  'STANDALONE_PART',
]);

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireGarageSession();
  if (errorResponse) return errorResponse;

  try {
    const ownerId = session.ownerAccountId;
    const body = (await request.json()) as {
      nickname?: string;
      assetType?: AssetType;
      plate: string;
      vin?: string;
      brand: string;
      model: string;
      year?: number;
      fuelType?: string;
      color?: string;
    };

    const plateNormalized = normalizePlate(body.plate || '');
    if (!plateNormalized || !body.brand?.trim() || !body.model?.trim()) {
      return NextResponse.json(
        { error: 'Placa, marca y modelo son obligatorios.' },
        { status: 400 }
      );
    }

    const plateDisplay = formatPlateDisplay(plateNormalized);
    const assetType: AssetType =
      body.assetType && VALID_ASSET_TYPES.has(body.assetType)
        ? body.assetType
        : 'VEHICLE_LIGHT';
    const validYear =
      typeof body.year === 'number' &&
      Number.isFinite(body.year) &&
      body.year >= 1900 &&
      body.year <= 2100
        ? Math.round(body.year)
        : null;

    let [asset] = await db
      .select()
      .from(assets)
      .where(eq(assets.plateNormalized, plateNormalized))
      .limit(1);

    if (!asset) {
      [asset] = await db
        .insert(assets)
        .values({
          assetType,
          plateNormalized,
          plateDisplay,
          vin: body.vin?.trim().toUpperCase().slice(0, 32) || null,
          brand: body.brand.trim(),
          model: body.model.trim(),
          year: validYear,
          fuelType: body.fuelType?.trim() || 'Gasolina',
          color: body.color?.trim() || 'Sin definir',
        })
        .returning();
    }

    // Evita filas duplicadas en owner_vehicles para la misma cuenta + placa
    const [existingLink] = await db
      .select()
      .from(ownerVehicles)
      .where(
        and(eq(ownerVehicles.ownerAccountId, ownerId), eq(ownerVehicles.assetId, asset.id))
      )
      .limit(1);

    if (existingLink) {
      if (existingLink.isActive) {
        return NextResponse.json(
          { error: 'Este vehículo ya está registrado en tu Garage.' },
          { status: 409 }
        );
      }

      const [reactivated] = await db
        .update(ownerVehicles)
        .set({
          nickname: body.nickname?.trim() || existingLink.nickname || `${asset.brand} ${asset.model}`,
          isActive: true,
          unlinkedAt: null,
          allowWorkshopHistorySync: true,
        })
        .where(eq(ownerVehicles.id, existingLink.id))
        .returning();

      return NextResponse.json(
        {
          id: reactivated.id,
          assetId: asset.id,
          passportToken: asset.passportToken,
        },
        { status: 200 }
      );
    }

    const [link] = await db
      .insert(ownerVehicles)
      .values({
        ownerAccountId: ownerId,
        assetId: asset.id,
        nickname: body.nickname?.trim() || `${asset.brand} ${asset.model}`,
        rtvCalendarMonth: getRtvMonthFromPlate(plateNormalized),
        isActive: true,
        allowWorkshopHistorySync: true,
      })
      .returning();

    return NextResponse.json(
      {
        id: link.id,
        assetId: asset.id,
        passportToken: asset.passportToken,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[POST /api/garage/vehicles]', error);
    return NextResponse.json({ error: 'No se pudo agregar el vehículo.' }, { status: 500 });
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
      id: string;
      nickname?: string;
      isActive?: boolean;
      allowWorkshopHistorySync?: boolean;
    };

    if (!body.id || !UUID_REGEX.test(body.id)) {
      return NextResponse.json({ error: 'ID de vehículo inválido.' }, { status: 400 });
    }

    const updates: {
      nickname?: string;
      isActive?: boolean;
      unlinkedAt?: Date | null;
      allowWorkshopHistorySync?: boolean;
    } = {};

    if (typeof body.nickname === 'string' && body.nickname.trim()) {
      updates.nickname = body.nickname.trim();
    }
    if (typeof body.isActive === 'boolean') {
      updates.isActive = body.isActive;
      updates.unlinkedAt = body.isActive ? null : new Date();
    }
    if (typeof body.allowWorkshopHistorySync === 'boolean') {
      updates.allowWorkshopHistorySync = body.allowWorkshopHistorySync;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No hay cambios válidos para aplicar.' }, { status: 400 });
    }

    const [updated] = await db
      .update(ownerVehicles)
      .set(updates)
      .where(and(eq(ownerVehicles.id, body.id), eq(ownerVehicles.ownerAccountId, ownerId)))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: 'Vehículo no encontrado.' }, { status: 404 });
    }

    return NextResponse.json({ vehicle: updated });
  } catch (error) {
    console.error('[PATCH /api/garage/vehicles]', error);
    return NextResponse.json({ error: 'No se pudo actualizar el vehículo.' }, { status: 500 });
  }
}