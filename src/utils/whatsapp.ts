import { SubWorkOrder, WorkOrder } from '@/types/autored';

export function normalizePlate(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatPlateDisplay(input: string): string {
  const clean = normalizePlate(input);
  if (/^[A-Z]{3}[0-9]{3,4}$/.test(clean)) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  }
  return clean;
}

/** Formato numérico determinista (evita diferencias SSR/navegador de toLocaleString) */
export function formatNumberEc(value?: number | null): string {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
  return String(numeric).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatUsd(amount?: number | null): string {
  const numeric = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return `$${numeric.toFixed(2)}`;
}

/** Base URL real (usa localhost en desarrollo y dominio propio en producción) */
export function getAppBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }
  return 'https://autored.ec';
}

/** Normaliza teléfonos celulares de Ecuador para abrir https://wa.me/593... */
export function normalizeEcuadorWhatsapp(phone?: string | null): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('593')) return digits;
  if (digits.startsWith('0') && digits.length === 10) {
    return `593${digits.slice(1)}`;
  }
  if (digits.length === 9 && digits.startsWith('9')) {
    return `593${digits}`;
  }
  return digits;
}

export function buildWhatsAppUrl(phone: string | undefined | null, message: string): string {
  const normalized = normalizeEcuadorWhatsapp(phone);
  const encoded = encodeURIComponent(message);
  return normalized
    ? `https://wa.me/${normalized}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function buildClientApprovalMessage(order: WorkOrder, workshopName: string): string {
  const assetLabel = order.asset.plateDisplay
    ? `${order.asset.brand} ${order.asset.model} (${order.asset.plateDisplay})`
    : `${order.asset.brand} ${order.asset.model}`;
  const total = order.commercialLines
    .filter((l) => l.approvalState !== 'REJECTED')
    .reduce((acc, l) => acc + l.quantity * l.unitPrice, 0);

  return [
    `Hola ${order.customer.fullName}, te escribimos de *${workshopName}*.`,
    `Ya tenemos listo el diagnóstico y presupuesto de tu ${assetLabel} (Orden ${order.orderNumber}).`,
    `Total estimado: ${formatUsd(total)}.`,
    `Revisa las fotos y aprueba cada punto con un toque aquí (sin descargar nada):`,
    `${getAppBaseUrl()}/c/${order.clientShareToken}`,
  ].join('\n');
}

export function buildPartnerGuestLinkMessage(
  order: WorkOrder,
  subOrder: SubWorkOrder,
  workshopName: string
): string {
  const vehicleInfo =
    !subOrder.hideCustomerIdentity && order.asset.plateDisplay
      ? `${order.asset.brand} ${order.asset.model} ${order.asset.year ?? ''} (${order.asset.plateDisplay})`
      : `${order.asset.brand} ${order.asset.model} ${order.asset.year ?? ''}`.trim();

  return [
    `Hola *${subOrder.partnerName}*, te enviamos una suborden desde *${workshopName}*.`,
    `Trabajo / Pieza: ${subOrder.componentDescription}`,
    `Referencia técnica: ${vehicleInfo}`,
    `Instrucción: ${subOrder.technicalBrief}`,
    `Abre este enlace directo (sin crear cuenta) para ver fotos, subir tu reporte y confirmar costo inter-taller:`,
    `${getAppBaseUrl()}/sub/${subOrder.guestToken}`,
  ].join('\n');
}

export function buildPassportMessage(order: WorkOrder, workshopName: string): string {
  const assetLabel = order.asset.plateDisplay
    ? `${order.asset.brand} ${order.asset.model} (${order.asset.plateDisplay})`
    : `${order.asset.brand} ${order.asset.model}`;

  return [
    `Hola ${order.customer.fullName}, gracias por confiar en *${workshopName}*.`,
    `Aquí tienes el Pasaporte Técnico actualizado de tu ${assetLabel}:`,
    `${getAppBaseUrl()}/p/${order.asset.passportToken}`,
  ].join('\n');
}

export function buildRfqSupplierMessage(params: {
  requestId: string;
  workshopName: string;
  partDescription: string;
  quantity: number;
  oemCode?: string | null;
  vehicleReference: string;
}): string {
  return [
    `Hola, te escribimos desde *${params.workshopName}* solicitando cotización de repuesto:`,
    `• Repuesto: ${params.partDescription} (Cant: ${params.quantity})`,
    params.oemCode ? `• Código OEM / Ref: ${params.oemCode}` : null,
    `• Vehículo: ${params.vehicleReference}`,
    `Envíanos tu precio taller, marca, garantía y tiempo de entrega aquí (sin registro):`,
    `${getAppBaseUrl()}/rfq/${params.requestId}`,
  ]
    .filter(Boolean)
    .join('\n');
}