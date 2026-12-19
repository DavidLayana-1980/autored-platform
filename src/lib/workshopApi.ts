import type { FiscalProfileSettings } from '@/components/OnboardingModal';
import { InventoryItemWithWarehouse } from '@/data/seedExtended';
import {
  ApprovalState,
  BillingDocType,
  PrivateLibraryDoc,
  SubWorkOrder,
  WorkOrder,
  WorkshopProfile,
} from '@/types/autored';
import {
  BillingDocumentRecord,
  FleetAccount,
  InsuranceClaim,
  InventoryMovement,
  PartsQuoteOffer,
  PartsQuoteRequest,
  TaxRegime,
  VerifiedWorkshopListing,
} from '@/types/autored-extended';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: string | null): value is string {
  return Boolean(value && UUID_REGEX.test(value));
}

export class ApiRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
  }
}

export function isUnauthorizedError(err: unknown): boolean {
  return err instanceof ApiRequestError && err.status === 401;
}

export function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiRequestError && err.message.trim()) {
    return err.message;
  }
  if (err instanceof Error && err.message.trim() && !err.message.startsWith('{')) {
    return err.message;
  }
  return fallback;
}

export interface OrganizationProfileApiResponse {
  organization: {
    id: string;
    tradeName: string;
    legalName: string | null;
    ruc: string | null;
    taxRegime: TaxRegime;
    city: string;
    whatsappPhone: string;
    isPublicListed: boolean;
    isVerified: boolean;
  };
  profile: WorkshopProfile;
  fiscalSettings: FiscalProfileSettings;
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

export interface RfqApiResponse {
  organizationId: string;
  requests: PartsQuoteRequest[];
}

export interface BillingApiResponse {
  organizationId: string;
  documents: BillingDocumentRecord[];
}

export interface FleetsApiResponse {
  organizationId: string;
  fleets: FleetAccount[];
}

export interface InsuranceApiResponse {
  organizationId: string;
  claims: InsuranceClaim[];
}

export interface LibraryApiResponse {
  organizationId: string;
  docs: PrivateLibraryDoc[];
}

export interface SyncOrderDiffOptions {
  inventoryItemIdByLineId?: Record<string, string>;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = '';
    try {
      const data = (await res.json()) as { error?: string };
      if (typeof data?.error === 'string' && data.error.trim()) {
        message = data.error.trim();
      }
    } catch {
      const text = await res.text().catch(() => '');
      message = text.trim();
    }

    if (!message) {
      message =
        res.status === 401
          ? 'Tu sesión expiró. Vuelve a iniciar sesión.'
          : res.status === 403
            ? 'No tienes permisos para realizar esta acción.'
            : `No se pudo completar la operación (HTTP ${res.status}).`;
    }

    throw new ApiRequestError(message, res.status);
  }

  return (await res.json()) as T;
}

export async function fetchOrganizationProfileFromDb(): Promise<OrganizationProfileApiResponse> {
  const res = await fetch('/api/organization', { cache: 'no-store' });
  return parseJsonOrThrow<OrganizationProfileApiResponse>(res);
}

export async function updateOrganizationProfileInDb(
  profile: WorkshopProfile,
  fiscal: FiscalProfileSettings
): Promise<OrganizationProfileApiResponse> {
  const res = await fetch('/api/organization', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tradeName: profile.tradeName,
      legalName: fiscal.legalName,
      ruc: profile.ruc,
      taxRegime: fiscal.taxRegime,
      city: profile.city,
      whatsappPhone: profile.whatsappPhone,
      defaultWorkflow: profile.workflowMode,
      defaultUsageUnit: profile.usageUnit,
      specialties: profile.specialties,
      sriEnabled: fiscal.sriEnabled,
      isPublicListed: fiscal.isPublicListed,
      capabilities: profile.capabilities,
    }),
  });
  return parseJsonOrThrow<OrganizationProfileApiResponse>(res);
}

