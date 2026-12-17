import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { inventoryItems, inventoryMovements } from '@/db/schema';
import type { PartOrigin } from '@/types/autored';

export interface DeductWorkshopStockInput {
  organizationId: string;
  workOrderId: string;
  commercialLineId: string;
  inventoryItemId?: string | null;
  partOrigin?: PartOrigin | null;
  quantity: number;
  notes?: string;
}

/**
 * Regla crítica del Kardex de AutoRed:
 * SOLO descuenta stock físico si el repuesto proviene del inventario del taller (WORKSHOP_STOCK).
 * Nunca descuadra bodega con repuestos de terceros (THIRD_PARTY_BOUGHT) ni traídos por el cliente (CUSTOMER_SUPPLIED).
 */
export async function deductWorkshopStockForLine(input: DeductWorkshopStockInput) {
  if (input.partOrigin !== 'WORKSHOP_STOCK' || !input.inventoryItemId || input.quantity <= 0) {
    return { deducted: false, reason: 'NON_STOCK_ORIGIN' as const };
  }

  return db.transaction(async (tx) => {
    const [item] = await tx
      .select()
      .from(inventoryItems)
      .where(
        and(
          eq(inventoryItems.id, input.inventoryItemId!),
          eq(inventoryItems.organizationId, input.organizationId)
        )
      )
      .limit(1);

    if (!item) {
      return { deducted: false, reason: 'ITEM_NOT_FOUND' as const };
    }

    const currentStock = Number(item.stockOnHand);
    const nextStock = Math.max(0, Number((currentStock - input.quantity).toFixed(2)));

    await tx
      .update(inventoryItems)
      .set({
        stockOnHand: String(nextStock),
        updatedAt: new Date(),
      })
      .where(eq(inventoryItems.id, item.id));

    await tx.insert(inventoryMovements).values({
      organizationId: input.organizationId,
      inventoryItemId: item.id,
      workOrderId: input.workOrderId,
      commercialLineId: input.commercialLineId,
      movementType: 'WORK_ORDER_OUT',
      quantityDelta: String(-input.quantity),
      balanceAfter: String(nextStock),
      unitCost: item.averageCost,
      notes: input.notes ?? 'Salida automática por repuesto de bodega en orden de trabajo',
    });

    return {
      deducted: true,
      sku: item.sku,
      balanceAfter: nextStock,
      belowMinAlert: nextStock <= Number(item.minStockAlert),
    };
  });
}