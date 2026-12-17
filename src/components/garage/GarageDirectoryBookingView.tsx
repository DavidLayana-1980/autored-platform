'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { VerifiedWorkshopListing } from '@/types/autored-extended';
import type {
  GarageBookingRequest,
  GarageVehicle,
  OwnerAccountProfile,
} from '@/types/garage';
import { buildGarageBookingWhatsappMessage } from '@/utils/ecuadorRtv';

interface GarageDirectoryBookingViewProps {
  owner: OwnerAccountProfile;
  vehicles: GarageVehicle[];
  selectedAssetId: string;
  workshops: VerifiedWorkshopListing[];
  bookings: GarageBookingRequest[];
  onCreateBooking: (booking: GarageBookingRequest) => void;
  referenceDate: Date | null;
}

function createBookingId(): string {
  return `gbook-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export const GarageDirectoryBookingView: React.FC<GarageDirectoryBookingViewProps> = ({
  owner,
  vehicles,
  selectedAssetId,
  workshops,
  bookings,
  onCreateBooking,
  referenceDate,
}) => {
  const activeVehicles = useMemo(() => vehicles.filter((v) => v.isActive), [vehicles]);

  const [query, setQuery] = useState('');
  const [cityFilter, setCityFilter] = useState('ALL');
  const [selectedWorkshop, setSelectedWorkshop] = useState<VerifiedWorkshopListing | null>(null);
  const [bookingAssetId, setBookingAssetId] = useState<string>(activeVehicles[0]?.assetId ?? '');
  const [preferredDate, setPreferredDate] = useState('');
  const defaultDate = referenceDate ? referenceDate.toISOString().slice(0, 10) : '';
  const effectivePreferredDate = preferredDate || defaultDate;
  const [symptomNote, setSymptomNote] = useState('');
  const [generatedWhatsapp, setGeneratedWhatsapp] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const effectiveAssetId =
    selectedAssetId !== 'ALL'
      ? selectedAssetId
      : bookingAssetId || activeVehicles[0]?.assetId || '';

  const cities = useMemo(
    () => Array.from(new Set(workshops.map((w) => w.city))).sort(),
    [workshops]
  );

  const filteredWorkshops = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workshops.filter((w) => {
      if (cityFilter !== 'ALL' && w.city !== cityFilter) return false;
      if (!q) return true;
      return (
        w.tradeName.toLowerCase().includes(q) ||
        w.sector.toLowerCase().includes(q) ||
        w.city.toLowerCase().includes(q) ||
        w.specialties.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [workshops, query, cityFilter]);

  const vehicleByAssetId = useMemo(() => {
    const map = new Map<string, GarageVehicle>();
    vehicles.forEach((v) => map.set(v.assetId, v));
    return map;
  }, [vehicles]);

  const handleConfirmBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkshop || !effectiveAssetId || !symptomNote.trim()) return;
    const vehicle = vehicleByAssetId.get(effectiveAssetId);
    if (!vehicle) return;

    const newBooking: GarageBookingRequest = {
      id: createBookingId(),
      assetId: vehicle.assetId,
      workshopId: selectedWorkshop.id,
      workshopName: selectedWorkshop.tradeName,
      workshopCity: selectedWorkshop.city,
      preferredDate: effectivePreferredDate || new Date().toISOString().slice(0, 10),
      symptomNote: symptomNote.trim(),
      createdAt: new Date().toISOString(),
    };

    onCreateBooking(newBooking);

    const msg = buildGarageBookingWhatsappMessage({
      ownerName: owner.fullName,
      workshopName: selectedWorkshop.tradeName,
      vehicle,
      preferredDate,
      symptomNote: symptomNote.trim(),
    });
    setGeneratedWhatsapp(msg);
  };

  const handleCopyMessage = async () => {
    if (!generatedWhatsapp) return;
    try {
      await navigator.clipboard.writeText(generatedWhatsapp);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignorar si no hay permiso de portapapeles
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-950 tracking-tight">
          Red de Talleres Verificados
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Encuentra especialistas verificados en Ecuador y agenda cita compartiendo solo la ficha técnica de tu vehículo.
        </p>
      </div>

      {/* Buscador y filtro de ciudad */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por taller, sector o especialidad (ej. diésel, frenos, enderezada)..."
            className="w-full min-h-[44px] pl-10 pr-3 rounded-lg border border-slate-300 bg-white text-sm"
          />
        </div>
        <select
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          className="min-h-[44px] px-3 rounded-lg border border-slate-300 bg-white text-sm sm:w-48"
        >
          <option value="ALL">Todas las ciudades</option>
          {cities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Panel de agendamiento activo */}
      {selectedWorkshop && (
        <div className="bg-white border border-blue-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-blue-700">Solicitud de cita por WhatsApp</p>
              <h2 className="text-base font-bold text-slate-950 mt-0.5">
                {selectedWorkshop.tradeName} · {selectedWorkshop.city} ({selectedWorkshop.sector})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedWorkshop(null);
                setGeneratedWhatsapp(null);
                setSymptomNote('');
              }}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleConfirmBooking} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Vehículo</label>
                <select
                  value={effectiveAssetId}
                  onChange={(e) => setBookingAssetId(e.target.value)}
                  disabled={selectedAssetId !== 'ALL'}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white disabled:bg-slate-50"
                >
                  {activeVehicles.map((v) => (
                    <option key={v.assetId} value={v.assetId}>
                      {v.plateDisplay} · {v.nickname} ({v.brand} {v.model})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Fecha preferida
                </label>
                <input
                  type="date"
                  value={effectivePreferredDate}
                  onChange={(e) => setPreferredDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Motivo de la visita o síntoma *
              </label>
              <textarea
                rows={2}
                required
                value={symptomNote}
                onChange={(e) => setSymptomNote(e.target.value)}
                placeholder="Ej. Mantenimiento de 65.000 km + revisión de frenos previa a RTV"
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                Solo se enviará placa, km, síntoma y Pasaporte Técnico (cero gastos privados).
              </p>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 flex items-center gap-2"
              >
                <Send className="w-4 h-4" />
                Generar solicitud WhatsApp
              </button>
            </div>
          </form>

          {generatedWhatsapp && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  Solicitud registrada — lista para enviar al {selectedWorkshop.whatsappPhone}
                </p>
                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="min-h-[38px] px-3 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 flex items-center gap-1.5"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copiado' : 'Copiar mensaje'}
                </button>
              </div>
              <pre className="text-xs text-emerald-950 whitespace-pre-wrap font-sans bg-white/80 p-3 rounded border border-emerald-200">
                {generatedWhatsapp}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Listado de talleres verificados */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredWorkshops.map((workshop) => (
          <div
            key={workshop.id}
            className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-950">{workshop.tradeName}</h3>
                  <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {workshop.city} · {workshop.sector}
                  </p>
                </div>
                <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1 shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                  Verificado
                </span>
              </div>

              <p className="text-xs text-slate-700">{workshop.specialties.join(' · ')}</p>

              <p className="text-xs text-slate-500 font-mono">
                Respuesta prom. {workshop.avgResponseMinutes} min · {workshop.completedSubOrders}{' '}
                trabajos en red · WhatsApp {workshop.whatsappPhone}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedWorkshop(workshop);
                setGeneratedWhatsapp(null);
              }}
              className="w-full min-h-[44px] rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 flex items-center justify-center gap-2"
            >
              <Calendar className="w-4 h-4" />
              Solicitar cita con este taller
            </button>
          </div>
        ))}
      </div>

      {/* Historial de citas enviadas */}
      {bookings.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-950">
              Solicitudes enviadas ({bookings.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {bookings.map((b) => {
              const v = vehicleByAssetId.get(b.assetId);
              return (
                <div key={b.id} className="p-4 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">
                      {b.preferredDate}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-semibold text-blue-800">
                      {v?.plateDisplay ?? 'Vehículo'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-800">
                      {b.workshopName} ({b.workshopCity})
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">{b.symptomNote}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};