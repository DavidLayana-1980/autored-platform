'use client';
/* eslint-disable @next/next/no-img-element */

import React from 'react';
import { ArrowLeft, Check, ShieldCheck, X } from 'lucide-react';
import { PART_ORIGIN_META } from '@/data/presets';
import { ApprovalState, WorkOrder, WorkshopProfile } from '@/types/autored';
import { formatUsd } from '@/utils/whatsapp';

interface ClientApprovalViewProps {
  order: WorkOrder;
  profile: WorkshopProfile;
  onBack: () => void;
  onDecideLine: (lineId: string, state: ApprovalState) => void;
  onOpenPassport: () => void;
}

const CONDITION_LABEL: Record<'GREEN' | 'YELLOW' | 'RED', { text: string; color: string }> = {
  GREEN: { text: 'En buen estado', color: 'text-emerald-700' },
  YELLOW: { text: 'Atención próxima', color: 'text-amber-700' },
  RED: { text: 'Requiere atención urgente', color: 'text-red-700' },
};

export const ClientApprovalView: React.FC<ClientApprovalViewProps> = ({
  order,
  profile,
  onBack,
  onDecideLine,
  onOpenPassport,
}) => {
  const approvedTotal = order.commercialLines
    .filter((l) => l.approvalState === 'APPROVED')
    .reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);

  const pendingCount = order.commercialLines.filter((l) => l.approvalState === 'PENDING').length;

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver a vista del taller
        </button>
        <span className="text-xs font-mono text-slate-500">
          autored.ec/c/{order.clientShareToken}
        </span>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span className="font-semibold text-slate-900">{profile.tradeName}</span>
          <span>
            {profile.city} · Orden {order.orderNumber}
          </span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900">
          Diagnóstico y Presupuesto Interactivo
        </h1>
        <p className="text-sm text-slate-600">
          Hola <strong>{order.customer.fullName}</strong>. Revisa las evidencias de tu{' '}
          <strong>
            {order.asset.plateDisplay
              ? `${order.asset.brand} ${order.asset.model} (${order.asset.plateDisplay})`
              : `${order.asset.brand} ${order.asset.model}`}
          </strong>{' '}
          y aprueba o rechaza cada punto directamente con un toque.
        </p>
        <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500">
          {order.usageReading && (
            <span className="font-mono tabular-nums">
              Lectura: {order.usageReading.toLocaleString('es-EC')}{' '}
              {order.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}
            </span>
          )}
          <button
            type="button"
            onClick={onOpenPassport}
            className="text-blue-700 font-semibold hover:underline flex items-center gap-1"
          >
            <ShieldCheck className="w-4 h-4" />
            Ver Pasaporte Técnico del vehículo
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Hallazgos de Inspección</h2>
        {order.technical.technicalDiagnosis && (
          <p className="text-sm text-slate-700 leading-relaxed">
            {order.technical.technicalDiagnosis}
          </p>
        )}

        {order.technical.photos.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {order.technical.photos.map((photo) => (
              <div key={photo.id} className="border border-slate-200 rounded-xl overflow-hidden">
                <img
                  src={photo.url}
                  alt={photo.caption}
                  referrerPolicy="no-referrer"
                  className="w-full h-44 object-cover"
                />
                <p className="px-3 py-2 text-xs text-slate-700 bg-slate-50">{photo.caption}</p>
              </div>
            ))}
          </div>
        )}

        <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
          {order.technical.inspectionItems.map((item) => {
            const cond = CONDITION_LABEL[item.condition];
            return (
              <div key={item.id} className="py-2.5 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                  {item.note && <p className="text-xs text-slate-500 mt-0.5">{item.note}</p>}
                </div>
                <span className={`text-xs font-semibold shrink-0 ${cond.color}`}>{cond.text}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Detalle de Trabajos y Repuestos</h2>
            <p className="text-xs text-slate-500">
              {pendingCount > 0
                ? `${pendingCount} punto(s) pendiente(s) de tu decisión`
                : 'Todas las líneas tienen tu respuesta registrada'}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-slate-500">Total aprobado</p>
            <p className="text-xl font-mono font-bold text-slate-900 tabular-nums">
              {formatUsd(approvedTotal)}
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {order.commercialLines.map((line) => (
            <div key={line.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">{line.description}</p>
                <p className="text-xs text-slate-500">
                  {line.lineType === 'PART' && line.partOrigin
                    ? PART_ORIGIN_META[line.partOrigin].label
                    : 'Servicio técnico'}
                  {' · '}
                  {line.warrantyMonths > 0
                    ? `Garantía ${line.warrantyMonths} meses`
                    : 'Sin garantía sobre pieza'}
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                <span className="text-base font-mono font-bold text-slate-900 tabular-nums">
                  {formatUsd(line.quantity * line.unitPrice)}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onDecideLine(line.id, 'APPROVED')}
                    className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap ${
                      line.approvalState === 'APPROVED'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-600'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                    Aprobar
                  </button>
                  <button
                    type="button"
                    onClick={() => onDecideLine(line.id, 'REJECTED')}
                    className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap ${
                      line.approvalState === 'REJECTED'
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-white text-slate-600 border-slate-300 hover:border-red-500'
                    }`}
                  >
                    <X className="w-4 h-4" />
                    Omitir
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};