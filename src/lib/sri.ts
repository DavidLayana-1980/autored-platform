import type { BillingDocType } from '@/types/autored';
import type { TaxRegime } from '@/types/autored-extended';

export const ECUADOR_IVA_RATE = 0.15;

export const SRI_DOC_TYPE_CODES: Record<string, string> = {
  PROFORMA: '00',
  INTERNAL_RECEIPT: '00',
  RECIBO_INTERNO: '00',
  NOTA_VENTA_RIMPE: '02',
  SRI_ELECTRONIC_INVOICE: '01',
  FACTURA_ELECTRONICA: '01',
};

export interface SriAccessKeyInput {
  issueDate?: Date | string;
  date?: Date | string;
  ruc: string;
  docType?: BillingDocType | string;
  documentType?: BillingDocType | string;
  docTypeCode?: string;
  environment?: 'PRUEBAS' | 'PRODUCCION' | 'TEST' | 'PRODUCTION' | '1' | '2';
  establishment?: string;
  establishmentCode?: string;
  emissionPoint?: string;
  emissionPointCode?: string;
  sequential: string | number;
  numericCode?: string;
  emissionType?: '1';
}

export interface EcuadorTaxCalculation {
  subtotal: number;
  subtotal0: number;
  subtotalZero: number;
  subtotalNoIva: number;
  subtotalExempt: number;
  subtotal15: number;
  subtotalTaxed: number;
  subtotalTaxable: number;
  subtotalIva: number;
  ivaRate: number;
  taxRate: number;
  ivaAmount: number;
  iva: number;
  iva15: number;
  taxAmount: number;
  total: number;
  grandTotal: number;
  sriLegend?: string;
  legend?: string;
}

function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

function padDigits(value: string | number, length: number): string {
  return onlyDigits(String(value)).slice(-length).padStart(length, '0');
}

export function getSriLegendByRegime(regime?: TaxRegime | string): string | undefined {
  switch (regime) {
    case 'RIMPE_NEGOCIO_POPULAR':
      return 'CONTRIBUYENTE NEGOCIO POPULAR - RÉGIMEN RIMPE';
    case 'RIMPE_EMPRENDEDOR':
      return 'CONTRIBUYENTE RÉGIMEN RIMPE';
    case 'ARTESANO_CALIFICADO':
      return 'ARTESANO CALIFICADO - IVA 0%';
    case 'REGIMEN_GENERAL':
    case 'NO_OBLIGADO':
    case 'NOT_CONFIGURED':
    default:
      return undefined;
  }
}

export function validateEcuadorRuc(ruc: string): boolean {
  const clean = onlyDigits(ruc);
  if (clean.length !== 13) return false;
  const province = Number(clean.slice(0, 2));
  if ((province < 1 || province > 24) && province !== 30) return false;
  return clean.slice(10) !== '000';
}

export function computeModulo11(digits48: string): number {
  let factor = 2;
  let sum = 0;

  for (let i = digits48.length - 1; i >= 0; i -= 1) {
    sum += Number(digits48[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }

  const check = 11 - (sum % 11);
  if (check === 11) return 0;
  if (check === 10) return 1;
  return check;
}

export function generateSriAccessKey(input: SriAccessKeyInput): string {
  const rawDate = input.issueDate ?? input.date;
  const date = rawDate ? new Date(rawDate) : new Date();
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());

  const resolvedType = input.docType ?? input.documentType;
  const rawCode =
    input.docTypeCode ??
    (resolvedType ? SRI_DOC_TYPE_CODES[resolvedType] : undefined) ??
    '01';
  const cleanDocCode = rawCode === '00' ? '01' : padDigits(rawCode, 2);

  const ruc13 = padDigits(input.ruc || '9999999999001', 13);
  const envDigit =
    input.environment === 'PRODUCCION' ||
    input.environment === 'PRODUCTION' ||
    input.environment === '2'
      ? '2'
      : '1';
  const est3 = padDigits(input.establishment ?? input.establishmentCode ?? '001', 3);
  const pto3 = padDigits(input.emissionPoint ?? input.emissionPointCode ?? '001', 3);
  const seq9 = padDigits(input.sequential, 9);
  const num8 = padDigits(
    input.numericCode ?? Math.floor(10000000 + Math.random() * 89999999),
    8
  );
  const emissionType = input.emissionType ?? '1';

  const base48 = `${dd}${mm}${yyyy}${cleanDocCode}${ruc13}${envDigit}${est3}${pto3}${seq9}${num8}${emissionType}`;
  const verifier = computeModulo11(base48);
  return `${base48}${verifier}`;
}

export function calculateEcuadorTaxes(
  subtotalInput: number,
  regime?: TaxRegime | string,
  docType?: BillingDocType | string
): EcuadorTaxCalculation;
export function calculateEcuadorTaxes(params: {
  subtotal: number;
  taxRegime?: TaxRegime | string;
  regime?: TaxRegime | string;
  docType?: BillingDocType | string;
}): EcuadorTaxCalculation;
export function calculateEcuadorTaxes(
  first:
    | number
    | {
        subtotal: number;
        taxRegime?: TaxRegime | string;
        regime?: TaxRegime | string;
        docType?: BillingDocType | string;
      },
  second?: TaxRegime | string,
  third?: BillingDocType | string
): EcuadorTaxCalculation {
  const rawSubtotal = typeof first === 'number' ? first : first.subtotal;
  const regime =
    typeof first === 'number' ? second : (first.taxRegime ?? first.regime);
  const docType = typeof first === 'number' ? third : first.docType;

  const subtotal = Number((Number(rawSubtotal) || 0).toFixed(2));
  const isTaxableRegime =
    regime === 'REGIMEN_GENERAL' || regime === 'RIMPE_EMPRENDEDOR';
  const isInternalReceipt =
    docType === 'INTERNAL_RECEIPT' || docType === 'RECIBO_INTERNO';
  const chargesIva = isTaxableRegime && !isInternalReceipt;

  const ivaRate = chargesIva ? ECUADOR_IVA_RATE : 0;
  const subtotal15 = chargesIva ? subtotal : 0;
  const subtotal0 = chargesIva ? 0 : subtotal;
  const ivaAmount = Number((subtotal15 * ivaRate).toFixed(2));
  const total = Number((subtotal + ivaAmount).toFixed(2));
  const sriLegend = getSriLegendByRegime(regime);

  return {
    subtotal,
    subtotal0,
    subtotalZero: subtotal0,
    subtotalNoIva: subtotal0,
    subtotalExempt: subtotal0,
    subtotal15,
    subtotalTaxed: subtotal15,
    subtotalTaxable: subtotal15,
    subtotalIva: subtotal15,
    ivaRate,
    taxRate: ivaRate,
    ivaAmount,
    iva: ivaAmount,
    iva15: ivaAmount,
    taxAmount: ivaAmount,
    total,
    grandTotal: total,
    sriLegend,
    legend: sriLegend,
  };
}

export function formatSriSequential(
  establishment = '001',
  emissionPoint = '001',
  sequential: string | number = 1
): string {
  return `${padDigits(establishment, 3)}-${padDigits(emissionPoint, 3)}-${padDigits(sequential, 9)}`;
}

// Aliases de compatibilidad
export const getSriRegimeLegend = getSriLegendByRegime;
export const getSriLegend = getSriLegendByRegime;
export const calculateSriTotals = calculateEcuadorTaxes;
export const calculateEcuadorTotals = calculateEcuadorTaxes;