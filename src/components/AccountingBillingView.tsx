'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Info,
  Receipt,
} from 'lucide-react';
import { PAYMENT_METHOD_LABELS } from '@/data/presets';
import { calculateEcuadorTaxes, getSriLegendByRegime } from '@/lib/sri';
import { BillingDocType, WorkOrder, WorkshopProfile } from '@/types/autored';
import { BillingDocumentRecord, TaxRegime } from '@/types/autored-extended';
import { formatUsd } from '@/utils/whatsapp';

interface AccountingBillingViewProps {
  profile: WorkshopProfile;
  orders: WorkOrder[];
  documents: BillingDocumentRecord[];
  onEmitDocument: (doc: BillingDocumentRecord) => void;
}

const REGIME_LABELS: Record<TaxRegime, string> = {
  RIMPE_NEGOCIO_POPULAR: 'RIMPE Negocio Popular (Nota de venta / IVA 0%)',
  RIMPE_EMPRENDEDOR: 'RIMPE Emprendedor (Factura SRI / IVA 15%)',
  GENERAL: 'Régimen General (Factura SRI / IVA 15%)',
};

const DOC_TYPE_LABELS: Record<BillingDocType, string> = {
  PROFORMA: 'Proforma',
  INTERNAL_RECEIPT: 'Recibo interno',
  SRI_ELECTRONIC_INVOICE: 'Resumen para Factura SRI',
};

