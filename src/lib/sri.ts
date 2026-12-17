import type { BillingDocType } from '@/types/autored';
import type { TaxRegime } from '@/types/autored-extended';

export const ECUADOR_IVA_RATE = 0.15;

export const SRI_DOC_TYPE_CODES: Record<string, string> = {
  PROFORMA: '00',
  INTERNAL_RECEIPT: '00',
  SRI_ELECTRONIC_INVOICE: '01',
};

export interface SriAccessKeyInput {
  issueDate?: Date | string;
  ruc: string;
  docType?: BillingDocType | string;
  docTypeCode?: string;
  environment?: 'PRUEBAS' | 'PRODUCCION' | '1' | '2';
  establishmentCode?: string;
  emissionPointCode?: string;
  sequentialNumber?: string | number;
  sequential?: string | number;
  numericCode?: string;
  emissionType?: '1';
}

export interface EcuadorTaxCalculation {
  subtotal: number;
  subtotalZeroTax: number;
  subtotalTaxed: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  sriLegend?: string;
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
    case 'GENERAL':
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
  const date = input.issueDate ? new Date(input.issueDate) : new Date();
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());

  const rawCode =
    input.docTypeCode ??
    (input.docType ? SRI_DOC_TYPE_CODES[input.docType] : undefined) ??
    '01';
  const cleanDocCode = rawCode === '00' ? '01' : padDigits(rawCode, 2);

  const ruc13 = padDigits(input.ruc || '9999999999001', 13);
  const envDigit =
    input.environment === 'PRODUCCION' || input.environment === '2' ? '2' : '1';
  const est3 = padDigits(input.establishmentCode ?? '001', 3);
  const pto3 = padDigits(input.emissionPointCode ?? '001', 3);
  const seq9 = padDigits(input.sequentialNumber ?? input.sequential ?? 1, 9);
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
  rawSubtotal: number,
  regime: TaxRegime | string = 'RIMPE_EMPRENDEDOR',
  docType: BillingDocType | string = 'SRI_ELECTRONIC_INVOICE'
): EcuadorTaxCalculation {
  const subtotal = Number((Number(rawSubtotal) || 0).toFixed(2));
  const isTaxableRegime = regime === 'GENERAL' || regime === 'RIMPE_EMPRENDEDOR';
  const chargesIva = isTaxableRegime && docType === 'SRI_ELECTRONIC_INVOICE';

  const taxRate = chargesIva ? ECUADOR_IVA_RATE : 0;
  const subtotalTaxed = chargesIva ? subtotal : 0;
  const subtotalZeroTax = chargesIva ? 0 : subtotal;
  const taxAmount = Number((subtotalTaxed * taxRate).toFixed(2));
  const total = Number((subtotal + taxAmount).toFixed(2));

  return {
    subtotal,
    subtotalZeroTax,
    subtotalTaxed,
    taxRate,
    taxAmount,
    total,
    sriLegend: getSriLegendByRegime(regime),
  };
}