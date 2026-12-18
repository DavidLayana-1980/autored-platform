import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { ownerVehicles } from '@/db/garage-schema';
import { assets } from '@/db/schema';
import { ensurePilotSeedData } from '@/lib/bootstrapDb';
import type { AssetType } from '@/types/autored';
import { getRtvMonthFromPlate } from '@/utils/ecuadorRtv';
import { formatPlateDisplay, normalizePlate } from '@/utils/whatsapp';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  try {
    const pilot = await ensurePilotSeedData();
    const body = (await request.json()) as {
      ownerId?: string;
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

    const ownerId =
      body.ownerId && UUID_REGEX.test(body.ownerId) ? body.ownerId : pilot.ownerId;
    const plateNormalized = normalizePlate(body.plate || '');

    if (!plateNormalized || !body.brand?.trim() || !body.model?.trim()) {
      return NextResponse.json(
        { error: 'Placa, marca y modelo son obligatorios.' },
        { status: 400 }
      );
    }

    const plateDisplay = formatPlateDisplay(plateNormalized);

    let [asset] = await db
      .select()
      .from(assets)
      .where(eq(assets.plateNormalized, plateNormalized))
      .limit(1);

    if (!asset) {
      [asset] = await db
        .insert(assets)
        .values({
          assetType: body.assetType ?? 'VEHICLE_LIGHT',
          plateNormalized,
          plateDisplay,
          vin: body.vin?.trim().toUpperCase() || null,
          brand: body.brand.trim(),
          model: body.model.trim(),
          year: body.year ?? null,
          fuelType: body.fuelType?.trim() || 'Gasolina',
          color: body.color?.trim() || 'Sin definir',
        })
        .returning();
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
  try {
    const pilot = await ensurePilotSeedData();
    const body = (await request.json()) as {
      ownerId?: string;
      id: string;
      nickname?: string;
      isActive?: boolean;
      allowWorkshopHistorySync?: boolean;
    };

    const ownerId =
      body.ownerId && UUID_REGEX.test(body.ownerId) ? body.ownerId : pilot.ownerId;

    if (!body.id || !UUID_REGEX.test(body.id)) {
      return NextResponse.json({ error: 'ID de vehículo inválido.' }, { status: 400 });
    }

    const [updated] = await db
      .update(ownerVehicles)
      .set({
        ...(body.nickname !== undefined ? { nickname: body.nickname } : {}),
        ...(body.isActive !== undefined
          ? { isActive: body.isActive, unlinkedAt: body.isActive ? null : new Date() }
          : {}),
        ...(body.allowWorkshopHistorySync !== undefined
          ? { allowWorkshopHistorySync: body.allowWorkshopHistorySync }
          : {}),
      })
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