'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCheck2,
  MessageSquare,
  Share2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { ORDER_STATUS_LABELS, PART_ORIGIN_META } from '@/data/presets';
import type { ApprovalState } from '@/types/autored';
import type {
  GarageActiveWorkshopOrder,
  GaragePassportRecord,
  GarageVehicle,
} from '@/types/garage';
import { buildWhatsAppUrl, formatNumberEc, formatUsd, getAppBaseUrl } from '@/utils/whatsapp';

interface GaragePassportOrdersViewProps {
  vehicles: GarageVehicle[];
  selectedAssetId: string;
  passportRecords: GaragePassportRecord[];
  workshopOrders: GarageActiveWorkshopOrder[];
  onDecideQuoteLine: (
    orderId: string,
    lineId: string,
    approvalState: Exclude<ApprovalState, 'PENDING'>
  ) => void;
}

export const GaragePassportOrdersView: React.FC<GaragePassportOrdersViewProps> = ({
  vehicles,
  selectedAssetId,
  passportRecords,
  workshopOrders,
  onDecideQuoteLine,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const vehicleByAssetId = useMemo(() => {
    const map = new Map<string, GarageVehicle>();
    vehicles.forEach((v) => map.set(v.assetId, v));
    return map;
  }, [vehicles]);

  const filteredOrders = useMemo(
    () =>
      workshopOrders.filter(
        (order) => selectedAssetId === 'ALL' || order.assetId === selectedAssetId
      ),
    [workshopOrders, selectedAssetId]
  );

  const filteredPassport = useMemo(
    () =>
      passportRecords
        .filter((rec) => {
          const v = vehicleByAssetId.get(rec.assetId);
          if (v && !v.allowWorkshopHistorySync) return false;
          return selectedAssetId === 'ALL' || rec.assetId === selectedAssetId;
        })
        .sort((a, b) => b.date.localeCompare(a.date)),
    [passportRecords, selectedAssetId, vehicleByAssetId]
  );

  const shareableVehicles = useMemo(
    () =>
      vehicles.filter(
        (v) =>
          v.isActive &&
          Boolean(v.passportToken) &&
          (selectedAssetId === 'ALL' || v.assetId === selectedAssetId)
      ),
    [vehicles, selectedAssetId]
  );

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // Ignorar si el navegador bloquea el portapapeles
    }
  };

  const baseUrl = getAppBaseUrl();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950 tracking-tight">
            Pasaporte Técnico y Presupuestos
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Historial técnico verificado (sin precios), Modo Venta Segura y aprobación directa de
            órdenes con talleres de la red.
          </p>
        </div>
      </div>

      {/* Bloque Modo Venta Segura (Compraventa Ecuador) */}
      {shareableVehicles.length > 0 && (
        <section className="bg-slate-950 text-white rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
                <ShieldCheck className="w-4 h-4" />
                <span>Modo Venta Segura · Respaldo para Compraventa en Ecuador</span>
              </div>
              <h2 className="text-base font-bold text-white">
                Comparte el Pasaporte Técnico Verificado con posibles compradores
              </h2>
              <p className="text-xs text-slate-300 max-w-2xl">
                Incluye auditoría automática de odómetro, garantías vigentes, trabajos aprobados y
                versión imprimible en PDF. Tus gastos privados y bóveda de documentos jamás se
                muestran.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {shareableVehicles.map((v) => {
              const publicPassportUrl = `${baseUrl}/p/${v.passportToken}`;
              const waMessage = [
                `Hola, te comparto el Pasaporte Técnico Verificado en AutoRed de mi ${v.brand} ${v.model} ${v.year} (Placa ${v.plateDisplay}):`,
                `Puedes revisar el historial de mantenimientos, consistencia de kilometraje y garantías vigentes aquí:`,
                publicPassportUrl,
              ].join('\n');
              const waHref = buildWhatsAppUrl(null, waMessage);

              return (
                <div
                  key={v.id}
                  className="bg-white/10 border border-white/15 rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <p className="font-mono text-sm font-bold text-white">
                      {v.plateDisplay} · <span className="font-sans">{v.nickname}</span>
                    </p>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {v.brand} {v.model} {v.year}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={publicPassportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3 rounded-lg bg-white text-slate-950 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Abrir certificado / PDF
                    </a>
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 inline-flex items-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopyText(`pass-${v.id}`, publicPassportUrl)}
                      className="min-h-[38px] px-3 rounded-lg border border-white/25 text-white text-xs font-semibold hover:bg-white/10 inline-flex items-center gap-1.5"
                    >
                      {copiedKey === `pass-${v.id}` ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar enlace
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Bloque 1: Órdenes activas en talleres con aprobación directa */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-950 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-700" />
            Presupuestos y órdenes en talleres ({filteredOrders.length})
          </h2>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500 text-center">
            No tienes órdenes abiertas en talleres para este filtro.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredOrders.map((order) => {
              const vehicle = vehicleByAssetId.get(order.assetId);
              const approvedTotal = order.lines
                .filter((l) => l.approvalState === 'APPROVED')
                .reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
              const pendingTotal = order.lines
                .filter((l) => l.approvalState === 'PENDING')
                .reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
              const pendingCount = order.lines.filter((l) => l.approvalState === 'PENDING').length;

              const whatsappReply = [
                `Hola *${order.workshopName}*, revisé la orden ${order.orderNumber} (${order.plateDisplay}) desde AutoRed Garage.`,
                `Total aprobado al momento: ${formatUsd(approvedTotal)}.`,
                pendingCount === 0
                  ? 'Ya respondí todos los ítems del presupuesto.'
                  : `Tengo ${pendingCount} ítem(s) pendiente(s) por consultar.`,
              ].join('\n');

              const workshopWaHref = buildWhatsAppUrl(order.workshopWhatsapp, whatsappReply);

              return (
                <div
                  key={order.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                >
                  {/* Encabezado de orden */}
                  <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-slate-950">
                          {order.orderNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-slate-800">
                          {order.plateDisplay}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-blue-800">
                          {ORDER_STATUS_LABELS[order.status]}
                        </span>
                        {order.stageName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{order.stageName}</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm font-bold text-slate-950 mt-1">
                        {order.workshopName} ({order.workshopCity})
                      </p>
                      {vehicle && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          {vehicle.brand} {vehicle.model} {vehicle.year}
                          {order.usageReading
                            ? ` · ${formatNumberEc(order.usageReading)} ${
                                order.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'
                              }`
                            : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                      <a
                        href={workshopWaHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[42px] px-3.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 flex items-center gap-1.5"
                      >
                        <MessageSquare className="w-4 h-4" />
                        Abrir WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyText(`wa-${order.id}`, whatsappReply)}
                        className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
                      >
                        {copiedKey === `wa-${order.id}` ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-700" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" />
                            Copiar
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Diagnóstico técnico compartido */}
                  <div className="px-5 py-4 border-b border-slate-100 space-y-1.5">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                      Diagnóstico del taller
                    </p>
                    <p className="text-sm text-slate-900">
                      {order.technicalDiagnosis || order.customerComplaint || 'En evaluación técnica.'}
                    </p>
                    {order.dtcCodes.length > 0 && (
                      <p className="text-xs font-mono text-amber-800">
                        Códigos OBD2: {order.dtcCodes.join(' · ')}
                      </p>
                    )}
                  </div>

                  {/* Líneas aprobables */}
                  <div className="divide-y divide-slate-100">
                    {order.lines.map((line) => {
                      const lineTotal = line.quantity * line.unitPrice;
                      return (
                        <div
                          key={line.id}
                          className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <p className="text-sm font-semibold text-slate-950">
                              {line.description}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span>
                                {line.lineType === 'LABOR'
                                  ? 'Mano de obra'
                                  : line.partOrigin
                                    ? PART_ORIGIN_META[line.partOrigin].label
                                    : 'Repuesto'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {line.warrantyMonths > 0
                                  ? `Garantía ${line.warrantyMonths} meses`
                                  : 'Sin garantía'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-slate-700">
                                {line.quantity} × {formatUsd(line.unitPrice)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <span className="text-sm font-mono font-bold text-slate-950 tabular-nums">
                              {formatUsd(lineTotal)}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onDecideQuoteLine(order.id, line.id, 'APPROVED')}
                                className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1 border ${
                                  line.approvalState === 'APPROVED'
                                    ? 'bg-emerald-700 text-white border-emerald-700'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {line.approvalState === 'APPROVED' ? 'Aprobado' : 'Aprobar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onDecideQuoteLine(order.id, line.id, 'REJECTED')}
                                className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1 border ${
                                  line.approvalState === 'REJECTED'
                                    ? 'bg-red-700 text-white border-red-700'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-red-50'
                                }`}
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                {line.approvalState === 'REJECTED' ? 'Rechazado' : 'Rechazar'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Totales */}
                  <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600">
                      Pendiente de decisión:{' '}
                      <strong className="font-mono text-slate-900">
                        {formatUsd(pendingTotal)}
                      </strong>
                    </span>
                    <span className="text-sm font-bold text-slate-950">
                      Total aprobado:{' '}
                      <span className="font-mono tabular-nums text-blue-800">
                        {formatUsd(approvedTotal)}
                      </span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bloque 2: Historial del Pasaporte Técnico (Capa 1 — cero precios) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-950 flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-blue-700" />
            Pasaporte Técnico Verificado ({filteredPassport.length})
          </h2>
          <span className="text-xs text-slate-500">Solo registro técnico — cero precios</span>
        </div>

        {filteredPassport.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500 text-center">
            No hay registros técnicos sincronizados en el Pasaporte para este vehículo.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredPassport.map((rec) => {
              const vehicle = vehicleByAssetId.get(rec.assetId);
              return (
                <div
                  key={rec.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900">{rec.date}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-blue-800">
                        {vehicle?.plateDisplay ?? rec.plateNormalized}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-slate-800">
                        {rec.workshopName} ({rec.workshopCity})
                      </span>
                    </div>
                    {rec.usageReading && (
                      <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                        {formatNumberEc(rec.usageReading)}{' '}
                        {rec.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}
                      </span>
                    )}
                  </div>

                  <p className="text-sm text-slate-900">{rec.technicalDiagnosis}</p>

                  {rec.dtcCodes.length > 0 && (
                    <p className="text-xs font-mono text-slate-600">
                      DTC registrados: {rec.dtcCodes.join(' · ')}
                    </p>
                  )}

                  {rec.installedParts.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1">
                      <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                        Trabajos, repuestos y garantía
                      </p>
                      <ul className="space-y-1">
                        {rec.installedParts.map((part, idx) => (
                          <li
                            key={`${rec.id}-part-${idx}`}
                            className="text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2"
                          >
                            <span>{part.description}</span>
                            <span className="text-slate-500">
                              {part.origin ? PART_ORIGIN_META[part.origin].shortLabel : 'Servicio'}{' '}
                              ·{' '}
                              {part.warrantyMonths > 0
                                ? `${part.warrantyMonths} meses garantía`
                                : 'Sin garantía'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};