function createTempBillId(): string {
  return `bill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Escapa celdas CSV y neutraliza prefijos de fórmula (=, +, -, @) */
function escapeCsvCell(value: string | number | undefined | null): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function buildSriPortalCopyText(params: {
  workshopName: string;
  workshopRuc: string;
  buyerName: string;
  buyerIdNumber: string;
  order?: WorkOrder;
  orderNumber: string;
  docType: BillingDocType;
  sequenceNumber: string;
  subtotalZeroTax: number;
  subtotalTaxed: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  sriLegend?: string;
}): string {
  const {
    workshopName,
    workshopRuc,
    buyerName,
    buyerIdNumber,
    order,
    orderNumber,
    docType,
    sequenceNumber,
    subtotalZeroTax,
    subtotalTaxed,
    taxRate,
    taxAmount,
    total,
    sriLegend,
  } = params;

  const lines = order
    ? order.commercialLines.filter((l) =>
        docType === 'PROFORMA'
          ? l.approvalState !== 'REJECTED'
          : l.approvalState === 'APPROVED'
      )
    : [];

  const detailLines =
    lines.length > 0
      ? lines.map(
          (l, idx) =>
            `${idx + 1}. ${l.description} | Cant: ${l.quantity} | P.Unit: $${l.unitPrice.toFixed(2)} | Subtotal: $${(l.quantity * l.unitPrice).toFixed(2)}`
        )
      : ['(Sin detalle de líneas aprobadas en la orden)'];

  const paymentSummary =
    order && order.payments.length > 0
      ? order.payments
          .map(
            (p) =>
              `${PAYMENT_METHOD_LABELS[p.method]} ($${p.amount.toFixed(2)}${p.referenceCode ? ` · Ref ${p.referenceCode}` : ''})`
          )
          .join(', ')
      : 'Por definir en facturador';

  const vehicleInfo = order
    ? order.asset.assetType === 'STANDALONE_PART'
      ? `Pieza mesón: ${order.asset.componentCategory ?? 'Componente'} ${order.asset.model}`
      : `Vehículo: ${order.asset.plateDisplay ?? 'Sin placa'} · ${order.asset.brand} ${order.asset.model} ${order.asset.year ?? ''}`
    : '';

  return [
    `=== PUENTE FACTURACIÓN SRI / CONTABLE — ${workshopName} (RUC ${workshopRuc}) ===`,
    `Documento: ${DOC_TYPE_LABELS[docType]} · Secuencial ref.: ${sequenceNumber}`,
    `Orden de trabajo: ${orderNumber}${vehicleInfo ? ` · ${vehicleInfo}` : ''}`,
    `Comprador: ${buyerName}`,
    `Cédula / RUC: ${buyerIdNumber}`,
    ...(sriLegend ? [`Leyenda tributaria: ${sriLegend}`] : []),
    '',
    '--- DETALLE DE ÍTEMS ---',
    ...detailLines,
    '',
    '--- TOTALES ECUADOR ---',
    `Subtotal IVA 0%: $${subtotalZeroTax.toFixed(2)}`,
    `Subtotal IVA ${Math.round(taxRate * 100)}%: $${subtotalTaxed.toFixed(2)}`,
    `IVA (${Math.round(taxRate * 100)}%): $${taxAmount.toFixed(2)}`,
    `TOTAL A FACTURAR: $${total.toFixed(2)} USD`,
    `Forma de pago registrada: ${paymentSummary}`,
  ].join('\n');
}

export const AccountingBillingView: React.FC<AccountingBillingViewProps> = ({
  profile,
  orders,
  documents,
  onEmitDocument,
}) => {
  const [taxRegime, setTaxRegime] = useState<TaxRegime>('RIMPE_EMPRENDEDOR');
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [docType, setDocType] = useState<BillingDocType>('SRI_ELECTRONIC_INVOICE');
  const [buyerIdNumber, setBuyerIdNumber] = useState('');
  const [justEmitted, setJustEmitted] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const effectiveSelectedOrderId = orders.some((o) => o.id === selectedOrderId)
    ? selectedOrderId
    : (orders[0]?.id ?? '');

  const selectedOrder = orders.find((o) => o.id === effectiveSelectedOrderId);

  const selectedSubtotal = useMemo(() => {
    if (!selectedOrder) return 0;
    return selectedOrder.commercialLines
      .filter((l) =>
        docType === 'PROFORMA'
          ? l.approvalState !== 'REJECTED'
          : l.approvalState === 'APPROVED'
      )
      .reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
  }, [selectedOrder, docType]);

  const taxPreview = useMemo(
    () => calculateEcuadorTaxes(selectedSubtotal, taxRegime, docType),
    [selectedSubtotal, docType, taxRegime]
  );

  // Resumen de caja agrupado por medio de pago en Ecuador
  const cashByMethod = useMemo(() => {
    const totals: Record<string, number> = {
      CASH: 0,
      BANK_TRANSFER: 0,
      DEUNA: 0,
      CARD: 0,
      CREDIT_ACCOUNT: 0,
    };
    orders.forEach((o) => {
      o.payments.forEach((p) => {
        totals[p.method] = (totals[p.method] ?? 0) + p.amount;
      });
    });
    return totals;
  }, [orders]);

  const totalCollected = Object.values(cashByMethod).reduce((a, b) => a + b, 0);

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(key);
    window.setTimeout(() => setCopiedId(null), 2200);
  };

  const handleEmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;

    const seqNum = String(documents.length + 1).padStart(9, '0');
    const sequenceNumber = `001-001-${seqNum}`;
    const isSriBridge = docType === 'SRI_ELECTRONIC_INVOICE';

    const newDoc: BillingDocumentRecord = {
      id: createTempBillId(),
      workOrderId: selectedOrder.id,
      orderNumber: selectedOrder.orderNumber,
      docType,
      taxRegime,
      buyerName: selectedOrder.customer.fullName,
      buyerIdNumber: buyerIdNumber.trim() || selectedOrder.customer.idNumber || '9999999999999',
      sequenceNumber,
      subtotalZeroTax: taxPreview.subtotalZeroTax,
      subtotalTaxed: taxPreview.subtotalTaxed,
      taxRate: taxPreview.taxRate,
      taxAmount: taxPreview.taxAmount,
      total: taxPreview.total,
      sriStatus: isSriBridge ? 'READY_FOR_SRI' : 'INTERNAL_ONLY',
      sriLegend: getSriLegendByRegime(taxRegime),
      issuedAt: new Date().toISOString(),
    };

    onEmitDocument(newDoc);
    setJustEmitted(sequenceNumber);
    window.setTimeout(() => setJustEmitted(null), 3000);
  };

  const handleCopyPreviewForSri = () => {
    if (!selectedOrder) return;
    const text = buildSriPortalCopyText({
      workshopName: profile.tradeName,
      workshopRuc: profile.ruc || '1790000000001',
      buyerName: selectedOrder.customer.fullName,
      buyerIdNumber: buyerIdNumber.trim() || selectedOrder.customer.idNumber || '9999999999999',
      order: selectedOrder,
      orderNumber: selectedOrder.orderNumber,
      docType,
      sequenceNumber: `001-001-${String(documents.length + 1).padStart(9, '0')}`,
      subtotalZeroTax: taxPreview.subtotalZeroTax,
      subtotalTaxed: taxPreview.subtotalTaxed,
      taxRate: taxPreview.taxRate,
      taxAmount: taxPreview.taxAmount,
      total: taxPreview.total,
      sriLegend: taxPreview.sriLegend,
    });
    copyToClipboard(text, 'preview-sri');
  };

  const handleCopyDocForSri = (doc: BillingDocumentRecord) => {
    const linkedOrder = orders.find((o) => o.id === doc.workOrderId);
    const text = buildSriPortalCopyText({
      workshopName: profile.tradeName,
      workshopRuc: profile.ruc || '1790000000001',
      buyerName: doc.buyerName,
      buyerIdNumber: doc.buyerIdNumber,
      order: linkedOrder,
      orderNumber: doc.orderNumber,
      docType: doc.docType,
      sequenceNumber: doc.sequenceNumber,
      subtotalZeroTax: doc.subtotalZeroTax,
      subtotalTaxed: doc.subtotalTaxed,
      taxRate: doc.taxRate,
      taxAmount: doc.taxAmount,
      total: doc.total,
      sriLegend: doc.sriLegend,
    });
    copyToClipboard(text, doc.id);
  };

  /** Exportación CSV UTF-8 segura para Contífico / Dátil / Excel */
  const handleExportAccountingCsv = () => {
    const header = [
      'Fecha',
      'Orden',
      'Tipo',
      'Secuencial',
      'Regimen',
      'Cliente',
      'Cedula_RUC',
      'Subtotal_0',
      'Subtotal_15',
      'IVA_15',
      'Total_USD',
      'Leyenda_RIMPE',
      'Estado_Puente',
    ];
    const rows = documents.map((d) => [
      escapeCsvCell(d.issuedAt.slice(0, 10)),
      escapeCsvCell(d.orderNumber),
      escapeCsvCell(DOC_TYPE_LABELS[d.docType]),
      escapeCsvCell(d.sequenceNumber),
      escapeCsvCell(d.taxRegime),
      escapeCsvCell(d.buyerName),
      escapeCsvCell(d.buyerIdNumber),
      d.subtotalZeroTax.toFixed(2),
      d.subtotalTaxed.toFixed(2),
      d.taxAmount.toFixed(2),
      d.total.toFixed(2),
      escapeCsvCell(d.sriLegend ?? ''),
      escapeCsvCell(d.sriStatus === 'READY_FOR_SRI' ? 'LISTO_PORTAL_SRI' : 'INTERNO'),
    ]);

    const csvContent = `\uFEFF${[header.join(','), ...rows.map((r) => r.join(','))].join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `autored-facturacion-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            Caja diaria · Puente Contable Ecuador (Portal Gratuito SRI / Contífico / Dátil)
          </p>
          <h1 className="text-2xl font-bold text-slate-950 tracking-tight">
            Caja y Puente de Facturación
          </h1>
        </div>
        <button
          type="button"
          onClick={handleExportAccountingCsv}
          className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-blue-700" />
          Exportar CSV (Contífico / Excel)
        </button>
      </div>

      <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-blue-950">
        <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <p>
          <strong>Puente piloto SRI:</strong> registra el cierre de la orden con IVA 15% o RIMPE
          0%, copia el desglose en 1 clic para pegarlo en el{' '}
          <strong>Facturador Gratuito del SRI</strong> o exporta el CSV a tu sistema contable
          (Contífico / Dátil / Excel) sin configurar firma electrónica <code>.p12</code> todavía.
        </p>
      </div>

      {/* Arqueo de caja por método de pago */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="bg-slate-950 text-white rounded-xl p-4">
          <p className="text-xs text-slate-300">Total cobrado</p>
          <p className="text-xl font-mono font-bold tabular-nums mt-1">
            {formatUsd(totalCollected)}
          </p>
        </div>
        {(Object.keys(PAYMENT_METHOD_LABELS) as Array<keyof typeof PAYMENT_METHOD_LABELS>).map(
          (method) => (
            <div key={method} className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500 truncate">{PAYMENT_METHOD_LABELS[method]}</p>
              <p className="text-lg font-mono font-bold text-slate-950 tabular-nums mt-1">
                {formatUsd(cashByMethod[method] ?? 0)}
              </p>
            </div>
          )
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Emisor de Proforma / Recibo / Resumen para SRI */}
        <form
          onSubmit={handleEmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-blue-700" />
            <h2 className="text-base font-bold text-slate-900">Preparar Comprobante de Cierre</h2>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Modalidad tributaria del taller (RUC {profile.ruc})
            </label>
            <select
              value={taxRegime}
              onChange={(e) => setTaxRegime(e.target.value as TaxRegime)}
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {(Object.keys(REGIME_LABELS) as TaxRegime[]).map((r) => (
                <option key={r} value={r}>
                  {REGIME_LABELS[r]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Orden de trabajo
            </label>
            <select
              value={effectiveSelectedOrderId}
              onChange={(e) => setSelectedOrderId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {orders.length === 0 ? (
                <option value="">Sin órdenes registradas</option>
              ) : (
                orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} · {o.asset.plateDisplay ?? 'MESÓN'} — {o.customer.fullName}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Tipo de documento
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'PROFORMA', label: 'Proforma' },
                  { id: 'INTERNAL_RECEIPT', label: 'Recibo interno' },
                  { id: 'SRI_ELECTRONIC_INVOICE', label: 'Puente SRI' },
                ] as Array<{ id: BillingDocType; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDocType(opt.id)}
                  className={`min-h-[42px] px-2 rounded-lg border text-xs font-semibold whitespace-nowrap ${
                    docType === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Cédula / RUC del comprador (o Consumidor Final)
            </label>
            <input
              type="text"
              maxLength={13}
              value={buyerIdNumber}
              onChange={(e) => setBuyerIdNumber(e.target.value)}
              placeholder={selectedOrder?.customer.idNumber ?? '9999999999999'}
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal IVA 0%</span>
              <span className="font-mono tabular-nums">{formatUsd(taxPreview.subtotalZeroTax)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Subtotal IVA 15%</span>
              <span className="font-mono tabular-nums">{formatUsd(taxPreview.subtotalTaxed)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>IVA ({Math.round(taxPreview.taxRate * 100)}%)</span>
              <span className="font-mono tabular-nums">{formatUsd(taxPreview.taxAmount)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-slate-950 pt-1.5 border-t border-slate-200">
              <span>Total comprobante</span>
              <span className="font-mono tabular-nums">{formatUsd(taxPreview.total)}</span>
            </div>
            {taxPreview.sriLegend && (
              <p className="text-[11px] text-slate-500 pt-1">{taxPreview.sriLegend}</p>
            )}
          </div>

          {justEmitted && (
            <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              Comprobante {justEmitted} guardado y listo para facturación.
            </div>
          )}

          <div className="space-y-2">
            <button
              type="submit"
              disabled={!selectedOrder}
              className="w-full min-h-[46px] rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-50"
            >
              {docType === 'SRI_ELECTRONIC_INVOICE'
                ? 'Guardar resumen listo para portal SRI'
                : 'Guardar documento interno'}
            </button>

            <button
              type="button"
              disabled={!selectedOrder}
              onClick={handleCopyPreviewForSri}
              className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              {copiedId === 'preview-sri' ? (
                <>
                  <Check className="w-4 h-4 text-emerald-700" />
                  Resumen copiado para portal SRI
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-slate-600" />
                  Copiar desglose 1-clic para portal gratuito SRI
                </>
              )}
            </button>
          </div>
        </form>

        {/* Listado de documentos emitidos */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-slate-600" />
              <h2 className="text-base font-bold text-slate-900">Registro de Comprobantes</h2>
            </div>
            <span className="text-xs text-slate-500">{documents.length} registrados</span>
          </div>

          {documents.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Aún no hay comprobantes guardados en PostgreSQL. Selecciona una orden a la izquierda
              para generar el primer resumen.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {documents.map((doc) => (
                <div key={doc.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900">
                        {doc.sequenceNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{doc.orderNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-blue-800">
                        {DOC_TYPE_LABELS[doc.docType]}
                      </span>
                    </div>
                    <span className="text-sm font-mono font-bold text-slate-950 tabular-nums">
                      {formatUsd(doc.total)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700">
                    {doc.buyerName} · ID/RUC{' '}
                    <span className="font-mono">{doc.buyerIdNumber}</span>
                    {doc.sriLegend ? ` · ${doc.sriLegend}` : ''}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] font-mono text-slate-500">
                      Subt. 0%: {formatUsd(doc.subtotalZeroTax)} · Subt. 15%:{' '}
                      {formatUsd(doc.subtotalTaxed)} · IVA: {formatUsd(doc.taxAmount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyDocForSri(doc)}
                      className="min-h-[34px] px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-800 flex items-center gap-1.5"
                    >
                      {copiedId === doc.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          Copiado para SRI
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-600" />
                          Copiar para portal SRI
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};