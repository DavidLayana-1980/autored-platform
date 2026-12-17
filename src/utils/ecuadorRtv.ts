import type { GarageDocumentType, GarageExpenseCategory, GarageVehicle } from '@/types/garage';
import { formatNumberEc } from '@/utils/whatsapp';

export const ECUADOR_MONTH_NAMES: Record<number, string> = {
  1: 'Enero',
  2: 'Febrero',
  3: 'Marzo',
  4: 'Abril',
  5: 'Mayo',
  6: 'Junio',
  7: 'Julio',
  8: 'Agosto',
  9: 'Septiembre',
  10: 'Octubre',
  11: 'Noviembre',
  12: 'Diciembre',
};

export const ECUADOR_RTV_MONTH_BY_DIGIT: Record<string, number> = {
  '1': 2,
  '2': 3,
  '3': 4,
  '4': 5,
  '5': 6,
  '6': 7,
  '7': 8,
  '8': 9,
  '9': 10,
  '0': 11,
};

export const EXPENSE_CATEGORY_LABELS: Record<GarageExpenseCategory, string> = {
  FUEL: 'Combustible',
  TOLL_PARKING: 'Peajes y parqueo',
  INSURANCE_PREMIUM: 'Seguro vehicular',
  MATRICULACION_RTV: 'Matrícula y RTV',
  MAINTENANCE_EXTERNAL: 'Mantenimiento / lavado',
  ACCESSORIES: 'Accesorios y llantas',
  OTHER: 'Otros gastos',
};

export const DOCUMENT_TYPE_LABELS: Record<GarageDocumentType, string> = {
  MATRICULA: 'Matrícula vehicular',
  RTV_CERTIFICADO: 'Certificado RTV',
  POLIZA_SEGURO: 'Póliza de seguro',
  LICENCIA: 'Licencia de conducir',
  FACTURA_COMPRA: 'Factura / compra',
  OTRO: 'Otro documento',
};

export function extractLastPlateDigit(plate?: string): string | null {
  if (!plate) return null;
  const digits = plate.replace(/\D/g, '');
  if (!digits.length) return null;
  return digits[digits.length - 1] ?? null;
}

export function getRtvMonthFromPlate(plate?: string): number | null {
  const digit = extractLastPlateDigit(plate);
  if (!digit) return null;
  return ECUADOR_RTV_MONTH_BY_DIGIT[digit] ?? null;
}

export type RtvStatusKind =
  | 'AL_DIA'
  | 'ESTE_MES'
  | 'PROXIMO_MES'
  | 'REZAGADO'
  | 'PENDIENTE'
  | 'SIN_PLACA';

export interface RtvScheduleInfo {
  lastDigit: string | null;
  monthNumber: number | null;
  monthName: string;
  status: RtvStatusKind;
  label: string;
}

export function getRtvScheduleForVehicle(
  plate?: string,
  rtvCompletedYear?: number,
  referenceDate?: Date | null
): RtvScheduleInfo {
  const lastDigit = extractLastPlateDigit(plate);
  const monthNumber = getRtvMonthFromPlate(plate);

  if (!monthNumber || !lastDigit) {
    return {
      lastDigit: null,
      monthNumber: null,
      monthName: 'Sin placa',
      status: 'SIN_PLACA',
      label: 'Sin calendario RTV',
    };
  }

  const monthName = ECUADOR_MONTH_NAMES[monthNumber];

  // Durante el prerender SSR (sin referenceDate aún), devuelve estado determinista
  if (!referenceDate) {
    return {
      lastDigit,
      monthNumber,
      monthName,
      status: 'PENDIENTE',
      label: `Toca en ${monthName} (dígito ${lastDigit})`,
    };
  }

  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth() + 1;

  if (rtvCompletedYear && rtvCompletedYear >= currentYear) {
    return {
      lastDigit,
      monthNumber,
      monthName,
      status: 'AL_DIA',
      label: `RTV ${currentYear} aprobada`,
    };
  }

  if (currentMonth === monthNumber) {
    return {
      lastDigit,
      monthNumber,
      monthName,
      status: 'ESTE_MES',
      label: `Toca este mes (${monthName})`,
    };
  }

  if (currentMonth + 1 === monthNumber) {
    return {
      lastDigit,
      monthNumber,
      monthName,
      status: 'PROXIMO_MES',
      label: `Próximo mes (${monthName})`,
    };
  }

  if (currentMonth > monthNumber) {
    return {
      lastDigit,
      monthNumber,
      monthName,
      status: 'REZAGADO',
      label: `Rezagado (tocaba en ${monthName})`,
    };
  }

  return {
    lastDigit,
    monthNumber,
    monthName,
    status: 'PENDIENTE',
    label: `Toca en ${monthName} (dígito ${lastDigit})`,
  };
}

export interface ExpiryStatusInfo {
  daysLeft: number | null;
  status: 'OK' | 'PROXIMO' | 'VENCIDO' | 'SIN_FECHA';
  label: string;
}

export function getDocumentExpiryStatus(
  expiresOn?: string,
  referenceDate?: Date | null
): ExpiryStatusInfo {
  if (!expiresOn) {
    return { daysLeft: null, status: 'SIN_FECHA', label: 'Sin caducidad' };
  }
  if (!referenceDate) {
    return { daysLeft: null, status: 'OK', label: `Vence ${expiresOn}` };
  }
  const target = new Date(`${expiresOn}T23:59:59`);
  if (Number.isNaN(target.getTime())) {
    return { daysLeft: null, status: 'SIN_FECHA', label: 'Fecha inválida' };
  }
  const diffMs = target.getTime() - referenceDate.getTime();
  const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (daysLeft < 0) {
    return { daysLeft, status: 'VENCIDO', label: `Vencido hace ${Math.abs(daysLeft)} d` };
  }
  if (daysLeft <= 30) {
    return { daysLeft, status: 'PROXIMO', label: `Vence en ${daysLeft} d` };
  }
  return { daysLeft, status: 'OK', label: `Vigente (${daysLeft} d)` };
}

export function buildGarageBookingWhatsappMessage(params: {
  ownerName: string;
  workshopName: string;
  vehicle: GarageVehicle;
  preferredDate: string;
  symptomNote: string;
}): string {
  const unitLabel = params.vehicle.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km';
  return [
    `Hola *${params.workshopName}*, te contacto desde *AutoRed Garage*.`,
    `Soy ${params.ownerName} y quisiera agendar una revisión para mi vehículo:`,
    `• Vehículo: ${params.vehicle.brand} ${params.vehicle.model} ${params.vehicle.year}`,
    `• Placa: ${params.vehicle.plateDisplay}`,
    `• Lectura actual: ${formatNumberEc(params.vehicle.currentUsageReading)} ${unitLabel}`,
    `• Fecha sugerida: ${params.preferredDate}`,
    `• Motivo / síntoma: ${params.symptomNote}`,
    `• Pasaporte técnico (sin costos internos): https://autored.ec/p/${params.vehicle.passportToken}`,
  ].join('\n');
}