export async function fetchDirectoryWorkshopsFromDb(): Promise<VerifiedWorkshopListing[]> {
  const res = await fetch('/api/directory', { cache: 'no-store' });
  const data = await parseJsonOrThrow<{ workshops: VerifiedWorkshopListing[] }>(res);
  return Array.isArray(data.workshops) ? data.workshops : [];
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
      workflowMode: order.workflowMode,
      stageName: order.stageName,
      assignedTechnician: order.assignedTechnician,
      usageReading: order.usageReading,
      usageUnit: order.usageUnit,
      fuelLevelPct: order.fuelLevelPct,
      customer: {
        fullName: order.customer.fullName,
        whatsappPhone: order.customer.whatsappPhone,
        idNumber: order.customer.idNumber,
      },
      asset: {
        assetType: order.asset.assetType,
        plate: order.asset.plateDisplay ?? order.asset.plateNormalized,
        vin: order.asset.vin,
        brand: order.asset.brand,
        model: order.asset.model,
        year: order.asset.year,
        fuelType: order.asset.fuelType,
        color: order.asset.color,
        componentCategory: order.asset.componentCategory,
        componentSerial: order.asset.componentSerial,
      },
      customerComplaint: order.technical.customerComplaint,
      photos: order.technical.photos,
      inspectionItems: order.technical.inspectionItems.map((item) => ({
        code: item.code,
        label: item.label,
        systemGroup: item.systemGroup,
        condition: item.condition,
        note: item.note,
      })),
      initialLines: order.commercialLines.map((line) => ({
        catalogCode: line.catalogCode,
        lineType: line.lineType,
        description: line.description,
        partOrigin: line.partOrigin,
        warrantyMonths: line.warrantyMonths,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      })),
    }),
  });

  const created = await parseJsonOrThrow<{
    id: string;
    orderNumber: string;
    clientShareToken: string;
    passportToken: string;
  }>(res);

  try {
    const fresh = await fetchOrdersFromDb(organizationId ?? order.organizationId);
    const hydrated = fresh.orders.find((o) => o.id === created.id);
    if (hydrated) return hydrated;
  } catch {
    // Fallback al objeto actualizado localmente con el UUID real creado
  }

  return {
    ...order,
    id: created.id,
    orderNumber: created.orderNumber,
    clientShareToken: created.clientShareToken,
    asset: {
      ...order.asset,
      passportToken: created.passportToken,
    },
    synced: true,
  };
}

