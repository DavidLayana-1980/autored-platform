import type {
  ApprovalState,
  AssetType,
  PartOrigin,
  UsageUnit,
  WorkOrderStatus,
} from '@/types/autored';

export type GarageExpenseCategory =
  | 'FUEL'
  | 'TOLL_PARKING'
  | 'INSURANCE_PREMIUM'
  | 'MATRICULACION_RTV'
  | 'MAINTENANCE_EXTERNAL'
  | 'ACCESSORIES'
  | 'OTHER';

export type GarageDocumentType =
  | 'MATRICULA'
  | 'RTV_CERTIFICADO'
  | 'POLIZA_SEGURO'
  | 'LICENCIA'
  | 'FACTURA_COMPRA'
  | 'OTRO';

export type GarageAlertType = 'RTV' | 'MATRICULA' | 'INSURANCE' | 'MAINTENANCE';

export interface OwnerAccountProfile {
  id: string;
  fullName: string;
  email: string;
  whatsappPhone: string;
  idNumber?: string;
  city: string;
}

export interface GarageVehicle {
  id: string;
  assetId: string;
  nickname: string;
  assetType: AssetType;
  plateDisplay: string;
  plateNormalized: string;
  vin?: string;
  brand: string;
  model: string;
  year: number;
  fuelType: string;
  color: string;
  currentUsageReading: number;
  usageUnit: UsageUnit;
  nextServiceKm?: number;
  nextServiceDate?: string;
  rtvCalendarMonth: number | null;
  rtvCompletedYear?: number;
  isActive: boolean;
  allowWorkshopHistorySync: boolean;
  passportToken: string;
}

/** Gasto 100% privado del propietario (invisible para cualquier taller) */
export interface GaragePrivateExpense {
  id: string;
  assetId: string;
  category: GarageExpenseCategory;
  amount: number;
  odometerReading?: number;
  expenseDate: string; // YYYY-MM-DD
  notes: string;
  receiptUrl?: string;
  createdAt: string;
}

/** Documento 100% privado en la bóveda del propietario */
export interface GarageVaultDocument {
  id: string;
  assetId: string;
  docType: GarageDocumentType;
  title: string;
  fileUrl: string;
  expiresOn?: string; // YYYY-MM-DD
  createdAt: string;
}

/** Alerta privada del propietario (RTV, matrícula, seguro o mantenimiento) */
export interface GarageAlert {
  id: string;
  assetId: string;
  alertType: GarageAlertType;
  title: string;
  dueDate?: string; // YYYY-MM-DD
  dueKm?: number;
  isResolved: boolean;
  createdAt: string;
}

/**
 * Capa 1 (Técnica): vista de solo lectura del Pasaporte Vehicular.
 * Nunca contiene precios, márgenes ni notas internas del taller.
 */
export interface GaragePassportRecord {
  id: string;
  assetId: string;
  plateNormalized: string;
  date: string;
  workshopName: string;
  workshopCity: string;
  usageReading?: number;
  usageUnit: UsageUnit;
  customerComplaint: string;
  technicalDiagnosis: string;
  dtcCodes: string[];
  installedParts: Array<{
    description: string;
    origin?: PartOrigin;
    warrantyMonths: number;
  }>;
}

/**
 * Capa 2A (Comercial cliente): presupuesto/orden abierta con un taller de la red.
 * Excluye estrictamente subórdenes inter-taller y costos/márgenes internos.
 */
export interface GarageWorkshopQuoteLine {
  id: string;
  lineType: 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE';
  description: string;
  partOrigin?: PartOrigin;
  warrantyMonths: number;
  quantity: number;
  unitPrice: number;
  approvalState: ApprovalState;
  approvedAt?: string;
}

export interface GarageActiveWorkshopOrder {
  id: string;
  orderNumber: string;
  assetId: string;
  plateDisplay: string;
  workshopName: string;
  workshopCity: string;
  workshopWhatsapp: string;
  status: WorkOrderStatus;
  stageName?: string;
  usageReading?: number;
  usageUnit: UsageUnit;
  clientShareToken: string;
  customerComplaint: string;
  technicalDiagnosis: string;
  dtcCodes: string[];
  lines: GarageWorkshopQuoteLine[];
  updatedAt: string;
}

export interface GarageBookingRequest {
  id: string;
  assetId: string;
  workshopId: string;
  workshopName: string;
  workshopCity: string;
  preferredDate: string;
  symptomNote: string;
  createdAt: string;
}