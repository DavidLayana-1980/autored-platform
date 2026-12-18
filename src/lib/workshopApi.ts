import { InventoryItemWithWarehouse } from '@/data/seedExtended';
import {
  ApprovalState,
  SubWorkOrder,
  WorkOrder,
} from '@/types/autored';
import { InventoryMovement } from '@/types/autored-extended';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: string | null): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

export interface OrdersApiResponse {
  organizationId: string;
  orders: WorkOrder[];
}

export interface InventoryApiResponse {
  organizationId: string;
  items: InventoryItemWithWarehouse[];
  movements: InventoryMovement[];
}

export interface SyncOrderDiffOptions {
  inventoryItemIdByLineId?: Record<string, string>;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function fetchOrdersFromDb(
  organizationId?: string
): Promise<OrdersApiResponse> {
  const qs = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : '';
  const res = await fetch(`/api/orders${qs}`, { cache: 'no-store' });
  return parseJsonOrThrow<OrdersApiResponse>(res);
}

export async function createOrderInDb(
  order: WorkOrder,
  organizationId?: string
): Promise<WorkOrder> {
  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      organizationId: organizationId ?? order.organizationId,
      order,
    }),
  });
  const data = await parseJsonOrThrow<{ order: WorkOrder }>(res);
  return data.order;
}

export async function patchOrderInDb(
  orderId: string,
  payload: Record<string, unknown>
): Promise<WorkOrder | null> {
  if (!isValidUuid(orderId)) return null;
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ order?: WorkOrder }>(res);
  return data.order ?? null;
}

/**
 * Envía a PostgreSQL únicamente los cambios reales entre la versión previa
 * y la nueva de la orden (campos base, líneas nuevas, pagos, subórdenes y capa 3).
 */
export async function syncOrderDiffToDb(
  prevOrder: WorkOrder,
  nextOrder: WorkOrder,
  options?: SyncOrderDiffOptions
): Promise<WorkOrder | null> {
  if (!isValidUuid(nextOrder.id)) return null;

  const prevLineIds = new Set(prevOrder.commercialLines.map((l) => l.id));
  const addedLines = nextOrder.commercialLines
    .filter((l) => !prevLineIds.has(l.id))
    .map((line) => ({
      ...line,
      inventoryItemId: options?.inventoryItemIdByLineId?.[line.id],
    }));

  const prevPaymentIds = new Set(prevOrder.payments.map((p) => p.id));
  const addedPayments = nextOrder.payments.filter((p) => !prevPaymentIds.has(p.id));

  const prevSubIds = new Set(prevOrder.subOrders.map((s) => s.id));
  const addedSubOrders = nextOrder.subOrders.filter((s) => !prevSubIds.has(s.id));

  return patchOrderInDb(nextOrder.id, {
    status: nextOrder.status,
    stageName: nextOrder.stageName ?? null,
    assignedTechnician: nextOrder.assignedTechnician,
    billingDocType: nextOrder.billingDocType,
    nextServiceDate: nextOrder.nextServiceDate ?? null,
    nextServiceKm: nextOrder.nextServiceKm ?? null,
    technical: nextOrder.technical,
    internalLedger: nextOrder.internalLedger,
    addedLines,
    addedPayments,
    addedSubOrders,
  });
}

export async function fetchInventoryFromDb(
  organizationId?: string
): Promise<InventoryApiResponse> {
  const qs = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : '';
  const res = await fetch(`/api/inventory${qs}`, { cache: 'no-store' });
  return parseJsonOrThrow<InventoryApiResponse>(res);
}

export async function createInventoryItemInDb(
  item: InventoryItemWithWarehouse,
  organizationId?: string
): Promise<InventoryItemWithWarehouse> {
  const res = await fetch('/api/inventory', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'CREATE_ITEM',
      organizationId,
      item,
    }),
  });
  const data = await parseJsonOrThrow<{ item: InventoryItemWithWarehouse }>(res);
  return data.item;
}

export async function registerInventoryPurchaseInDb(params: {
  organizationId?: string;
  itemId: string;
  quantity: number;
  unitCost: number;
  notes: string;
}): Promise<{ item?: InventoryItemWithWarehouse; movement?: InventoryMovement } | null> {
  if (!isValidUuid(params.itemId)) return null;
  const res = await fetch('/api/inventory', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'PURCHASE_IN',
      ...params,
    }),
  });
  return parseJsonOrThrow<{ item?: InventoryItemWithWarehouse; movement?: InventoryMovement }>(res);
}

export async function decideClientLineInDb(
  clientShareToken: string,
  lineId: string,
  approvalState: ApprovalState
): Promise<void> {
  if (!clientShareToken || !isValidUuid(lineId)) return;
  const res = await fetch(`/api/public/client/${encodeURIComponent(clientShareToken)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lineId, approvalState }),
  });
  await parseJsonOrThrow<unknown>(res);
}

export async function submitPartnerSubOrderInDb(
  guestToken: string,
  subOrder: SubWorkOrder
): Promise<void> {
  if (!guestToken) return;
  const res = await fetch(`/api/public/sub/${encodeURIComponent(guestToken)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: subOrder.status,
      partnerReport: subOrder.partnerReport ?? '',
      partnerCost: subOrder.partnerCost,
      partnerPhotos: subOrder.partnerPhotos,
    }),
  });
  await parseJsonOrThrow<unknown>(res);
}