export async function patchOrderInDb(
  orderId: string,
  payload: Record<string, unknown>
): Promise<{
  ok?: boolean;
  createdLine?: { id: string } | null;
  removedLineId?: string | null;
  createdPayment?: { id: string } | null;
  createdSubOrder?: { id: string; guestToken?: string } | null;
} | null> {
  if (!isValidUuid(orderId)) return null;
  const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

/**
 * Envía a PostgreSQL los cambios entre prevOrder y nextOrder usando el contrato
 * exacto de PATCH /api/orders/[id] (cabecera, técnica + semáforo, ledger y altas/bajas de líneas, pagos y subórdenes).
 */
export async function syncOrderDiffToDb(
  prevOrder: WorkOrder,
  nextOrder: WorkOrder,
  options?: SyncOrderDiffOptions
): Promise<WorkOrder | null> {
  if (!isValidUuid(nextOrder.id)) return null;

  const basePayload: Record<string, unknown> = {};

  if (prevOrder.status !== nextOrder.status) {
    basePayload.status = nextOrder.status;
  }
  if ((prevOrder.stageName ?? null) !== (nextOrder.stageName ?? null)) {
    basePayload.stageName = nextOrder.stageName ?? null;
  }
  if (prevOrder.assignedTechnician !== nextOrder.assignedTechnician) {
    basePayload.assignedTechnician = nextOrder.assignedTechnician;
  }
  if ((prevOrder.nextServiceDate ?? null) !== (nextOrder.nextServiceDate ?? null)) {
    basePayload.nextServiceDate = nextOrder.nextServiceDate ?? null;
  }
  if ((prevOrder.nextServiceKm ?? null) !== (nextOrder.nextServiceKm ?? null)) {
    basePayload.nextServiceKm = nextOrder.nextServiceKm ?? null;
  }

  const prevInspectionMap = new Map(
    prevOrder.technical.inspectionItems.map((it) => [it.id, it])
  );
  const changedInspectionItems = nextOrder.technical.inspectionItems
    .filter((it) => {
      if (!isValidUuid(it.id)) return false;
      const prev = prevInspectionMap.get(it.id);
      return !prev || prev.condition !== it.condition || (prev.note ?? '') !== (it.note ?? '');
    })
    .map((it) => ({
      id: it.id,
      condition: it.condition,
      note: it.note ?? '',
    }));

  const technicalChanged =
    prevOrder.technical.customerComplaint !== nextOrder.technical.customerComplaint ||
    prevOrder.technical.technicalDiagnosis !== nextOrder.technical.technicalDiagnosis ||
    prevOrder.technical.shareInPassport !== nextOrder.technical.shareInPassport ||
    JSON.stringify(prevOrder.technical.dtcCodes) !== JSON.stringify(nextOrder.technical.dtcCodes) ||
    JSON.stringify(prevOrder.technical.photos) !== JSON.stringify(nextOrder.technical.photos) ||
    changedInspectionItems.length > 0;

  if (technicalChanged) {
    basePayload.technical = {
      customerComplaint: nextOrder.technical.customerComplaint,
      technicalDiagnosis: nextOrder.technical.technicalDiagnosis,
      dtcCodes: nextOrder.technical.dtcCodes,
      photos: nextOrder.technical.photos,
      shareInPassport: nextOrder.technical.shareInPassport,
      ...(changedInspectionItems.length > 0 ? { inspectionItems: changedInspectionItems } : {}),
    };
  }

  const ledgerChanged =
    prevOrder.internalLedger.partsActualCost !== nextOrder.internalLedger.partsActualCost ||
    prevOrder.internalLedger.privateNotes !== nextOrder.internalLedger.privateNotes ||
    prevOrder.internalLedger.supplierNotes !== nextOrder.internalLedger.supplierNotes;

  if (ledgerChanged) {
    basePayload.internalLedger = {
      partsActualCost: nextOrder.internalLedger.partsActualCost,
      privateNotes: nextOrder.internalLedger.privateNotes,
      supplierNotes: nextOrder.internalLedger.supplierNotes,
    };
  }

  if (Object.keys(basePayload).length > 0) {
    await patchOrderInDb(nextOrder.id, basePayload);
  }

  const prevLineMap = new Map(prevOrder.commercialLines.map((l) => [l.id, l]));
  const nextLineIds = new Set(nextOrder.commercialLines.map((l) => l.id));

  const addedLines = nextOrder.commercialLines.filter((l) => !prevLineMap.has(l.id));
  for (const line of addedLines) {
    await patchOrderInDb(nextOrder.id, {
      addLine: {
        catalogCode: line.catalogCode,
        lineType: line.lineType,
        description: line.description,
        partOrigin: line.partOrigin,
        inventoryItemId: options?.inventoryItemIdByLineId?.[line.id],
        warrantyMonths: line.warrantyMonths,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
      },
    });
  }

  const removedLines = prevOrder.commercialLines.filter(
    (l) => !nextLineIds.has(l.id) && isValidUuid(l.id)
  );
  for (const line of removedLines) {
    await patchOrderInDb(nextOrder.id, {
      removeLineId: line.id,
    });
  }

  for (const line of nextOrder.commercialLines) {
    const prevLine = prevLineMap.get(line.id);
    if (prevLine && prevLine.approvalState !== line.approvalState && isValidUuid(line.id)) {
      await patchOrderInDb(nextOrder.id, {
        updateLineApproval: {
          lineId: line.id,
          approvalState: line.approvalState,
        },
      });
    }
  }

  const prevPaymentIds = new Set(prevOrder.payments.map((p) => p.id));
  const addedPayments = nextOrder.payments.filter((p) => !prevPaymentIds.has(p.id));
  for (const payment of addedPayments) {
    await patchOrderInDb(nextOrder.id, {
      addPayment: {
        method: payment.method,
        amount: payment.amount,
        referenceCode: payment.referenceCode,
      },
    });
  }

  const prevSubIds = new Set(prevOrder.subOrders.map((s) => s.id));
  const addedSubOrders = nextOrder.subOrders.filter((s) => !prevSubIds.has(s.id));
  for (const sub of addedSubOrders) {
    await patchOrderInDb(nextOrder.id, {
      addSubOrder: {
        partnerName: sub.partnerName,
        partnerWhatsapp: sub.partnerWhatsapp,
        hideCustomerIdentity: sub.hideCustomerIdentity,
        componentDescription: sub.componentDescription,
        technicalBrief: sub.technicalBrief,
        partnerCost: sub.partnerCost,
      },
    });
  }

  if (
    addedLines.length > 0 ||
    removedLines.length > 0 ||
    addedPayments.length > 0 ||
    addedSubOrders.length > 0
  ) {
    const fresh = await fetchOrdersFromDb(nextOrder.organizationId);
    return fresh.orders.find((o) => o.id === nextOrder.id) ?? null;
  }

  return null;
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
      sku: item.sku,
      name: item.name,
      category: item.category,
      brand: item.brand,
      compatibleModels: item.compatibleModels,
      unit: item.unit,
      stockOnHand: item.stockOnHand,
      minStockAlert: item.minStockAlert,
      averageCost: item.averageCost,
      salePrice: item.salePrice,
      defaultWarrantyMonths: item.defaultWarrantyMonths,
    }),
  });
  const data = await parseJsonOrThrow<{
    item: {
      id: string;
      sku: string;
      name: string;
      category: string;
      brand?: string | null;
      compatibleModels?: string | null;
      unit: string;
      stockOnHand: string | number;
      minStockAlert: string | number;
      averageCost: string | number;
      salePrice: string | number;
      defaultWarrantyMonths: number;
    };
  }>(res);

  return {
    id: data.item.id,
    sku: data.item.sku,
    name: data.item.name,
    category: data.item.category,
    brand: data.item.brand ?? item.brand,
    compatibleModels: data.item.compatibleModels ?? item.compatibleModels,
    unit: data.item.unit,
    stockOnHand: Number(data.item.stockOnHand),
    minStockAlert: Number(data.item.minStockAlert),
    averageCost: Number(data.item.averageCost),
    salePrice: Number(data.item.salePrice),
    defaultWarrantyMonths: data.item.defaultWarrantyMonths,
    warehouse: item.warehouse || 'Bodega Principal',
  };
}

