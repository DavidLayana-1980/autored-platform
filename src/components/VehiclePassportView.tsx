'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Check,
  Copy,
  ExternalLink,
  Gauge,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import { PART_ORIGIN_META } from '@/data/presets';
import { isValidUuid } from '@/lib/workshopApi';
import {
  HistoricalPassportEntry,
  PartOrigin,
  WorkOrder,
  WorkshopProfile,
} from '@/types/autored';
import {
  buildPassportMessage,
  buildWhatsAppUrl,
  formatNumberEc,
  getAppBaseUrl,
} from '@/utils/whatsapp';

interface VehiclePassportViewProps {
  order: WorkOrder;
  profile: WorkshopProfile;
  historyEntries?: HistoricalPassportEntry[];
  onBack: () => void;
}

interface LivePassportSnapshot {
  verificationCode?: string;
  odometerAudit?: {
    status: 'CONSISTENT' | 'INCONSISTENCY_DETECTED' | 'SINGLE_READING' | 'NO_READINGS';
    readingsCount: number;
    firstReading: number | null;
    latestReading: number | null;
    unit: 'KM' | 'ENGINE_HOURS' | 'NONE';
    inconsistencyDetail: string | null;
  };
  entries: Array<{
    id: string;
    orderNumber?: string;
    date: string;
    workshopName: string;
    workshopCity: string;
    workshopVerified?: boolean;
    usageReading: number;
    usageUnit: 'KM' | 'ENGINE_HOURS' | 'NONE';
    technicalDiagnosis: string;
    customerComplaint: string;
    approvedServices?: Array<{
      lineType: 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE';
      description: string;
      origin: PartOrigin | null;
      warrantyMonths: number;
    }>;
  }>;
}

function formatDateEc(iso?: string | null): string {
  if (!iso) return 'Hoy';
  const [y, m, d] = iso.slice(0, 10).split('-');
  if (!y || !m || !d) return iso.slice(0, 10);
  const months = [
    'ene',
    'feb',
    'mar',
    'abr',
    'may',
    'jun',
    'jul',
    'ago',
    'sep',
    'oct',
    'nov',
    'dic',
  ];
  const monthLabel = months[Math.max(0, Math.min(11, Number(m) - 1))] ?? m;
  return `${Number(d)} ${monthLabel} ${y}`;
}

