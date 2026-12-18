import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { ownerPrivateExpenses, ownerVehicles } from '@/db/garage-schema';
import { requireGarageSession, verifySameOrigin } from '@/lib/auth';
import type { GarageExpenseCategory } from '@/types/garage';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_CATEGORIES = new Set<GarageExpenseCategory>([
  'FUEL',
  'TOLL_PARKING',
  'INSURANCE_PREMIUM',
  'MATRICULACION_RTV',
  'MAINTENANCE_EXTERNAL',
  'ACCESSORIES',
  'OTHER',
]);

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await requireGarageSession();
  if (errorResponse) return errorResponse;

  try {
    const ownerId = session.ownerAccountId;
    const assetId = request.nextUrl.searchParams.get('assetId');

    const conditions = [eq(ownerPrivateExpenses.ownerAccountId, ownerId)];
    if (assetId && UUID_REGEX.test(assetId)) {
      conditions.push(eq(ownerPrivateExpenses.assetId, assetId));
    }

    const rows = await db
      .select()
      .from(ownerPrivateExpenses)
      .where(and(...conditions))
      .orderBy(desc(ownerPrivateExpenses.expenseDate));

    return NextResponse.json({
      expenses: rows.map((row) => ({
        ...row,
        amount: Number(row.amount),
      })),
    });
  } catch (error) {
    console.error('[GET /api/garage/expenses]', error);
    return NextResponse.json({ error: 'Error al listar gastos privados.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireGarageSession();
  if (errorResponse) return errorResponse;

  try {
    const ownerId = session.ownerAccountId;
    const body = (await request.json()) as {
      assetId?: string;
      category?: GarageExpenseCategory;
      amount?: number;
      odometerReading?: number;
      expenseDate?: string;
      notes?: string;
      receiptUrl?: string;
    };

    if (
      !body.assetId ||
      !UUID_REGEX.test(body.assetId) ||
      !body.category ||
      !VALID_CATEGORIES.has(body.category) ||
      typeof body.amount !== 'number' ||
      !Number.isFinite(body.amount) ||
      body.amount <= 0
    ) {
      return NextResponse.json({ error: 'Datos del gasto inválidos.' }, { status: 400 });
    }

    const [owned] = await db
      .select({ id: ownerVehicles.id })
      .from(ownerVehicles)
      .where(
        and(
          eq(ownerVehicles.ownerAccountId, ownerId),
          eq(ownerVehicles.assetId, body.assetId),
          eq(ownerVehicles.isActive, true)
        )
      )
      .limit(1);

    if (!owned) {
      return NextResponse.json(
        { error: 'El vehículo no está vinculado a tu cuenta Garage.' },
        { status: 403 }
      );
    }

    const expenseDate =
      body.expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(body.expenseDate)
        ? body.expenseDate
        : new Date().toISOString().slice(0, 10);

    const [created] = await db
      .insert(ownerPrivateExpenses)
      .values({
        ownerAccountId: ownerId,
        assetId: body.assetId,
        category: body.category,
        amount: body.amount.toFixed(2),
        odometerReading:
          typeof body.odometerReading === 'number' && Number.isFinite(body.odometerReading)
            ? Math.round(body.odometerReading)
            : null,
        expenseDate,
        notes: body.notes?.trim() || null,
        receiptUrl: body.receiptUrl || null,
      })
      .returning();

    return NextResponse.json(
      {
        expense: {
          ...created,
          amount: Number(created.amount),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[POST /api/garage/expenses]', error);
    return NextResponse.json({ error: 'Error al registrar gasto privado.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireGarageSession();
  if (errorResponse) return errorResponse;

  try {
    const ownerId = session.ownerAccountId;
    const id = request.nextUrl.searchParams.get('id');

    if (!id || !UUID_REGEX.test(id)) {
      return NextResponse.json({ error: 'ID de gasto obligatorio.' }, { status: 400 });
    }

    const deleted = await db
      .delete(ownerPrivateExpenses)
      .where(
        and(
          eq(ownerPrivateExpenses.id, id),
          eq(ownerPrivateExpenses.ownerAccountId, ownerId)
        )
      )
      .returning({ id: ownerPrivateExpenses.id });

    if (deleted.length === 0) {
      return NextResponse.json({ error: 'Gasto no encontrado.' }, { status: 404 });
    }

    return NextResponse.json({ deletedId: deleted[0].id });
  } catch (error) {
    console.error('[DELETE /api/garage/expenses]', error);
    return NextResponse.json({ error: 'Error al eliminar gasto.' }, { status: 500 });
  }
}