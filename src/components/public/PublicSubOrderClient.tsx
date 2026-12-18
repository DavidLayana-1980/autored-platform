'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  EyeOff,
  MessageCircle,
  Send,
  Wrench,
} from 'lucide-react';
import type { CompressedPhoto, SubOrderStatus } from '@/types/autored';
import { compressWorkshopImage } from '@/utils/imageCompression';
import { buildWhatsAppUrl, formatUsd } from '@/utils/whatsapp';

interface PublicSubOrderData {
  id: string;
  orderNumber: string;
  originWorkshop: {
    tradeName: string;
    city: string;
    whatsappPhone: string;
  };
  partnerName: string;
  hideCustomerIdentity: boolean;
  componentDescription: string;
  technicalBrief: string;
  originPhotos: CompressedPhoto[];
  partnerReport: string;
  partnerPhotos: CompressedPhoto[];
  partnerCost: number | null;
  status: SubOrderStatus;
  vehicleReference: {
    brand: string;
    model: string;
    year: number | null;
    fuelType: string | null;
    plateDisplay: string | null;
  };
}

const SUB_STATUS_LABELS: Record<SubOrderStatus, string> = {
  SENT: 'Recibida (pendiente de aceptar)',
  IN_PROGRESS: 'En proceso en especialista',
  READY: 'Trabajo listo para retiro',
  SETTLED: 'Liquidada',
};

