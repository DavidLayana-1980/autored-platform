'use client';

import React, { useState } from 'react';
import { ArrowLeft, Check, Copy, ShieldCheck } from 'lucide-react';
import { PART_ORIGIN_META } from '@/data/presets';
import {
  HistoricalPassportEntry,
  WorkOrder,
  WorkshopProfile,
} from '@/types/autored';
import { buildPassportMessage } from '@/utils/whatsapp';

interface VehiclePassportViewProps {
  order: WorkOrder;
  profile: WorkshopProfile;
  historyEntries: HistoricalPassportEntry[];
  onBack: () => void;
}

export const VehiclePassportView: React.FC<VehiclePassportViewProps> = ({
  order,
  profile,
  historyEntries,
  onBack,
}) => {
  const [copied, setCopied] = useState(false);

  const matchingHistory = order.asset.plateNormalized
    ? historyEntries.filter((h) => h.plateNormalized === order.asset.plateNormalized)
    : [];

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(buildPassportMessage(order, profile.tradeName)).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver a la orden
        </button>
        <button
          type="button"
          onClick={handleCopyLink}
          className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          {copied ? 'Enlace WhatsApp copiado' : 'Compartir Pasaporte'}
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
              <ShieldCheck className="w-4 h-4" />
              <span>Pasaporte Técnico Verificado</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">
              {order.asset.plateDisplay
                ? `${order.asset.plateDisplay} · ${order.asset.brand} ${order.asset.model}`
                : `${order.asset.brand} ${order.asset.model}`}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              {order.asset.year ? `Año ${order.asset.year}` : ''}
              {order.asset.fuelType ? ` · ${order.asset.fuelType}` : ''}
              {order.asset.vin ? ` · VIN ${order.asset.vin}` : ''}
            </p>
          </div>
          {order.usageReading && (
            <div className="text-right shrink-0">
              <p className="text-[11px] text-slate-500">Última lectura</p>
              <p className="text-lg font-mono font-bold text-slate-900 tabular-nums">
                {order.usageReading.toLocaleString('es-EC')}{' '}
                {order.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}
              </p>
            </div>
          )}
        </div>

        <p className="text-xs text-slate-500 pt-3 border-t border-slate-100">
          Historial técnico cronológico sellado por talleres en AutoRed. Protegido: no expone precios, márgenes ni datos privados de propietarios anteriores.
        </p>
      </div>

      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-900">
              {profile.tradeName} · {profile.city}
            </span>
            <span className="font-mono tabular-nums">
              16 dic 2026
              {order.usageReading ? ` · ${order.usageReading.toLocaleString('es-EC')} km` : ''}
            </span>
          </div>
          <p className="text-sm text-slate-800 leading-relaxed">
            {order.technical.technicalDiagnosis || order.technical.customerComplaint}
          </p>
          {order.commercialLines.filter((l) => l.approvalState === 'APPROVED').length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">
                Trabajos y repuestos aprobados (sin montos)
              </p>
              {order.commercialLines
                .filter((l) => l.approvalState === 'APPROVED')
                .map((l) => (
                  <div
                    key={l.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
                  >
                    <span>{l.description}</span>
                    <span className="text-slate-500">
                      {l.partOrigin ? PART_ORIGIN_META[l.partOrigin].shortLabel : 'Servicio'} ·{' '}
                      {l.warrantyMonths > 0 ? `Garantía ${l.warrantyMonths}m` : 'Sin garantía'}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>

        {matchingHistory.map((entry) => (
          <div key={entry.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-900">
                {entry.workshopName} · {entry.workshopCity}
              </span>
              <span className="font-mono tabular-nums">
                {entry.date} · {entry.usageReading.toLocaleString('es-EC')}{' '}
                {entry.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}
              </span>
            </div>
            <p className="text-sm text-slate-800 leading-relaxed">{entry.summary}</p>
            <div className="pt-2 border-t border-slate-100 space-y-1">
              {entry.installedParts.map((part, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
                >
                  <span>{part.description}</span>
                  <span className="text-slate-500">
                    {PART_ORIGIN_META[part.origin].shortLabel} · Garantía {part.warrantyMonths}m
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};