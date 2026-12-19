'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  BadgeCheck,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  Copy,
  Gauge,
  MapPin,
  Printer,
  Share2,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import { PART_ORIGIN_META } from '@/data/presets';
import type { CompressedPhoto, PartOrigin, TrafficLight } from '@/types/autored';
import { buildWhatsAppUrl, formatNumberEc, getAppBaseUrl } from '@/utils/whatsapp';

interface ApprovedServiceItem {
  lineType: 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE';
  description: string;
  origin: PartOrigin | null;
  warrantyMonths: number;
}

interface InspectionSummary {
  total: number;
  okCount: number;
  attentionCount: number;
  urgentCount: number;
  flaggedItems: Array<{
    label: string;
    systemGroup: string;
    condition: TrafficLight;
    note: string | null;
  }>;
}

interface OdometerAudit {
  status: 'CONSISTENT' | 'INCONSISTENCY_DETECTED' | 'SINGLE_READING' | 'NO_READINGS';
  readingsCount: number;
  firstReading: number | null;
  latestReading: number | null;
  unit: 'KM' | 'ENGINE_HOURS' | 'NONE';
  inconsistencyDetail: string | null;
}

interface ActiveWarranty {
  description: string;
  lineType: 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE';
  origin: PartOrigin | null;
  warrantyMonths: number;
  workshopName: string;
  issuedDate: string;
  expiresOn: string;
}

interface PublicPassportEntry {
  id: string;
  orderNumber: string;
  date: string;
  isSealed: boolean;
  orderStatus: string;
  workshopName: string;
  workshopCity: string;
  workshopSector: string | null;
  workshopVerified: boolean;
  usageReading: number;
  usageUnit: 'KM' | 'ENGINE_HOURS' | 'NONE';
  customerComplaint: string;
  technicalDiagnosis: string;
  dtcCodes: string[];
  photos: CompressedPhoto[];
  inspectionSummary: InspectionSummary | null;
  approvedServices: ApprovedServiceItem[];
  installedParts: Array<{
    description: string;
    origin: PartOrigin;
    warrantyMonths: number;
  }>;
}

interface PublicPassportData {
  generatedAt: string;
  verificationCode: string;
  asset: {
    id: string;
    assetType: string;
    plateDisplay: string | null;
    vinMasked: string | null;
    brand: string;
    model: string;
    year: number | null;
    fuelType: string | null;
    color: string | null;
    passportToken: string;
  };
  summary: {
    totalVisits: number;
    sealedVisits: number;
    distinctWorkshops: number;
    verifiedWorkshops: number;
    activeWarrantiesCount: number;
  };
  odometerAudit: OdometerAudit;
  activeWarranties: ActiveWarranty[];
  entries: PublicPassportEntry[];
}

