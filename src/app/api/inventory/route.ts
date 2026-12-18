import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { inventoryItems, inventoryMovements } from '@/db/schema';
import { requireWorkshopSession, verifySameOrigin } from '@/lib/auth';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; cause?: { code?: string } };
  return err.code === '23505' || err.cause?.code === '23505';
}

export async function GET() {
  const { session, errorResponse } = await requireWorkshopSession();
  if (errorResponse) return errorResponse;

  try {
    const organizationId = session.organizationId;
    const hideCosts = session.role === 'WORKSHOP_TECHNICIAN';

    const [items, movements] = await Promise.all([
      db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.organizationId, organizationId))
        .orderBy(desc(inventoryItems.updatedAt)),
      db
        .select({
          id: inventoryMovements.id,
          inventoryItemId: inventoryMovements.inventoryItemId,
          movementType: inventoryMovements.movementType,
          quantityDelta: inventoryMovements.quantityDelta,
          balanceAfter: inventoryMovements.balanceAfter,
          unitCost: inventoryMovements.unitCost,
          notes: inventoryMovements.notes,
          createdAt: inventoryMovements.createdAt,
          itemName: inventoryItems.name,
          sku: inventoryItems.sku,
        })
        .from(inventoryMovements)
        .innerJoin(inventoryItems, eq(inventoryMovements.inventoryItemId, inventoryItems.id))
        .where(eq(inventoryMovements.organizationId, organizationId))
        .orderBy(desc(inventoryMovements.createdAt))
        .limit(100),
    ]);

    return NextResponse.json({
      organizationId,
      items: items.map((i) => ({
        id: i.id,
        sku: i.sku,
        name: i.name,
        category: i.category,
        brand: i.brand ?? 'Genérico',
        compatibleModels: i.compatibleModels ?? 'Multimarca',
        unit: i.unit,
        stockOnHand: Number(i.stockOnHand),
        minStockAlert: Number(i.minStockAlert),
        averageCost: hideCosts ? 0 : Number(i.averageCost),
        salePrice: Number(i.salePrice),
        defaultWarrantyMonths: i.defaultWarrantyMonths,
        warehouse: 'Bodega Principal',
      })),
      movements: movements.map((m) => ({
        id: m.id,
        inventoryItemId: m.inventoryItemId,
        itemName: m.itemName,
        sku: m.sku,
        movementType: m.movementType,
        quantityDelta: Number(m.quantityDelta),
        balanceAfter: Number(m.balanceAfter),
        unitCost: hideCosts ? 0 : Number(m.unitCost),
        notes: m.notes ?? '',
        createdAt: m.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('[GET /api/inventory]', error);
    return NextResponse.json({ error: 'Error al consultar inventario.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Origen no permitido.' }, { status: 403 });
  }

  const { session, errorResponse } = await requireWorkshopSession([
    'WORKSHOP_OWNER',
    'WORKSHOP_ADVISOR',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const organizationId = session.organizationId;
    const body = (await request.json()) as
      | {
          action: 'CREATE_ITEM';
          sku: string;
          name: string;
          category: string;
          brand?: string;
          compatibleModels?: string;
          unit?: string;
          stockOnHand: number;
          minStockAlert: number;
          averageCost: number;
          salePrice: number;
          defaultWarrantyMonths?: number;
        }
      | {
          action: 'PURCHASE_IN';
          inventoryItemId: string;
          quantity: number;
          unitCost: number;
          notes?: string;
        };

    if (body.action === 'CREATE_ITEM') {
      const normalizedSku = body.sku?.trim().toUpperCase() ?? '';
      const cleanName = body.name?.trim() ?? '';
      if (!normalizedSku || !cleanName) {
        return NextResponse.json({ error: 'SKU y nombre son obligatorios.' }, { status: 400 });
      }

      const stockOnHand =
        typeof body.stockOnHand === 'number' && Number.isFinite(body.stockOnHand)
          ? Math.max(0, body.stockOnHand)
          : 0;
      const minStockAlert =
        typeof body.minStockAlert === 'number' && Number.isFinite(body.minStockAlert)
          ? Math.max(0, body.minStockAlert)
          : 2;
      const averageCost =
        typeof body.averageCost === 'number' && Number.isFinite(body.averageCost)
          ? Math.max(0, body.averageCost)
          : 0;
      const salePrice =
        typeof body.salePrice === 'number' && Number.isFinite(body.salePrice)
          ? Math.max(0, body.salePrice)
          : 0;
      const defaultWarrantyMonths =
        typeof body.defaultWarrantyMonths === 'number' &&
        Number.isFinite(body.defaultWarrantyMonths)
          ? Math.max(0, Math.round(body.defaultWarrantyMonths))
          : 6;

      const created = await db.transaction(async (tx) => {
        const [item] = await tx
          .insert(inventoryItems)
          .values({
            organizationId,
            sku: normalizedSku,
            name: cleanName,
            category: body.category?.trim() || 'General',
            brand: body.brand?.trim() || 'Genérico',
            compatibleModels: body.compatibleModels?.trim() || 'Multimarca',
            unit: body.unit?.trim() || 'UND',
            stockOnHand: stockOnHand.toFixed(2),
            minStockAlert: minStockAlert.toFixed(2),
            averageCost: averageCost.toFixed(2),
            salePrice: salePrice.toFixed(2),
            defaultWarrantyMonths,
          })
          .returning();

        if (stockOnHand > 0) {
          await tx.insert(inventoryMovements).values({
            organizationId,
            inventoryItemId: item.id,
            movementType: 'PURCHASE_IN',
            quantityDelta: stockOnHand.toFixed(2),
            balanceAfter: stockOnHand.toFixed(2),
            unitCost: averageCost.toFixed(2),
            notes: 'Carga inicial de inventario',
          });
        }

        return item;
      });

      return NextResponse.json({ item: created }, { status: 201 });
    }

    if (body.action === 'PURCHASE_IN') {
      if (
        !UUID_REGEX.test(body.inventoryItemId) ||
        typeof body.quantity !== 'number' ||
        !Number.isFinite(body.quantity) ||
        body.quantity <= 0 ||
        typeof body.unitCost !== 'number' ||
        !Number.isFinite(body.unitCost) ||
        body.unitCost < 0
      ) {
        return NextResponse.json(
          { error: 'Datos de ingreso inválidos (cantidad > 0 y costo >= 0).' },
          { status: 400 }
        );
      }

      const updated = await db.transaction(async (tx) => {
        const [item] = await tx
          .select()
          .from(inventoryItems)
          .where(
            and(
              eq(inventoryItems.id, body.inventoryItemId),
              eq(inventoryItems.organizationId, organizationId)
            )
          )
          .limit(1);

        if (!item) return null;

        const currentStock = Number(item.stockOnHand);
        const currentAvg = Number(item.averageCost);
        const nextStock = Number((currentStock + body.quantity).toFixed(2));
        const nextAvg =
          nextStock > 0
            ? Number(
                ((currentStock * currentAvg + body.quantity * body.unitCost) / nextStock).toFixed(2)
              )
            : body.unitCost;

        await tx
          .update(inventoryItems)
          .set({
            stockOnHand: nextStock.toFixed(2),
            averageCost: nextAvg.toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(inventoryItems.id, item.id));

        const [movement] = await tx
          .insert(inventoryMovements)
          .values({
            organizationId,
            inventoryItemId: item.id,
            movementType: 'PURCHASE_IN',
            quantityDelta: body.quantity.toFixed(2),
            balanceAfter: nextStock.toFixed(2),
            unitCost: body.unitCost.toFixed(2),
            notes: body.notes?.trim() || 'Ingreso de compra a bodega',
          })
          .returning();

        return { nextStock, nextAvg, movement };
      });

      if (!updated) {
        return NextResponse.json({ error: 'Repuesto no encontrado.' }, { status: 404 });
      }

      return NextResponse.json(updated, { status: 201 });
    }

    return NextResponse.json({ error: 'Acción no soportada.' }, { status: 400 });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return NextResponse.json(
        { error: 'Ya existe un repuesto con ese SKU en tu bodega.' },
        { status: 409 }
      );
    }
    console.error('[POST /api/inventory]', error);
    return NextResponse.json({ error: 'Error al actualizar inventario.' }, { status: 500 });
  }
}