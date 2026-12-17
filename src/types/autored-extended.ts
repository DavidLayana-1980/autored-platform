import { BillingDocType, PartOrigin, UsageUnit, WorkflowMode } from './autored';

// 1. Inventario con Kardex inteligente
export type InventoryMovementType =
  | 'PURCHASE_IN'
  | 'WORK_ORDER_OUT'
  | 'RETURN_IN'
  | 'MANUAL_ADJUSTMENT';

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  brand: string;
  compatibleModels: string;
  unit: string;
  stockOnHand: number;
  minStockAlert: number;
  averageCost: number;
  salePrice: number;
  defaultWarrantyMonths: number;
}

export interface InventoryMovement {
  id: string;
  inventoryItemId: string;
  itemName: string;
  sku: string;
  movementType: InventoryMovementType;
  quantityDelta: number;
  balanceAfter: number;
  unitCost: number;
  orderNumber?: string;
  partOrigin?: PartOrigin;
  notes: string;
  createdAt: string;
}

// 2. Facturación Electrónica SRI desacoplada
export type TaxRegime = 'GENERAL' | 'RIMPE_EMPRENDEDOR' | 'RIMPE_NEGOCIO_POPULAR';

export interface BillingDocumentRecord {
  id: string;
  workOrderId: string;
  orderNumber: string;
  docType: BillingDocType;
  taxRegime: TaxRegime;
  buyerName: string;
  buyerIdNumber: string;
  sequenceNumber: string;
  subtotalZeroTax: number;
  subtotalTaxed: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  sriAccessKey?: string;
  sriStatus: 'INTERNAL_ONLY' | 'READY_FOR_SRI' | 'AUTHORIZED_SANDBOX';
  sriLegend?: string;
  issuedAt: string;
}

// 3. Cuentas de Flotas y Propietarios Multi-Vehículo
export interface FleetAccount {
  id: string;
  companyName: string;
  ruc: string;
  managerName: string;
  managerWhatsapp: string;
  creditDays: number;
  portalToken: string;
  vehicles: Array<{
    plateDisplay: string;
    plateNormalized: string;
    brand: string;
    model: string;
    year: number;
    lastUsageReading: number;
    usageUnit: UsageUnit;
    nextServiceKm?: number;
    health: 'GREEN' | 'YELLOW' | 'RED';
    activeOrderId?: string;
  }>;
}

// 4. Cotizaciones con Almacenes de Repuestos (RFQ)
export type PartQuality = 'OEM_ORIGINAL' | 'AFTERMARKET_AAA' | 'USED_VERIFIED';

export interface PartsQuoteOffer {
  id: string;
  supplierName: string;
  supplierCity: string;
  supplierWhatsapp: string;
  brandOffered: string;
  quality: PartQuality;
  unitCost: number;
  deliveryHours: number;
  warrantyMonths: number;
  inStock: boolean;
  notes?: string;
}

export interface PartsQuoteRequest {
  id: string;
  workOrderId: string;
  orderNumber: string;
  vehicleReference: string;
  partDescription: string;
  oemCode?: string;
  quantity: number;
  status: 'OPEN' | 'COMPARING' | 'AWARDED';
  awardedOfferId?: string;
  suggestedMarkupPct: number;
  offers: PartsQuoteOffer[];
  createdAt: string;
}

// 5. Flujo de Aseguradoras y Siniestros
export type InsuranceClaimStatus =
  | 'REPORTED'
  | 'INSPECTION_PENDING'
  | 'APPROVED_BY_INSURER'
  | 'IN_REPAIR'
  | 'LIQUIDATED';


  export type InsuranceClaimMode =
  | 'INSURER_NETWORK'
  | 'TRUSTED_REIMBURSEMENT'
  | 'PRIVATE_BELOW_DEDUCTIBLE';

export interface InsuranceClaim {
  id: string;
  workOrderId: string;
  claimMode?: InsuranceClaimMode;
  insurerName: string;
  policyNumber: string;
  claimNumber: string;
  adjusterName: string;
  adjusterPhone: string;
  status: InsuranceClaimStatus;
  approvedBudget: number;
  deductibleAmount: number;
  insurerPaysAmount: number;
  affectedPanels: string[];
  notes: string;
  updatedAt: string;
}

// 6. Red Pública / Directorio de Talleres Verificados
export interface VerifiedWorkshopListing {
  id: string;
  tradeName: string;
  city: string;
  sector: string;
  whatsappPhone: string;
  workflowMode: WorkflowMode;
  specialties: string[];
  acceptsSubOrders: boolean;
  acceptsBenchParts: boolean;
  verifiedSince: string;
  completedSubOrders: number;
  avgResponseMinutes: number;
}