function formatDateEc(iso?: string | null): string {
  if (!iso) return '—';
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

export const PublicPassportClient: React.FC = () => {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === 'string' ? params.token : '';

  const [data, setData] = useState<PublicPassportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [zoomPhoto, setZoomPhoto] = useState<CompressedPhoto | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;

    const load = async () => {
      try {
        const res = await fetch(`/api/public/passport/${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || 'Pasaporte técnico no encontrado.');
        }
        const json = (await res.json()) as PublicPassportData;
        if (active) setData(json);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Error al cargar el pasaporte.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl px-6 py-5 text-center space-y-2">
          <div className="w-9 h-9 rounded-xl bg-slate-950 text-white font-bold text-sm flex items-center justify-center mx-auto">
            AR
          </div>
          <p className="text-sm font-semibold text-slate-800">
            Consultando Pasaporte Técnico en AutoRed...
          </p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-950">Pasaporte no disponible</h1>
          <p className="text-sm text-slate-600">
            {error ?? 'No encontramos un historial técnico asociado a este enlace.'}
          </p>
        </div>
      </div>
    );
  }

  const publicUrl = `${getAppBaseUrl()}/p/${data.asset.passportToken}`;
  const unitLabel = data.odometerAudit.unit === 'ENGINE_HOURS' ? 'hrs' : 'km';

  const handleCopyPublicUrl = () => {
    navigator.clipboard?.writeText(publicUrl).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const whatsappShareUrl = buildWhatsAppUrl(
    null,
    [
      `Te comparto el Pasaporte Técnico Verificado en AutoRed de este vehículo:`,
      `${data.asset.plateDisplay ? `${data.asset.plateDisplay} · ` : ''}${data.asset.brand} ${data.asset.model} ${data.asset.year ?? ''}`.trim(),
      `Código de verificación: ${data.verificationCode}`,
      publicUrl,
    ].join('\n')
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-14 print:bg-white print:pb-0">
      {/* Cabecera verificada */}
      <header className="bg-slate-950 text-white print:bg-white print:text-slate-950 print:border-b print:border-slate-300">
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-300 print:text-blue-800">
              <ShieldCheck className="w-4 h-4" />
              <span>AutoRed Ecuador · Pasaporte Técnico para Compraventa (Capa 1)</span>
            </div>
            <span className="text-[11px] font-mono bg-white/10 text-slate-200 px-2.5 py-1 rounded-md print:bg-slate-100 print:text-slate-800">
              Cód. {data.verificationCode} · Emitido {formatDateEc(data.generatedAt)}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {data.asset.plateDisplay ? `${data.asset.plateDisplay} · ` : ''}
            {data.asset.brand} {data.asset.model} {data.asset.year ?? ''}
          </h1>

          <p className="text-xs text-slate-300 print:text-slate-600">
            {data.asset.fuelType ?? 'Combustible no registrado'}
            {data.asset.color ? ` · Color ${data.asset.color}` : ''}
            {data.asset.vinMasked ? ` · Chasis/VIN ${data.asset.vinMasked}` : ''} · Historial
            técnico transparente sin precios ni datos personales del propietario.
          </p>

          {/* Barra de acciones para compraventa */}
          <div className="flex flex-wrap items-center gap-2 pt-1 print:hidden">
            <button
              type="button"
              onClick={handleCopyPublicUrl}
              className="min-h-[40px] px-3.5 rounded-lg bg-white text-slate-950 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? 'Enlace copiado' : 'Copiar enlace'}
            </button>
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-3.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 inline-flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" />
              Compartir por WhatsApp
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[40px] px-3.5 rounded-lg border border-white/25 text-white text-xs font-semibold hover:bg-white/10 inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir / Guardar PDF
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-6 space-y-5">
        {/* Resumen Ejecutivo de Confianza para Compraventa */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Auditoría de Odómetro */}
          <div
            className={`rounded-2xl border p-4 space-y-1.5 ${
              data.odometerAudit.status === 'INCONSISTENCY_DETECTED'
                ? 'bg-red-50 border-red-200'
                : data.odometerAudit.status === 'CONSISTENT'
                  ? 'bg-emerald-50/80 border-emerald-200'
                  : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Gauge
                className={`w-4 h-4 ${
                  data.odometerAudit.status === 'INCONSISTENCY_DETECTED'
                    ? 'text-red-700'
                    : data.odometerAudit.status === 'CONSISTENT'
                      ? 'text-emerald-700'
                      : 'text-slate-600'
                }`}
              />
              <span
                className={
                  data.odometerAudit.status === 'INCONSISTENCY_DETECTED'
                    ? 'text-red-900'
                    : data.odometerAudit.status === 'CONSISTENT'
                      ? 'text-emerald-900'
                      : 'text-slate-800'
                }
              >
                {data.odometerAudit.status === 'CONSISTENT'
                  ? 'Odómetro consistente'
                  : data.odometerAudit.status === 'INCONSISTENCY_DETECTED'
                    ? 'Alerta de odómetro'
                    : data.odometerAudit.status === 'SINGLE_READING'
                      ? '1 lectura registrada'
                      : 'Sin lecturas'}
              </span>
            </div>
            {data.odometerAudit.latestReading !== null ? (
              <p className="text-lg font-mono font-bold text-slate-950 tabular-nums">
                {formatNumberEc(data.odometerAudit.latestReading)} {unitLabel}
              </p>
            ) : (
              <p className="text-sm font-semibold text-slate-500">Pendiente</p>
            )}
            <p className="text-[11px] text-slate-600 leading-snug">
              {data.odometerAudit.status === 'CONSISTENT' && data.odometerAudit.firstReading !== null
                ? `${data.odometerAudit.readingsCount} lecturas cronológicas en ascenso desde ${formatNumberEc(data.odometerAudit.firstReading)} ${unitLabel}.`
                : data.odometerAudit.status === 'INCONSISTENCY_DETECTED'
                  ? data.odometerAudit.inconsistencyDetail
                  : 'Se necesitan 2 o más visitas registradas para trazar curva histórica.'}
            </p>
          </div>

          {/* Cobertura de Talleres */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Wrench className="w-4 h-4 text-blue-700" />
              <span>Historial respaldado</span>
            </div>
            <p className="text-lg font-mono font-bold text-slate-950 tabular-nums">
              {data.summary.sealedVisits}{' '}
              <span className="text-xs font-sans font-semibold text-slate-500">
                {data.summary.sealedVisits === 1 ? 'orden sellada' : 'órdenes selladas'}
              </span>
            </p>
            <p className="text-[11px] text-slate-600 leading-snug">
              {data.summary.totalVisits} registro(s) en {data.summary.distinctWorkshops}{' '}
              {data.summary.distinctWorkshops === 1 ? 'taller' : 'talleres'}
              {data.summary.verifiedWorkshops > 0
                ? ` (${data.summary.verifiedWorkshops} verificado${data.summary.verifiedWorkshops > 1 ? 's' : ''}).`
                : '.'}
            </p>
          </div>

          {/* Garantías Vigentes */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <span>Garantías vigentes hoy</span>
            </div>
            <p className="text-lg font-mono font-bold text-emerald-700 tabular-nums">
              {data.summary.activeWarrantiesCount}
            </p>
            <p className="text-[11px] text-slate-600 leading-snug">
              {data.summary.activeWarrantiesCount > 0
                ? 'Repuestos o trabajos con cobertura técnica activa.'
                : 'No registra garantías activas en este momento.'}
            </p>
          </div>
        </section>

        {/* Detalle de Garantías Vigentes */}
        {data.activeWarranties.length > 0 && (
          <section className="bg-white border border-emerald-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-950 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                Garantías técnicas vigentes
              </h2>
              <span className="text-[11px] text-emerald-800 font-semibold">
                Respaldo activo para comprador
              </span>
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {data.activeWarranties.map((w, idx) => (
                <div
                  key={`${w.description}-${w.expiresOn}-${idx}`}
                  className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-950">{w.description}</p>
                    <p className="text-[11px] text-slate-500">
                      {w.workshopName} · {w.origin ? PART_ORIGIN_META[w.origin].shortLabel : 'Servicio'} ·{' '}
                      {w.warrantyMonths} meses
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md">
                    Vence {formatDateEc(w.expiresOn)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Línea de tiempo técnica */}
        {data.entries.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
            <Wrench className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900">
              Aún no hay intervenciones registradas en este pasaporte.
            </p>
            <p className="text-xs text-slate-500">
              Cada mantenimiento realizado en talleres de la red AutoRed aparecerá aquí con fecha,
              kilometraje, inspección y garantías.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {data.entries.map((entry) => {
              const servicesList =
                entry.approvedServices && entry.approvedServices.length > 0
                  ? entry.approvedServices
                  : entry.installedParts.map((p) => ({
                      lineType: 'PART' as const,
                      description: p.description,
                      origin: p.origin,
                      warrantyMonths: p.warrantyMonths,
                    }));

              return (
                <article
                  key={entry.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 break-inside-avoid"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-950">{entry.workshopName}</p>
                        {entry.workshopVerified && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 text-[11px] font-semibold">
                            <BadgeCheck className="w-3.5 h-3.5" />
                            Taller Verificado
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                            entry.isSealed
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {entry.isSealed ? 'Orden sellada' : 'En curso en taller'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {entry.workshopCity}
                          {entry.workshopSector ? ` · ${entry.workshopSector}` : ''}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Calendar className="w-3.5 h-3.5" />
                          {formatDateEc(entry.date)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{entry.orderNumber}</span>
                      </p>
                    </div>
                    {entry.usageReading > 0 && (
                      <span className="px-3 py-1 rounded-lg bg-slate-100 text-slate-900 text-xs font-mono font-bold tabular-nums">
                        {formatNumberEc(entry.usageReading)}{' '}
                        {entry.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}
                      </span>
                    )}
                  </div>

                  {entry.customerComplaint && (
                    <div className="text-sm">
                      <p className="text-xs font-semibold text-slate-500">Motivo de visita</p>
                      <p className="text-slate-800 mt-0.5">{entry.customerComplaint}</p>
                    </div>
                  )}

                  {entry.technicalDiagnosis && (
                    <div className="text-sm bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                      <p className="text-xs font-semibold text-slate-600">Diagnóstico técnico</p>
                      <p className="text-slate-900 mt-0.5">{entry.technicalDiagnosis}</p>
                      {entry.dtcCodes.length > 0 && (
                        <p className="text-xs text-slate-600 mt-1.5">
                          Códigos OBD2:{' '}
                          <strong className="font-mono text-red-700">
                            {entry.dtcCodes.join(' · ')}
                          </strong>
                        </p>
                      )}
                    </div>
                  )}

                  {/* Resumen de inspección semáforo */}
                  {entry.inspectionSummary && (
                    <div className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-700">
                          Inspección multipunto ({entry.inspectionSummary.total} puntos)
                        </span>
                        <div className="flex items-center gap-2 font-mono font-semibold">
                          <span className="text-emerald-700">
                            {entry.inspectionSummary.okCount} OK
                          </span>
                          <span className="text-amber-700">
                            {entry.inspectionSummary.attentionCount} Atención
                          </span>
                          <span className="text-red-700">
                            {entry.inspectionSummary.urgentCount} Urgente
                          </span>
                        </div>
                      </div>
                      {entry.inspectionSummary.flaggedItems.length > 0 && (
                        <div className="pt-2 border-t border-slate-100 space-y-1">
                          {entry.inspectionSummary.flaggedItems.map((item, idx) => (
                            <p key={`${entry.id}-insp-${idx}`} className="text-xs text-slate-700">
                              <strong
                                className={
                                  item.condition === 'RED' ? 'text-red-700' : 'text-amber-700'
                                }
                              >
                                [{item.condition === 'RED' ? 'Urgente' : 'Atención'}]
                              </strong>{' '}
                              {item.systemGroup}: {item.label}
                              {item.note ? ` — ${item.note}` : ''}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Trabajos y repuestos aprobados (sin montos) */}
                  {servicesList.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-600">
                        Trabajos y repuestos aprobados (sin montos)
                      </p>
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                        {servicesList.map((item, idx) => (
                          <div
                            key={`${entry.id}-srv-${idx}`}
                            className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span className="font-semibold text-slate-900">
                                {item.description}
                              </span>
                            </div>
                            <span className="text-slate-600">
                              {item.lineType === 'LABOR'
                                ? 'Mano de obra'
                                : item.origin
                                  ? PART_ORIGIN_META[item.origin]?.shortLabel ?? item.origin
                                  : 'Servicio especializado'}{' '}
                              ·{' '}
                              {item.warrantyMonths > 0
                                ? `Garantía ${item.warrantyMonths} meses`
                                : 'Sin garantía'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {entry.photos.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {entry.photos.map((photo) => (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => setZoomPhoto(photo)}
                          className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50 text-left hover:border-blue-400 transition-colors"
                        >
                          <img
                            src={photo.url}
                            alt={photo.caption}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-40 object-cover"
                          />
                          <p className="px-3 py-1.5 text-xs text-slate-700">{photo.caption}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* Pie de verificación impresa */}
        <div className="hidden print:block pt-4 border-t border-slate-300 text-[11px] text-slate-600">
          <p>
            Documento verificable en línea en: <strong className="font-mono">{publicUrl}</strong>
          </p>
          <p className="mt-1">
            Código de integridad: <strong className="font-mono">{data.verificationCode}</strong> ·
            AutoRed Ecuador — Capa 1 técnica (sin precios ni datos personales).
          </p>
        </div>

        {/* Bloque final no invasivo — Loop viral B2B -> B2C */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Car className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-950">
                ¿Es tu vehículo o estás por comprarlo? Activa AutoRed Garage gratis
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                Recibe alertas de RTV y matriculación Ecuador, guarda matrícula y póliza en bóveda
                privada y conserva el historial técnico verificable.
              </p>
            </div>
          </div>
          <Link
            href="/garage"
            className="min-h-[42px] px-4 rounded-lg bg-slate-950 text-white text-xs font-semibold hover:bg-slate-800 flex items-center justify-center whitespace-nowrap shrink-0"
          >
            Abrir AutoRed Garage
          </Link>
        </section>
      </main>

      {/* Lightbox de foto ampliada */}
      {zoomPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4 print:hidden"
          onClick={() => setZoomPhoto(null)}
        >
          <div
            className="max-w-3xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <p className="text-xs font-semibold text-slate-800 truncate">{zoomPhoto.caption}</p>
              <button
                type="button"
                onClick={() => setZoomPhoto(null)}
                aria-label="Cerrar foto"
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={zoomPhoto.url}
              alt={zoomPhoto.caption}
              referrerPolicy="no-referrer"
              className="w-full max-h-[75vh] object-contain bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
};