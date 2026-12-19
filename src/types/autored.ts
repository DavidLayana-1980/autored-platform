export type WorkflowMode = 'EXPRESS' | 'DIAGNOSTIC' | 'BENCH_COMPONENT' | 'STAGE_PIPELINE';

export type AssetType =
  | 'VEHICLE_LIGHT'
  | 'VEHICLE_HEAVY'
  | 'MOTORCYCLE'
  | 'MACHINERY'
  | 'STANDALONE_PART';

export type UsageUnit = 'KM' | 'MILES' | 'ENGINE_HOURS' | 'NONE';

export type WorkOrderStatus =
  | 'RECEIVED'
  | 'INSPECTING'
  | 'AWAITING_APPROVAL'
  | 'IN_PROGRESS'
  | 'READY_FOR_PICKUP'
  | 'DELIVERED';

export type TrafficLight = 'GREEN' | 'YELLOW' | 'RED';

export type PartOrigin = 'WORKSHOP_STOCK' | 'THIRD_PARTY_BOUGHT' | 'CUSTOMER_SUPPLIED';

export type ApprovalState = 'PENDING' | 'APPROVED' | 'REJECTED';

export type PaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'DEUNA' | 'CARD' | 'CREDIT_ACCOUNT';

export type SubOrderStatus = 'SENT' | 'IN_PROGRESS' | 'READY' | 'SETTLED';

export type BillingDocType = 'PROFORMA' | 'INTERNAL_RECEIPT' | 'SRI_ELECTRONIC_INVOICE';

export interface WorkshopCapabilities {
  subOrders: boolean;
  benchParts: boolean;
  stagePipeline: boolean;
  privateLibrary: boolean;
  sriReady: boolean;
}

export interface CatalogServiceItem {
  code: string;
  label: string;
  lineType: 'LABOR' | 'PART';
  defaultPrice: number;
  defaultCost: number;
  defaultPartOrigin?: PartOrigin;
  defaultWarrantyMonths: number;
}

export interface ChecklistTemplateItem {
  code: string;
  label: string;
  systemGroup: string;
}

export interface WorkshopProfile {
  id: string;
  tradeName: string;
  city: string;
  whatsappPhone: string;
  ruc: string;
  workflowMode: WorkflowMode;
  profileLabel: string;
  profileSummary: string;
  defaultAssetType: AssetType;
  usageUnit: UsageUnit;
  specialties: string[];
  capabilities: WorkshopCapabilities;
  pipelineStages?: string[];
  quickCatalog: CatalogServiceItem[];
  checklistTemplate: ChecklistTemplateItem[];
}

export interface CompressedPhoto {
  id: string;
  url: string;
  caption: string;
  originalKb?: number;
  compressedKb: number;
  createdAt: string;
  shareInPassport?: boolean;
}

export interface InspectionItem {
  id: string;
  code: string;
  label: string;
  systemGroup: string;
  condition: TrafficLight;
  note?: string;
  photoUrl?: string;
}

export interface Asset {
  id: string;
  assetType: AssetType;
  plateNormalized?: string;
  plateDisplay?: string;
  vin?: string;
  brand: string;
  model: string;
  year?: number;
  fuelType?: string;
  color?: string;
  componentCategory?: string;
  componentSerial?: string;
  passportToken: string;
}

export interface Customer {
  id: string;
  fullName: string;
  whatsappPhone: string;
  idNumber?: string;
}

export interface TechnicalRecord {
  customerComplaint: string;
  technicalDiagnosis: string;
  dtcCodes: string[];
  photos: CompressedPhoto[];
  inspectionItems: InspectionItem[];
  shareInPassport: boolean;
}

export interface CommercialLineItem {
  id: string;
  catalogCode?: string;
  lineType: 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE';
  description: string;
  partOrigin?: PartOrigin;
  warrantyMonths: number;
  quantity: number;
  unitPrice: number;
  approvalState: ApprovalState;
  approvedAt?: string;
  linkedSubOrderId?: string;
}

export interface PaymentRecord {
  id: string;
  method: PaymentMethod;
  amount: number;
  referenceCode?: string;
  paidAt: string;
}

export interface SubWorkOrder {
  id: string;
  guestToken: string;
  partnerName: string;
  partnerWhatsapp: string;
  hideCustomerIdentity: boolean;
  componentDescription: string;
  technicalBrief: string;
  originPhotos: CompressedPhoto[];
  partnerReport?: string;
  partnerPhotos: CompressedPhoto[];
  partnerCost: number | null;
  status: SubOrderStatus;
  createdAt: string;
}

export interface InternalOrderLedger {
  partsActualCost: number;
  privateNotes: string;
  supplierNotes: string;
}

export interface WorkOrder {
  id: string;
  orderNumber: string;
  organizationId: string;
  workflowMode: WorkflowMode;
  status: WorkOrderStatus;
  stageName?: string;
  asset: Asset;
  customer: Customer;
  usageReading?: number;
  usageUnit: UsageUnit;
  fuelLevelPct?: number;
  assignedTechnician: string;
  clientShareToken: string;
  nextServiceDate?: string;
  nextServiceKm?: number;
  billingDocType: BillingDocType;
  synced: boolean;
  createdAt: string;
  updatedAt: string;
  technical: TechnicalRecord;
  commercialLines: CommercialLineItem[];
  payments: PaymentRecord[];
  subOrders: SubWorkOrder[];
  internalLedger: InternalOrderLedger;
}

export interface HistoricalPassportEntry {
  id: string;
  plateNormalized: string;
  date: string;
  workshopName: string;
  workshopCity: string;
  usageReading: number;
  usageUnit: UsageUnit;
  summary: string;
  installedParts: Array<{
    description: string;
    origin: PartOrigin;
    warrantyMonths: number;
  }>;
}

export interface PrivateLibraryDoc {
  id: string;
  title: string;
  vehicleTag: string;
  category: 'Pinout' | 'Torques' | 'Diagrama Eléctrico' | 'Procedimiento';
  notes: string;
  updatedAt: string;
}