'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  Car,
  Check,
  CheckCircle2,
  MessageCircle,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import { ORDER_STATUS_LABELS, PART_ORIGIN_META } from '@/data/presets';
import type {
  ApprovalState,
  CompressedPhoto,
  PartOrigin,
  TrafficLight,
  UsageUnit,
  WorkOrderStatus,
} from '@/types/autored';
import { buildWhatsAppUrl, formatNumberEc, formatUsd } from '@/utils/whatsapp';

interface PublicClientOrderData {
  orderNumber: string;
  status: string;
  stageName: string | null;
  usageReading: number | null;
  usageUnit: UsageUnit;
  workshop: {
    tradeName: string;
    city: string;
    whatsappPhone: string;
  };
  customerFirstName: string;
  asset: {
    plateDisplay: string | null;
    brand: string;
    model: string;
    year: number | null;
    passportToken: string;
  };
  technical: {
    customerComplaint: string;
    technicalDiagnosis: string;
    dtcCodes: string[];
    photos: CompressedPhoto[];
    inspectionItems: Array<{
      id: string;
      label: string;
      systemGroup: string;
      condition: TrafficLight;
      note: string | null;
    }>;
  };
  lines: Array<{
    id: string;
    lineType: 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE';
    description: string;
    partOrigin: PartOrigin | null;
    warrantyMonths: number;
    quantity: number;
    unitPrice: number;
    approvalState: ApprovalState;
    approvedAt: string | null;
  }>;
}

