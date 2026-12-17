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
    `https://autored.ec/c/${order.clientShareToken}`,
  ].join('\n');
}

export function buildPartnerGuestLinkMessage(
  order: WorkOrder,
  subOrder: SubWorkOrder,
  workshopName: string
): string {
  const vehicleInfo = order.asset.plateDisplay
    ? `${order.asset.brand} ${order.asset.model} ${order.asset.year ?? ''} (${order.asset.plateDisplay})`
    : `${order.asset.brand} ${order.asset.model}`;

  return [
    `Hola *${subOrder.partnerName}*, te enviamos una suborden desde *${workshopName}*.`,
    `Trabajo / Pieza: ${subOrder.componentDescription}`,
    `Referencia técnica: ${vehicleInfo}`,
    `Instrucción: ${subOrder.technicalBrief}`,
    `Abre este enlace directo para ver fotos, subir tu reporte y confirmar costo inter-taller:`,
    `https://autored.ec/sub/${subOrder.guestToken}`,
  ].join('\n');
}

export function buildPassportMessage(order: WorkOrder, workshopName: string): string {
  const assetLabel = order.asset.plateDisplay
    ? `${order.asset.brand} ${order.asset.model} (${order.asset.plateDisplay})`
    : `${order.asset.brand} ${order.asset.model}`;
  return [
    `Hola ${order.customer.fullName}, gracias por confiar en *${workshopName}*.`,
    `Aquí tienes el Pasaporte Técnico actualizado de tu ${assetLabel}:`,
    `https://autored.ec/p/${order.asset.passportToken}`,
  ].join('\n');
}