export async function registerInventoryPurchaseInDb(params: {
  organizationId?: string;
  itemId: string;
  quantity: number;
  unitCost: number;
  notes: string;
}): Promise<{ nextStock?: number; nextAvg?: number } | null> {
  if (!isValidUuid(params.itemId)) return null;
  const res = await fetch('/api/inventory', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'PURCHASE_IN',
      organizationId: params.organizationId,
      inventoryItemId: params.itemId,
      quantity: params.quantity,
      unitCost: params.unitCost,
      notes: params.notes,
    }),
  });
  return parseJsonOrThrow<{ nextStock?: number; nextAvg?: number }>(res);
}

export async function fetchRfqsFromDb(organizationId?: string): Promise<RfqApiResponse> {
  const qs = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : '';
  const res = await fetch(`/api/rfq${qs}`, { cache: 'no-store' });
  const raw = await parseJsonOrThrow<{
    organizationId: string;
    requests: Array<
      Omit<PartsQuoteRequest, 'status' | 'suggestedMarkupPct'> & {
        status: 'OPEN' | 'COMPARING' | 'AWARDED' | 'CANCELLED';
      }
    >;
  }>(res);

  return {
    organizationId: raw.organizationId,
    requests: raw.requests.map((r) => ({
      ...r,
      status: r.status === 'CANCELLED' ? 'OPEN' : r.status,
      suggestedMarkupPct: 35,
    })),
  };
}

export async function createRfqInDb(
  rfq: PartsQuoteRequest,
  organizationId?: string
): Promise<PartsQuoteRequest | null> {
  if (!isValidUuid(rfq.workOrderId)) return null;
  const res = await fetch('/api/rfq', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      organizationId,
      workOrderId: rfq.workOrderId,
      partDescription: rfq.partDescription,
      oemCode: rfq.oemCode,
      quantity: rfq.quantity,
      vehicleReference: rfq.vehicleReference,
    }),
  });
  const data = await parseJsonOrThrow<{
    request: { id: string; createdAt?: string };
  }>(res);
  return {
    ...rfq,
    id: data.request.id,
    createdAt: data.request.createdAt ?? rfq.createdAt,
  };
}