export const VehiclePassportView: React.FC<VehiclePassportViewProps> = ({
  order,
  profile,
  historyEntries = [],
  onBack,
}) => {
  const [copied, setCopied] = useState(false);
  const [liveSnapshot, setLiveSnapshot] = useState<LivePassportSnapshot | null>(null);
  const [loadingLive, setLoadingLive] = useState(false);

  const passportToken = order.asset.passportToken;
  const hasRealToken = isValidUuid(passportToken);

  useEffect(() => {
    if (!hasRealToken || !passportToken) return;
    let cancelled = false;

    const loadLivePassport = async () => {
      setLoadingLive(true);
      try {
        const res = await fetch(`/api/public/passport/${encodeURIComponent(passportToken)}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = (await res.json()) as LivePassportSnapshot;
        if (!cancelled) setLiveSnapshot(json);
      } catch {
        // Mantener vista previa local si no hay señal
      } finally {
        if (!cancelled) setLoadingLive(false);
      }
    };

    void loadLivePassport();
    return () => {
      cancelled = true;
    };
  }, [hasRealToken, passportToken]);

  const fallbackHistory = order.asset.plateNormalized
    ? historyEntries.filter((h) => h.plateNormalized === order.asset.plateNormalized)
    : [];

  const shareMessage = buildPassportMessage(order, profile.tradeName || 'AutoRed');
  const whatsappUrl = buildWhatsAppUrl(order.customer.whatsappPhone, shareMessage);
  const publicPassportHref = hasRealToken ? `${getAppBaseUrl()}/p/${passportToken}` : null;

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(shareMessage).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const approvedLines = order.commercialLines.filter((l) => l.approvalState === 'APPROVED');
  const otherDbEntries = (liveSnapshot?.entries ?? []).filter(
    (entry) => entry.orderNumber !== order.orderNumber
  );

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-4 border-b border-slate-200">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver a la orden
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {publicPassportHref && (
            <a
              href={publicPassportHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-1.5"
            >
              <ExternalLink className="w-4 h-4" />
              Ver enlace público
            </a>
          )}
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 flex items-center gap-1.5"
          >
            <MessageCircle className="w-4 h-4" />
            Enviar por WhatsApp
          </a>
          <button
            type="button"
            onClick={handleCopyLink}
            className="min-h-[44px] px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copiado' : 'Copiar mensaje'}
          </button>
        </div>
      </div>

      {/* Tarjeta principal del vehículo */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-700">
              <ShieldCheck className="w-4 h-4" />
              <span>Pasaporte Técnico Verificado (Capa 1)</span>
              {liveSnapshot?.verificationCode && (
                <span className="font-mono text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                  {liveSnapshot.verificationCode}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 mt-1">
              {order.asset.plateDisplay
                ? `${order.asset.plateDisplay} · ${order.asset.brand} ${order.asset.model}`
                : `${order.asset.brand} ${order.asset.model}`}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              {order.asset.year ? `Año ${order.asset.year}` : ''}
              {order.asset.fuelType ? ` · ${order.asset.fuelType}` : ''}
              {order.asset.vin ? ` · Chasis/VIN ${order.asset.vin}` : ''}
            </p>
          </div>
          {order.usageReading && (
            <div className="text-right shrink-0">
              <p className="text-[11px] text-slate-500">Lectura actual</p>
              <p className="text-lg font-mono font-bold text-slate-900 tabular-nums">
                {formatNumberEc(order.usageReading)}{' '}
                {order.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}
              </p>
            </div>
          )}
        </div>

        {/* Estado de auditoría de odómetro desde PostgreSQL */}
        {liveSnapshot?.odometerAudit && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-start gap-2 ${
              liveSnapshot.odometerAudit.status === 'INCONSISTENCY_DETECTED'
                ? 'bg-red-50 border-red-200 text-red-900'
                : liveSnapshot.odometerAudit.status === 'CONSISTENT'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            {liveSnapshot.odometerAudit.status === 'INCONSISTENCY_DETECTED' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
            ) : (
              <Gauge className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            )}
            <span>
              {liveSnapshot.odometerAudit.status === 'CONSISTENT'
                ? `Odómetro consistente en ${liveSnapshot.odometerAudit.readingsCount} visitas registradas.`
                : liveSnapshot.odometerAudit.status === 'INCONSISTENCY_DETECTED'
                  ? liveSnapshot.odometerAudit.inconsistencyDetail
                  : 'Primera lectura registrada; a partir de la 2.ª visita se activa el sello de consistencia de odómetro.'}
            </span>
          </div>
        )}

        <p className="text-xs text-slate-500 pt-3 border-t border-slate-100">
          Historial técnico cronológico sellado por talleres en AutoRed. Protegido: no expone
          precios, márgenes ni datos privados de propietarios anteriores.
        </p>
      </div>

      {/* Orden actual */}
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-900">
              {profile.tradeName || 'Mi Taller'} · {profile.city || 'Ecuador'} ·{' '}
              <span className="font-mono text-slate-500">{order.orderNumber}</span>
            </span>
            <span className="font-mono tabular-nums">
              {formatDateEc(order.updatedAt || order.createdAt)}
              {order.usageReading
                ? ` · ${formatNumberEc(order.usageReading)} ${order.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}`
                : ''}
            </span>
          </div>
          <p className="text-sm text-slate-800 leading-relaxed">
            {order.technical.technicalDiagnosis ||
              order.technical.customerComplaint ||
              'Sin diagnóstico registrado todavía.'}
          </p>
          {approvedLines.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">
                Trabajos y repuestos aprobados (sin montos)
              </p>
              {approvedLines.map((l) => (
                <div
                  key={l.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
                >
                  <span>{l.description}</span>
                  <span className="text-slate-500">
                    {l.lineType === 'LABOR'
                      ? 'Mano de obra'
                      : l.partOrigin
                        ? PART_ORIGIN_META[l.partOrigin].shortLabel
                        : 'Servicio'}{' '}
                    · {l.warrantyMonths > 0 ? `Garantía ${l.warrantyMonths}m` : 'Sin garantía'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Historial real previo desde PostgreSQL */}
        {loadingLive && (
          <p className="text-xs text-slate-500 text-center py-2">
            Consultando visitas anteriores de esta placa en la red AutoRed...
          </p>
        )}

        {otherDbEntries.map((entry) => (
          <div
            key={entry.id}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                {entry.workshopName} · {entry.workshopCity}
                {entry.workshopVerified && <BadgeCheck className="w-3.5 h-3.5 text-blue-700" />}
              </span>
              <span className="font-mono tabular-nums">
                {formatDateEc(entry.date)}
                {entry.usageReading > 0
                  ? ` · ${formatNumberEc(entry.usageReading)} ${entry.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}`
                  : ''}
              </span>
            </div>
            <p className="text-sm text-slate-800 leading-relaxed">
              {entry.technicalDiagnosis || entry.customerComplaint}
            </p>
            {entry.approvedServices && entry.approvedServices.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-1">
                {entry.approvedServices.map((item, idx) => (
                  <div
                    key={`${entry.id}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
                  >
                    <span>{item.description}</span>
                    <span className="text-slate-500">
                      {item.lineType === 'LABOR'
                        ? 'Mano de obra'
                        : item.origin
                          ? PART_ORIGIN_META[item.origin].shortLabel
                          : 'Servicio'}{' '}
                      · {item.warrantyMonths > 0 ? `Garantía ${item.warrantyMonths}m` : 'Sin garantía'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        {!hasRealToken &&
          fallbackHistory.map((entry) => (
            <div
              key={entry.id}
              className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-900">
                  {entry.workshopName} · {entry.workshopCity}
                </span>
                <span className="font-mono tabular-nums">
                  {entry.date} · {formatNumberEc(entry.usageReading)}{' '}
                  {entry.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}
                </span>
              </div>
              <p className="text-sm text-slate-800 leading-relaxed">{entry.summary}</p>
            </div>
          ))}
      </div>
    </div>
  );
};