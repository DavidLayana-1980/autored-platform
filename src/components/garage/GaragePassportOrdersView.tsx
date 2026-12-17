'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  MessageSquare,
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
import { formatUsd } from '@/utils/whatsapp';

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

  const selectedVehicle =
    selectedAssetId !== 'ALL' ? vehicleByAssetId.get(selectedAssetId) : undefined;

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // Ignorar si el navegador bloquea el portapapeles
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950 tracking-tight">
            Pasaporte Técnico y Presupuestos
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Historial técnico verificado (sin precios) y aprobación directa de órdenes con talleres de la red.
          </p>
        </div>

        {selectedVehicle && (
          <button
            type="button"
            onClick={() =>
              handleCopyText(
                `pass-${selectedVehicle.id}`,
                `https://autored.ec/p/${selectedVehicle.passportToken}`
              )
            }
            className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 self-start sm:self-auto"
          >
            {copiedKey === `pass-${selectedVehicle.id}` ? (
              <>
                <Check className="w-4 h-4 text-emerald-700" />
                Enlace de Pasaporte copiado
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-blue-700" />
                Compartir Pasaporte ({selectedVehicle.plateDisplay})
              </>
            )}
          </button>
        )}
      </div>

      {/* Nota explícita de aislamiento B2C <-> B2B */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-slate-600">
        <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
        <p>
          <strong className="text-slate-900">Privacidad bidireccional activa:</strong> aquí ves
          únicamente tu historial técnico verificado (Capa 1) y el presupuesto acordado contigo
          (Capa 2A). Tus gastos privados y bóveda de Garage jamás son visibles para el taller, ni los
          costos internos del taller se mezclan con tu cuenta.
        </p>
      </div>

      {/* Bloque 1: Órdenes y presupuestos activos en talleres de la red (Capa 2A) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-950">
            Órdenes y presupuestos en taller ({filteredOrders.length})
          </h2>
          <span className="text-xs text-slate-500">Aprueba o rechaza cada ítem con un toque</span>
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
                            ? ` · ${order.usageReading.toLocaleString('es-EC')} ${
                                order.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'
                              }`
                            : ''}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyText(`wa-${order.id}`, whatsappReply)}
                      className="min-h-[42px] px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-1.5 self-start sm:self-auto"
                    >
                      {copiedKey === `wa-${order.id}` ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-700" />
                          Mensaje copiado
                        </>
                      ) : (
                        <>
                          <MessageSquare className="w-4 h-4 text-emerald-700" />
                          Responder por WhatsApp
                        </>
                      )}
                    </button>
                  </div>

                  {/* Diagnóstico técnico compartido */}
                  <div className="px-5 py-4 border-b border-slate-100 space-y-1.5">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                      Diagnóstico del taller
                    </p>
                    <p className="text-sm text-slate-900">{order.technicalDiagnosis}</p>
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
                        {rec.usageReading.toLocaleString('es-EC')}{' '}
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
                        Repuestos instalados y garantía
                      </p>
                      <ul className="space-y-1">
                        {rec.installedParts.map((part, idx) => (
                          <li
                            key={`${rec.id}-part-${idx}`}
                            className="text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2"
                          >
                            <span>{part.description}</span>
                            <span className="text-slate-500">
                              {part.origin ? PART_ORIGIN_META[part.origin].shortLabel : 'Repuesto'}{' '}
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