const CONDITION_STYLE: Record<TrafficLight, { label: string; badge: string }> = {
  GREEN: { label: 'Bien', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  YELLOW: { label: 'Pronto', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  RED: { label: 'Urgente', badge: 'bg-red-50 text-red-800 border-red-200' },
};

export const PublicClientApprovalClient: React.FC = () => {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === 'string' ? params.token : '';

  const [data, setData] = useState<PublicClientOrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingLineId, setSavingLineId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(`/api/public/client/${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || 'No se encontró este enlace de presupuesto.');
        }
        const json = (await res.json()) as PublicClientOrderData;
        if (!cancelled) {
          setData(json);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'No pudimos cargar tu presupuesto.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleDecision = async (lineId: string, approvalState: 'APPROVED' | 'REJECTED') => {
    if (!data || !token) return;
    setSavingLineId(lineId);
    setFeedback(null);

    try {
      const res = await fetch(`/api/public/client/${encodeURIComponent(token)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lineId, approvalState }),
      });
      if (!res.ok) {
        throw new Error('No se pudo guardar tu respuesta. Intenta nuevamente.');
      }

      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          lines: prev.lines.map((l) =>
            l.id === lineId
              ? { ...l, approvalState, approvedAt: new Date().toISOString() }
              : l
          ),
        };
      });
      setFeedback(
        approvalState === 'APPROVED'
          ? 'Ítem aprobado y notificado al taller.'
          : 'Ítem rechazado. No se incluirá en tu trabajo.'
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Error al guardar tu decisión.');
    } finally {
      setSavingLineId(null);
    }
  };

  const totals = useMemo(() => {
    if (!data) return { approved: 0, pending: 0, pendingCount: 0, decidedCount: 0 };
    const approved = data.lines
      .filter((l) => l.approvalState === 'APPROVED')
      .reduce((acc, l) => acc + l.quantity * l.unitPrice, 0);
    const pending = data.lines
      .filter((l) => l.approvalState === 'PENDING')
      .reduce((acc, l) => acc + l.quantity * l.unitPrice, 0);
    const pendingCount = data.lines.filter((l) => l.approvalState === 'PENDING').length;
    const decidedCount = data.lines.filter((l) => l.approvalState !== 'PENDING').length;
    return { approved, pending, pendingCount, decidedCount };
  }, [data]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2">
          <Wrench className="w-6 h-6 text-blue-700 mx-auto animate-pulse" />
          <p className="text-sm font-semibold text-slate-900">Cargando presupuesto del taller...</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-950">Enlace no disponible</h1>
          <p className="text-sm text-slate-600">
            {error ?? 'Este enlace de presupuesto es inválido o ya expiró.'}
          </p>
        </div>
      </div>
    );
  }

  const statusLabel =
    data.stageName ||
    ORDER_STATUS_LABELS[data.status as WorkOrderStatus] ||
    data.status;

  const whatsappReplyUrl = buildWhatsAppUrl(
    data.workshop.whatsappPhone,
    `Hola ${data.workshop.tradeName}, revisé mi presupuesto de la orden ${data.orderNumber} (${data.asset.plateDisplay ?? data.asset.model}). Total aprobado: ${formatUsd(totals.approved)}.`
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-14">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-blue-700">AutoRed · Presupuesto Digital</p>
            <h1 className="text-base sm:text-lg font-bold text-slate-950 truncate">
              {data.workshop.tradeName}
            </h1>
            <p className="text-xs text-slate-500">
              {data.workshop.city} · Orden <span className="font-mono">{data.orderNumber}</span>
            </p>
          </div>
          <Link
            href={`/p/${data.asset.passportToken}`}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-1.5 shrink-0"
          >
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            Pasaporte
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-6 space-y-5">
        {/* Resumen del vehículo */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500">Hola, {data.customerFirstName}</p>
              <h2 className="text-xl font-bold text-slate-950 mt-0.5">
                {data.asset.plateDisplay ? `${data.asset.plateDisplay} · ` : ''}
                {data.asset.brand} {data.asset.model} {data.asset.year ?? ''}
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Estado actual: <strong className="text-slate-900">{statusLabel}</strong>
                {data.usageReading
                  ? ` · ${formatNumberEc(data.usageReading)} ${data.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}`
                  : ''}
              </p>
            </div>
            <div className="bg-slate-950 text-white rounded-xl px-4 py-3 text-right">
              <p className="text-[11px] text-slate-300">Aprobado por ti</p>
              <p className="text-xl font-mono font-bold tabular-nums">
                {formatUsd(totals.approved)}
              </p>
              {totals.pendingCount > 0 && (
                <p className="text-[11px] text-amber-300 mt-0.5">
                  {totals.pendingCount} pendiente{totals.pendingCount > 1 ? 's' : ''} (
                  {formatUsd(totals.pending)})
                </p>
              )}
            </div>
          </div>

          {data.technical.customerComplaint && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-sm">
              <p className="text-xs font-semibold text-slate-600 mb-0.5">Motivo de ingreso</p>
              <p className="text-slate-800">{data.technical.customerComplaint}</p>
            </div>
          )}

          {data.technical.technicalDiagnosis && (
            <div className="bg-blue-50/50 border border-blue-200 rounded-xl p-3.5 text-sm">
              <p className="text-xs font-semibold text-blue-900 mb-0.5">Diagnóstico del taller</p>
              <p className="text-slate-900">{data.technical.technicalDiagnosis}</p>
              {data.technical.dtcCodes.length > 0 && (
                <p className="text-xs text-slate-600 mt-1.5">
                  Códigos OBD2:{' '}
                  <strong className="font-mono text-red-700">
                    {data.technical.dtcCodes.join(' · ')}
                  </strong>
                </p>
              )}
            </div>
          )}
        </section>

        {/* Fotos de evidencia */}
        {data.technical.photos.length > 0 && (
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-950">Evidencia fotográfica</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {data.technical.photos.map((photo) => (
                <div
                  key={photo.id}
                  className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50"
                >
                  <img
                    src={photo.url}
                    alt={photo.caption}
                    referrerPolicy="no-referrer"
                    className="w-full h-44 object-cover"
                  />
                  <p className="px-3 py-2 text-xs font-medium text-slate-700">{photo.caption}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Inspección semáforo */}
        {data.technical.inspectionItems.length > 0 && (
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-950">Puntos revisados en inspección</h3>
            <div className="divide-y divide-slate-100">
              {data.technical.inspectionItems.map((item) => {
                const style = CONDITION_STYLE[item.condition];
                return (
                  <div
                    key={item.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-900">{item.label}</p>
                      {item.note && <p className="text-xs text-slate-500">{item.note}</p>}
                    </div>
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-md border shrink-0 ${style.badge}`}
                    >
                      {style.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Aprobación línea por línea */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-base font-bold text-slate-950">
              Detalle del presupuesto (aprueba con 1 toque)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Solo se ejecutará y cobrará lo que apruebes expresamente.
            </p>
          </div>

          {feedback && (
            <div className="mx-5 mt-4 px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="divide-y divide-slate-100">
            {data.lines.map((line) => {
              const subtotal = line.quantity * line.unitPrice;
              const isSaving = savingLineId === line.id;
              return (
                <div key={line.id} className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-slate-950">{line.description}</p>
                      <p className="text-xs text-slate-500">
                        {line.lineType === 'LABOR'
                          ? 'Mano de obra'
                          : line.lineType === 'SUBCONTRACT_RESALE'
                            ? 'Servicio especializado'
                            : line.partOrigin
                              ? PART_ORIGIN_META[line.partOrigin].label
                              : 'Repuesto'}
                        {' · '}
                        {line.warrantyMonths > 0
                          ? `Garantía ${line.warrantyMonths} meses`
                          : 'Sin garantía en pieza'}
                        {line.quantity > 1 ? ` · Cant. ${line.quantity}` : ''}
                      </p>
                    </div>
                    <p className="text-base font-mono font-bold text-slate-950 tabular-nums shrink-0">
                      {formatUsd(subtotal)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        line.approvalState === 'APPROVED'
                          ? 'text-emerald-700'
                          : line.approvalState === 'REJECTED'
                            ? 'text-red-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {line.approvalState === 'APPROVED'
                        ? 'Aprobado por ti'
                        : line.approvalState === 'REJECTED'
                          ? 'Rechazado'
                          : 'Esperando tu confirmación'}
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleDecision(line.id, 'REJECTED')}
                        className={`min-h-[42px] px-3.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                          line.approvalState === 'REJECTED'
                            ? 'bg-red-600 text-white border-red-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-red-50 hover:text-red-700'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                        No ahora
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleDecision(line.id, 'APPROVED')}
                        className={`min-h-[42px] px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                          line.approvalState === 'APPROVED'
                            ? 'bg-emerald-700 text-white'
                            : 'bg-slate-900 text-white hover:bg-emerald-700'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {line.approvalState === 'APPROVED' ? 'Aprobado' : 'Aprobar'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500">¿Tienes alguna duda sobre un ítem?</p>
              <p className="text-xs font-medium text-slate-800">
                Puedes escribir directo a {data.workshop.tradeName}.
              </p>
            </div>
            <a
              href={whatsappReplyUrl}
              target="_blank"
              rel="noreferrer"
              className="min-h-[44px] px-4 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              Confirmar por WhatsApp
            </a>
          </div>
        </section>

        {/* Bloque final no invasivo — Loop viral B2B -> B2C */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Car className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-950">
                Guarda tus garantías y alertas RTV gratis en AutoRed Garage
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                Lleva el historial verificado de tus vehículos, calendario de matriculación Ecuador
                y tus gastos privados en un solo lugar.
              </p>
            </div>
          </div>
          <Link
            href="/garage"
            className="min-h-[42px] px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 flex items-center justify-center whitespace-nowrap shrink-0"
          >
            {totals.decidedCount > 0 ? 'Guardar en mi Garage' : 'Abrir AutoRed Garage'}
          </Link>
        </section>
      </main>
    </div>
  );
};