export const PublicSubOrderClient: React.FC = () => {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === 'string' ? params.token : '';

  const [data, setData] = useState<PublicSubOrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [partnerReport, setPartnerReport] = useState('');
  const [partnerCostInput, setPartnerCostInput] = useState('');
  const [partnerPhotos, setPartnerPhotos] = useState<CompressedPhoto[]>([]);
  const [status, setStatus] = useState<SubOrderStatus>('SENT');
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(`/api/public/sub/${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || 'Suborden no encontrada.');
        }
        const json = (await res.json()) as PublicSubOrderData;
        if (!cancelled) {
          setData(json);
          setPartnerReport(json.partnerReport ?? '');
          setPartnerCostInput(json.partnerCost !== null ? String(json.partnerCost) : '');
          setPartnerPhotos(json.partnerPhotos ?? []);
          setStatus(json.status);
          if (json.status !== 'SENT') {
            setHasSubmitted(true);
          }
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'No pudimos cargar la suborden.');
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

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressWorkshopImage(
        file,
        'Evidencia especialista',
        1280,
        0.76,
        { guestToken: token }
      );
      setPartnerPhotos((prev) => [...prev, compressed]);
    } finally {
      setCompressing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const persistSubOrder = async (nextStatus: SubOrderStatus, messageOnSuccess: string) => {
    if (!token) return;
    setSaving(true);
    setFeedback(null);

    const parsedCost =
      partnerCostInput.trim() !== '' && Number.isFinite(Number(partnerCostInput))
        ? Math.max(0, Number(partnerCostInput))
        : null;

    try {
      const res = await fetch(`/api/public/sub/${encodeURIComponent(token)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          partnerReport: partnerReport.trim(),
          partnerCost: parsedCost,
          partnerPhotos,
        }),
      });

      if (!res.ok) {
        throw new Error('No se pudo guardar tu respuesta. Intenta nuevamente.');
      }

      setStatus(nextStatus);
      setData((prev) =>
        prev
          ? {
              ...prev,
              status: nextStatus,
              partnerReport: partnerReport.trim(),
              partnerCost: parsedCost,
              partnerPhotos,
            }
          : prev
      );
      setHasSubmitted(true);
      setFeedback(messageOnSuccess);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Error al actualizar la suborden.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetStatus: SubOrderStatus = status === 'SENT' ? 'IN_PROGRESS' : status;
    await persistSubOrder(
      targetStatus,
      'Reporte y costo inter-taller enviados de forma privada al taller origen.'
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2">
          <Wrench className="w-6 h-6 text-blue-700 mx-auto animate-pulse" />
          <p className="text-sm font-semibold text-slate-900">Cargando suborden técnica...</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-950">Guest Link no disponible</h1>
          <p className="text-sm text-slate-600">
            {error ?? 'Este enlace de suborden es inválido o ya expiró.'}
          </p>
        </div>
      </div>
    );
  }

  const parsedCostPreview =
    partnerCostInput.trim() !== '' && Number.isFinite(Number(partnerCostInput))
      ? Number(partnerCostInput)
      : data.partnerCost;

  const whatsappOriginUrl = buildWhatsAppUrl(
    data.originWorkshop.whatsappPhone,
    `Hola ${data.originWorkshop.tradeName}, soy ${data.partnerName}. Actualicé la suborden de ${data.componentDescription} (${data.orderNumber}). Estado: ${SUB_STATUS_LABELS[status]}.${parsedCostPreview !== null ? ` Costo inter-taller: ${formatUsd(parsedCostPreview)}.` : ''}`
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-14">
      <header className="bg-slate-950 text-white">
        <div className="max-w-3xl mx-auto px-4 py-5 space-y-1">
          <p className="text-xs font-semibold text-blue-300">
            AutoRed · Guest Link Especialista (Capa 2B privada)
          </p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {data.componentDescription}
          </h1>
          <p className="text-xs text-slate-300">
            Derivado por <strong>{data.originWorkshop.tradeName}</strong> ({data.originWorkshop.city}
            ) · Ref. <span className="font-mono">{data.orderNumber}</span>
          </p>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-6 space-y-5">
        {/* Ficha técnica recibida */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500">Para: {data.partnerName}</p>
              <h2 className="text-base font-bold text-slate-950 mt-0.5">
                {data.vehicleReference.brand} {data.vehicleReference.model}{' '}
                {data.vehicleReference.year ?? ''}
                {data.vehicleReference.fuelType ? ` · ${data.vehicleReference.fuelType}` : ''}
              </h2>
              {data.vehicleReference.plateDisplay && (
                <p className="text-xs font-mono font-semibold text-slate-700 mt-0.5">
                  Placa: {data.vehicleReference.plateDisplay}
                </p>
              )}
            </div>
            <span className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-900 text-xs font-semibold">
              {SUB_STATUS_LABELS[status]}
            </span>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-sm">
            <p className="text-xs font-semibold text-slate-600 mb-1">Instrucción técnica</p>
            <p className="text-slate-900">{data.technicalBrief}</p>
          </div>

          {data.hideCustomerIdentity && (
            <div className="flex items-center gap-2 text-xs text-blue-800 bg-blue-50/70 border border-blue-200 rounded-lg px-3 py-2">
              <EyeOff className="w-4 h-4 shrink-0" />
              <span>
                Privacidad bidireccional activa: el cliente final permanece oculto y tu costo
                inter-taller es visible únicamente para {data.originWorkshop.tradeName}.
              </span>
            </div>
          )}

          {data.originPhotos.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-600">Fotos enviadas por el taller</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.originPhotos.map((photo) => (
                  <div
                    key={photo.id}
                    className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50"
                  >
                    <img
                      src={photo.url}
                      alt={photo.caption}
                      referrerPolicy="no-referrer"
                      className="w-full h-40 object-cover"
                    />
                    <p className="px-3 py-1.5 text-xs text-slate-700">{photo.caption}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Respuesta del especialista (sin login) */}
        <form
          onSubmit={handleSubmitForm}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
        >
          <div>
            <h3 className="text-base font-bold text-slate-950">
              Tu respuesta técnica y costo inter-taller
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Responde directo sin crear cuenta. El costo inter-taller nunca se muestra al cliente
              final.
            </p>
          </div>

          {feedback && (
            <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Costo inter-taller (USD)
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={partnerCostInput}
                onChange={(e) => setPartnerCostInput(e.target.value)}
                placeholder="Ej. 45.00"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Estado del trabajo
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SubOrderStatus)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="SENT">Recibida</option>
                <option value="IN_PROGRESS">Aceptada / En proceso</option>
                <option value="READY">Terminada — Lista para retiro</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reporte técnico / hallazgos / medidas
            </label>
            <textarea
              rows={3}
              value={partnerReport}
              onChange={(e) => setPartnerReport(e.target.value)}
              placeholder="Ej. Discos rectificados dentro de espesor mínimo de fábrica; sin alabeo..."
              className="w-full p-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700">Fotos de respaldo (opcional)</p>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={compressing}
                className="min-h-[38px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-1.5"
              >
                <Camera className="w-4 h-4" />
                {compressing ? 'Subiendo foto...' : 'Adjuntar foto'}
              </button>
            </div>

            {partnerPhotos.length > 0 && (
              <div className="grid grid-cols-2 gap-2.5">
                {partnerPhotos.map((photo) => (
                  <div
                    key={photo.id}
                    className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50"
                  >
                    <img
                      src={photo.url}
                      alt={photo.caption}
                      referrerPolicy="no-referrer"
                      className="w-full h-32 object-cover"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            {status === 'SENT' && (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void persistSubOrder(
                    'IN_PROGRESS',
                    'Suborden aceptada y notificada al taller origen.'
                  )
                }
                className="min-h-[44px] px-4 rounded-lg border border-blue-700 text-blue-800 bg-blue-50 text-sm font-semibold hover:bg-blue-100 flex-1"
              >
                Aceptar trabajo ahora
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 rounded-lg bg-slate-950 text-white text-sm font-semibold hover:bg-slate-800 flex items-center justify-center gap-2 flex-1"
            >
              <Send className="w-4 h-4" />
              {saving ? 'Guardando...' : 'Enviar reporte al taller'}
            </button>
          </div>

          <div className="pt-3 border-t border-slate-100 flex justify-end">
            <a
              href={whatsappOriginUrl}
              target="_blank"
              rel="noreferrer"
              className="min-h-[40px] px-4 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-1.5"
            >
              <MessageCircle className="w-4 h-4" />
              Avisar por WhatsApp a {data.originWorkshop.tradeName}
            </a>
          </div>
        </form>

        {/* Bloque final no invasivo — Loop viral B2B -> B2B (solo tras responder o aceptar) */}
        {hasSubmitted && (
          <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-950">
                  Recibe más derivaciones de talleres en tu ciudad
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Crea gratis el perfil verificado de <strong>{data.partnerName}</strong> en
                  AutoRed para aparecer en el directorio inter-taller y gestionar tus propias
                  órdenes.
                </p>
              </div>
            </div>
            <Link
              href={`/login?invite=specialist&name=${encodeURIComponent(data.partnerName)}`}
              className="min-h-[42px] px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 flex items-center justify-center whitespace-nowrap shrink-0"
            >
              Crear perfil gratis
            </Link>
          </section>
        )}
      </main>
    </div>
  );
};