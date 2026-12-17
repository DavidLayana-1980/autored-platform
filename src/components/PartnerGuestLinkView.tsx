'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useRef, useState } from 'react';
import { ArrowLeft, Camera, CheckCircle2, EyeOff, Wrench } from 'lucide-react';
import { SubWorkOrder, WorkOrder, WorkshopProfile } from '@/types/autored';
import { compressWorkshopImage } from '@/utils/imageCompression';

interface PartnerGuestLinkViewProps {
  order: WorkOrder;
  subOrder: SubWorkOrder;
  originProfile: WorkshopProfile;
  onBack: () => void;
  onSubmitPartnerUpdate: (updatedSub: SubWorkOrder) => void;
}

export const PartnerGuestLinkView: React.FC<PartnerGuestLinkViewProps> = ({
  order,
  subOrder,
  originProfile,
  onBack,
  onSubmitPartnerUpdate,
}) => {
  const [report, setReport] = useState(subOrder.partnerReport ?? '');
  const [cost, setCost] = useState(subOrder.partnerCost !== null ? String(subOrder.partnerCost) : '');
  const [photos, setPhotos] = useState(subOrder.partnerPhotos);
  const [savedNotice, setSavedNotice] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressWorkshopImage(file, `Evidencia ${subOrder.partnerName}`);
      setPhotos((prev) => [...prev, compressed]);
    } finally {
      setCompressing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSubmit = (markReady: boolean) => {
    const numericCost = cost.trim() ? Number(cost) : null;
    onSubmitPartnerUpdate({
      ...subOrder,
      partnerReport: report.trim(),
      partnerCost:
        numericCost !== null && !Number.isNaN(numericCost) ? numericCost : subOrder.partnerCost,
      partnerPhotos: photos,
      status: markReady ? 'READY' : 'IN_PROGRESS',
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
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
          Volver al Taller A
        </button>
        <span className="text-xs font-mono text-slate-500">
          autored.ec/sub/{subOrder.guestToken}
        </span>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Suborden para <strong className="text-slate-900">{subOrder.partnerName}</strong>
          </span>
          <span>Solicita: {originProfile.tradeName}</span>
        </div>

        <div>
          <h1 className="text-2xl font-bold text-slate-900">{subOrder.componentDescription}</h1>
          <p className="text-sm text-slate-600 mt-1">
            Referencia técnica: <strong>{order.asset.brand} {order.asset.model}</strong>
            {order.asset.year ? ` (${order.asset.year})` : ''}
            {order.asset.fuelType ? ` · ${order.asset.fuelType}` : ''}
          </p>
        </div>

        <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2.5">
          <EyeOff className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
          <div>
            {subOrder.hideCustomerIdentity ? (
              <span>
                <strong>Cliente final protegido:</strong> toda coordinación comercial y entrega se realiza exclusivamente con{' '}
                <strong>{originProfile.tradeName}</strong> ({originProfile.city}).
              </span>
            ) : (
              <span>
                Contacto autorizado: {order.customer.fullName} · {originProfile.tradeName}
              </span>
            )}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-700 mb-1">Instrucción técnica del Taller A</p>
          <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3.5 leading-relaxed">
            {subOrder.technicalBrief}
          </p>
        </div>

        {subOrder.originPhotos.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {subOrder.originPhotos.map((ph) => (
              <div key={ph.id} className="border border-slate-200 rounded-xl overflow-hidden">
                <img
                  src={ph.url}
                  alt={ph.caption}
                  referrerPolicy="no-referrer"
                  className="w-full h-40 object-cover"
                />
                <p className="px-3 py-2 text-xs text-slate-600 bg-slate-50">{ph.caption}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Wrench className="w-5 h-5 text-blue-700" />
          <h2 className="text-base font-bold text-slate-900">Reporte y Tarifa Inter-Taller</h2>
        </div>
        <p className="text-xs text-slate-500">
          El costo ingresado aquí es estrictamente privado entre {subOrder.partnerName} y {originProfile.tradeName}. Nunca se muestra al cliente final.
        </p>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Informe técnico del trabajo realizado
          </label>
          <textarea
            rows={3}
            value={report}
            onChange={(e) => setReport(e.target.value)}
            placeholder="Ej. Se reemplazaron válvulas de retorno en inyectores 2 y 4, calibración en banco aprobada..."
            className="w-full p-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Costo inter-taller para {originProfile.tradeName} (USD)
            </label>
            <input
              type="number"
              step="0.01"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              placeholder="220.00"
              className="w-full min-h-[46px] px-3 rounded-lg border border-slate-300 text-base font-mono font-semibold tabular-nums focus:outline-none focus:border-blue-600"
            />
          </div>
          <div>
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
              className="w-full min-h-[46px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 flex items-center justify-center gap-2"
            >
              <Camera className="w-4 h-4" />
              {compressing ? 'Comprimiendo...' : 'Subir foto del resultado'}
            </button>
          </div>
        </div>

        {photos.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {photos.map((ph) => (
              <div key={ph.id} className="border border-slate-200 rounded-lg overflow-hidden">
                <img
                  src={ph.url}
                  alt={ph.caption}
                  referrerPolicy="no-referrer"
                  className="w-full h-28 object-cover"
                />
                <p className="px-2 py-1 text-[11px] font-mono text-slate-500 tabular-nums">
                  {ph.compressedKb} KB
                </p>
              </div>
            ))}
          </div>
        )}

        {savedNotice && (
          <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            Reporte y costo actualizados en la suborden de {originProfile.tradeName}.
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => handleSubmit(false)}
            className="flex-1 min-h-[48px] px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Guardar avance
          </button>
          <button
            type="button"
            onClick={() => handleSubmit(true)}
            className="flex-1 min-h-[48px] px-4 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
          >
            Marcar trabajo listo para retiro
          </button>
        </div>
      </div>
    </div>
  );
};