export async function submitRfqOfferInDb(
  requestId: string,
  offer: PartsQuoteOffer
): Promise<PartsQuoteOffer | null> {
  if (!isValidUuid(requestId)) return null;
  const res = await fetch(`/api/public/rfq/${encodeURIComponent(requestId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      supplierName: offer.supplierName,
      supplierCity: offer.supplierCity,
      supplierWhatsapp: offer.supplierWhatsapp || '0990000000',
      brandOffered: offer.brandOffered,
      quality: offer.quality,
      unitCost: offer.unitCost,
      deliveryHours: offer.deliveryHours,
      warrantyMonths: offer.warrantyMonths,
      inStock: offer.inStock,
      notes: offer.notes,
    }),
  });
  const data = await parseJsonOrThrow<{
    offer: PartsQuoteOffer;
  }>(res);
  return data.offer;
}

export async function awardRfqOfferInDb(
  requestId: string,
  awardedOfferId: string,
  organizationId?: string
): Promise<void> {
  if (!isValidUuid(requestId) || !isValidUuid(awardedOfferId)) return;
  const res = await fetch('/api/rfq', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      organizationId,
      requestId,
      awardedOfferId,
    }),
  });
  await parseJsonOrThrow<unknown>(res);
}

export async function fetchBillingDocsFromDb(): Promise<BillingApiResponse> {
  const res = await fetch('/api/billing', { cache: 'no-store' });
  return parseJsonOrThrow<BillingApiResponse>(res);
}

export async function createBillingDocInDb(params: {
  workOrderId: string;
  docType: BillingDocType;
  taxRegime: TaxRegime;
  buyerName: string;
  buyerIdNumber: string;
}): Promise<BillingDocumentRecord | null> {
  if (!isValidUuid(params.workOrderId)) return null;
  const res = await fetch('/api/billing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ document: BillingDocumentRecord }>(res);
  return data.document;
}

export async function fetchFleetsFromDb(): Promise<FleetsApiResponse> {
  const res = await fetch('/api/fleets', { cache: 'no-store' });
  return parseJsonOrThrow<FleetsApiResponse>(res);
}

export async function createFleetInDb(fleet: FleetAccount): Promise<FleetAccount> {
  const res = await fetch('/api/fleets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'CREATE_FLEET',
      companyName: fleet.companyName,
      ruc: fleet.ruc,
      managerName: fleet.managerName,
      managerWhatsapp: fleet.managerWhatsapp,
      creditDays: fleet.creditDays,
    }),
  });
  const data = await parseJsonOrThrow<{ fleet: FleetAccount }>(res);
  return data.fleet;
}

export async function addVehicleToFleetInDb(
  fleetId: string,
  vehicle: FleetAccount['vehicles'][number]
): Promise<FleetAccount['vehicles'][number] | null> {
  if (!isValidUuid(fleetId)) return null;
  const res = await fetch('/api/fleets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'ADD_VEHICLE',
      fleetId,
      plate: vehicle.plateDisplay || vehicle.plateNormalized,
      brand: vehicle.brand,
      model: vehicle.model,
      year: vehicle.year,
      lastUsageReading: vehicle.lastUsageReading,
      usageUnit: vehicle.usageUnit,
    }),
  });
  const data = await parseJsonOrThrow<{ vehicle: FleetAccount['vehicles'][number] }>(res);
  return data.vehicle;
}

export async function fetchInsuranceClaimsFromDb(): Promise<InsuranceApiResponse> {
  const res = await fetch('/api/insurance', { cache: 'no-store' });
  return parseJsonOrThrow<InsuranceApiResponse>(res);
}

export async function saveInsuranceClaimInDb(
  claim: InsuranceClaim
): Promise<InsuranceClaim | null> {
  if (!isValidUuid(claim.workOrderId)) return null;
  const res = await fetch('/api/insurance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      workOrderId: claim.workOrderId,
      claimMode: claim.claimMode,
      insurerName: claim.insurerName,
      policyNumber: claim.policyNumber,
      claimNumber: claim.claimNumber,
      adjusterName: claim.adjusterName,
      adjusterPhone: claim.adjusterPhone,
      status: claim.status,
      approvedBudget: claim.approvedBudget,
      deductibleAmount: claim.deductibleAmount,
      insurerPaysAmount: claim.insurerPaysAmount,
      affectedPanels: claim.affectedPanels,
      notes: claim.notes,
    }),
  });
  const data = await parseJsonOrThrow<{ claim: InsuranceClaim }>(res);
  return data.claim;
}

export async function fetchLibraryDocsFromDb(): Promise<LibraryApiResponse> {
  const res = await fetch('/api/library', { cache: 'no-store' });
  return parseJsonOrThrow<LibraryApiResponse>(res);
}

export async function createLibraryDocInDb(
  doc: PrivateLibraryDoc
): Promise<PrivateLibraryDoc> {
  const res = await fetch('/api/library', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: doc.title,
      vehicleTag: doc.vehicleTag,
      category: doc.category,
      notes: doc.notes,
    }),
  });
  const data = await parseJsonOrThrow<{ doc: PrivateLibraryDoc }>(res);
  return data.doc;
}

export async function deleteLibraryDocInDb(docId: string): Promise<void> {
  if (!isValidUuid(docId)) return;
  const res = await fetch(`/api/library?id=${encodeURIComponent(docId)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow<unknown>(res);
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