'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { PART_ORIGIN_META } from '@/data/presets';
import type { CompressedPhoto, PartOrigin, UsageUnit } from '@/types/autored';
import { formatNumberEc } from '@/utils/whatsapp';

interface PublicPassportResponse {
  asset: {
    id: string;
    assetType: string;
    plateDisplay: string | null;
    brand: string;
    model: string;
    year: number | null;
    fuelType: string | null;
    color: string | null;
    passportToken: string;
  };
  entries: Array<{
    id: string;
    date: string;
    workshopName: string;
    workshopCity: string;
    usageReading: number;
    usageUnit: UsageUnit;
    customerComplaint: string;
    technicalDiagnosis: string;
    dtcCodes: string[];
    photos: CompressedPhoto[];
    installedParts: Array<{
      description: string;
      origin: PartOrigin;
      warrantyMonths: number;
    }>;
  }>;
}

export const PublicPassportClient: React.FC = () => {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === 'string' ? params.token : '';

  const [data, setData] = useState<PublicPassportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(`/api/public/passport/${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || 'Pasaporte técnico no encontrado.');
        }
        const json = (await res.json()) as PublicPassportResponse;
        if (!cancelled) {
          setData(json);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Error al consultar el pasaporte.');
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

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2">
          <ShieldCheck className="w-6 h-6 text-blue-700 mx-auto animate-pulse" />
          <p className="text-sm font-semibold text-slate-900">Verificando Pasaporte Técnico...</p>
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-14">
      <header className="bg-slate-950 text-white">
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
            <ShieldCheck className="w-4 h-4" />
            <span>AutoRed · Pasaporte Técnico Verificado (Capa 1)</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {data.asset.plateDisplay ? `${data.asset.plateDisplay} · ` : ''}
            {data.asset.brand} {data.asset.model} {data.asset.year ?? ''}
          </h1>
          <p className="text-xs text-slate-300">
            {data.asset.fuelType ?? 'Combustible no registrado'}
            {data.asset.color ? ` · ${data.asset.color}` : ''} · Historial técnico sin precios ni
            datos personales del propietario.
          </p>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-6 space-y-5">
        {data.entries.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
            <Wrench className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900">
              Aún no hay intervenciones registradas en este pasaporte.
            </p>
            <p className="text-xs text-slate-500">
              Cada mantenimiento realizado en talleres de la red AutoRed aparecerá aquí con fecha,
              kilometraje y garantías de repuestos.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {data.entries.map((entry) => (
              <article
                key={entry.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <p className="text-sm font-bold text-slate-950">{entry.workshopName}</p>
                    <p className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {entry.workshopCity}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Calendar className="w-3.5 h-3.5" />
                        {entry.date.slice(0, 10)}
                      </span>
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
                    <p className="text-xs font-semibold text-slate-600">Trabajo / diagnóstico</p>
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

                {entry.installedParts.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-600">
                      Repuestos instalados y garantía
                    </p>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                      {entry.installedParts.map((part, idx) => (
                        <div
                          key={`${entry.id}-part-${idx}`}
                          className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span className="font-semibold text-slate-900">{part.description}</span>
                          </div>
                          <span className="text-slate-600">
                            {PART_ORIGIN_META[part.origin]?.shortLabel ?? part.origin} ·{' '}
                            {part.warrantyMonths > 0
                              ? `Garantía ${part.warrantyMonths} meses`
                              : 'Sin garantía pieza'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {entry.photos.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {entry.photos.map((photo) => (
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
                )}
              </article>
            ))}
          </div>
        )}

        {/* Bloque final no invasivo — Loop viral B2B -> B2C */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Car className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-950">
                ¿Es tu vehículo? Activa tu Garage personal gratis
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                Recibe alertas de RTV y matriculación Ecuador, guarda tu matrícula y póliza en
                bóveda privada y aprueba presupuestos de talleres con 1 toque.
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
    </div>
  );
};