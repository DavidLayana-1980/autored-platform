'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Receipt } from 'lucide-react';
import { PAYMENT_METHOD_LABELS } from '@/data/presets';
import {
  calculateEcuadorTaxes,
  generateSriAccessKey,
  getSriLegendByRegime,
} from '@/lib/sri';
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
  RIMPE_EMPRENDEDOR: 'RIMPE Emprendedor (Factura electrónica / IVA 15%)',
  GENERAL: 'Régimen General (Factura electrónica / IVA 15%)',
};

export const AccountingBillingView: React.FC<AccountingBillingViewProps> = ({
  profile,
  orders,
  documents,
  onEmitDocument,
}) => {
  const [taxRegime, setTaxRegime] = useState<TaxRegime>('RIMPE_EMPRENDEDOR');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(orders[0]?.id ?? '');
  const [docType, setDocType] = useState<BillingDocType>('SRI_ELECTRONIC_INVOICE');
  const [buyerIdNumber, setBuyerIdNumber] = useState('');
  const [justEmitted, setJustEmitted] = useState<string | null>(null);

  const selectedOrder = orders.find((o) => o.id === selectedOrderId);
  const selectedSubtotal = useMemo(() => {
    if (!selectedOrder) return 0;
    return selectedOrder.commercialLines
      .filter((l) => l.approvalState === 'APPROVED')
      .reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
  }, [selectedOrder]);

  const taxPreview = useMemo(
    () =>
      docType === 'SRI_ELECTRONIC_INVOICE'
        ? calculateEcuadorTaxes(selectedSubtotal, taxRegime)
        : {
            subtotalZeroTax: selectedSubtotal,
            subtotalTaxed: 0,
            taxRate: 0,
            taxAmount: 0,
            total: selectedSubtotal,
          },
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

  const handleEmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;

    const seqNum = String(1205 + documents.length).padStart(9, '0');
    const sequenceNumber = `001-001-${seqNum}`;
    const isSri = docType === 'SRI_ELECTRONIC_INVOICE';

    const newDoc: BillingDocumentRecord = {
      id: `bill-${Date.now()}`,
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
      sriAccessKey: isSri
        ? generateSriAccessKey({
            issueDate: new Date(),
            ruc: profile.ruc || '1790000000001',
            establishmentCode: '001',
            emissionPointCode: '001',
            sequentialNumber: seqNum,
          })
        : undefined,
      sriStatus: isSri ? 'READY_FOR_SRI' : 'INTERNAL_ONLY',
      sriLegend: isSri ? getSriLegendByRegime(taxRegime) : undefined,
      issuedAt: new Date().toISOString(),
    };

    onEmitDocument(newDoc);
    setJustEmitted(sequenceNumber);
    window.setTimeout(() => setJustEmitted(null), 3000);
  };

  /** Exportación CSV real para contador / Excel */
  const handleExportAccountingCsv = () => {
    const header = [
      'Fecha',
      'Orden',
      'Tipo',
      'Secuencial',
      'Cliente',
      'Cedula_RUC',
      'Subtotal_0',
      'Subtotal_15',
      'IVA_15',
      'Total_USD',
      'Clave_Acceso_SRI',
      'Estado_SRI',
    ];
    const rows = documents.map((d) => [
      d.issuedAt.slice(0, 10),
      d.orderNumber,
      d.docType,
      d.sequenceNumber,
      `"${d.buyerName}"`,
      d.buyerIdNumber,
      d.subtotalZeroTax.toFixed(2),
      d.subtotalTaxed.toFixed(2),
      d.taxAmount.toFixed(2),
      d.total.toFixed(2),
      d.sriAccessKey ?? '',
      d.sriStatus,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `autored-contabilidad-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">Caja, Comprobantes y SRI Ecuador</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Separa el cobro operativo diario de la emisión tributaria SRI. Exporta el reporte listo para tu contador.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportAccountingCsv}
          className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-blue-700" />
          Exportar CSV contable
        </button>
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
        {/* Emisor de Proforma / Recibo / Factura SRI */}
        <form
          onSubmit={handleEmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-blue-700" />
            <h2 className="text-base font-bold text-slate-900">Emitir Comprobante</h2>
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
              value={selectedOrderId}
              onChange={(e) => setSelectedOrderId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} · {o.asset.plateDisplay ?? 'MESÓN'} — {o.customer.fullName}
                </option>
              ))}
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
                  { id: 'SRI_ELECTRONIC_INVOICE', label: 'Factura SRI' },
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
              value={buyerIdNumber}
              onChange={(e) => setBuyerIdNumber(e.target.value)}
              placeholder={selectedOrder?.customer.idNumber ?? '9999999999999'}
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal aprobado</span>
              <span className="font-mono tabular-nums">{formatUsd(selectedSubtotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>IVA ({Math.round(taxPreview.taxRate * 100)}%)</span>
              <span className="font-mono tabular-nums">{formatUsd(taxPreview.taxAmount)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-slate-950 pt-1.5 border-t border-slate-200">
              <span>Total comprobante</span>
              <span className="font-mono tabular-nums">{formatUsd(taxPreview.total)}</span>
            </div>
          </div>

          {justEmitted && (
            <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              Comprobante {justEmitted} generado correctamente.
            </div>
          )}

          <button
            type="submit"
            className="w-full min-h-[46px] rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
          >
            {docType === 'SRI_ELECTRONIC_INVOICE'
              ? 'Generar Factura SRI (Clave 49 dígitos)'
              : 'Emitir documento interno'}
          </button>
        </form>

        {/* Listado de documentos emitidos */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-slate-600" />
              <h2 className="text-base font-bold text-slate-900">Registro de Comprobantes</h2>
            </div>
            <span className="text-xs text-slate-500">{documents.length} emitidos</span>
          </div>
          <div className="divide-y divide-slate-100">
            {documents.map((doc) => (
              <div key={doc.id} className="p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">
                      {doc.sequenceNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{doc.orderNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-blue-800">
                      {doc.docType === 'SRI_ELECTRONIC_INVOICE'
                        ? 'Factura SRI'
                        : doc.docType === 'PROFORMA'
                          ? 'Proforma'
                          : 'Recibo interno'}
                    </span>
                  </div>
                  <span className="text-sm font-mono font-bold text-slate-950 tabular-nums">
                    {formatUsd(doc.total)}
                  </span>
                </div>
                <p className="text-xs text-slate-700">
                  {doc.buyerName} · ID/RUC <span className="font-mono">{doc.buyerIdNumber}</span>
                  {doc.sriLegend ? ` · ${doc.sriLegend}` : ''}
                </p>
                {doc.sriAccessKey && (
                  <p className="text-[11px] font-mono text-slate-500 break-all bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200">
                    Clave SRI: {doc.sriAccessKey}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};