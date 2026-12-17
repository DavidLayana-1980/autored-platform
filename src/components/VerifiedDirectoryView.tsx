'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, MapPin, Search, Send, ShieldCheck } from 'lucide-react';
import { WorkOrder } from '@/types/autored';
import { VerifiedWorkshopListing } from '@/types/autored-extended';

interface VerifiedDirectoryViewProps {
  workshops: VerifiedWorkshopListing[];
  orders: WorkOrder[];
  onDeriveFromDirectory: (
    orderId: string,
    partner: VerifiedWorkshopListing,
    componentDescription: string,
    technicalBrief: string,
    hideCustomerIdentity: boolean
  ) => void;
}

const CITIES = ['Todas', 'Quito', 'Guayaquil', 'Cuenca'];

export const VerifiedDirectoryView: React.FC<VerifiedDirectoryViewProps> = ({
  workshops,
  orders,
  onDeriveFromDirectory,
}) => {
  const [city, setCity] = useState('Todas');
  const [query, setQuery] = useState('');
  const [onlyBench, setOnlyBench] = useState(false);

  const [selectedPartner, setSelectedPartner] = useState<VerifiedWorkshopListing | null>(null);
  const [orderId, setOrderId] = useState<string>(orders[0]?.id ?? '');
  const [componentDesc, setComponentDesc] = useState('');
  const [brief, setBrief] = useState('');
  const [hideCustomer, setHideCustomer] = useState(true);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workshops.filter((w) => {
      if (city !== 'Todas' && w.city !== city) return false;
      if (onlyBench && !w.acceptsBenchParts) return false;
      if (!q) return true;
      return (
        w.tradeName.toLowerCase().includes(q) ||
        w.sector.toLowerCase().includes(q) ||
        w.specialties.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [workshops, city, onlyBench, query]);

  const handleConfirmDerive = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartner || !orderId || !componentDesc.trim()) return;
    onDeriveFromDirectory(
      orderId,
      selectedPartner,
      componentDesc.trim(),
      brief.trim() || 'Trabajo derivado desde directorio AutoRed.',
      hideCustomer
    );
    setSelectedPartner(null);
    setComponentDesc('');
    setBrief('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-950">
            Directorio de Talleres y Especialistas Verificados
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Encuentra rectificadoras, laboratorios diésel, eléctricos o enderezadas en Ecuador y deriva una suborden con Guest Link en 1 toque.
          </p>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar especialidad (inyectores, culatas, ECU, cajas)..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {CITIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCity(c)}
                className={`min-h-[36px] px-3 rounded-md text-xs font-semibold whitespace-nowrap ${
                  city === c ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOnlyBench((v) => !v)}
            className={`min-h-[40px] px-3.5 rounded-lg border text-xs font-semibold whitespace-nowrap ${
              onlyBench
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            Recibe piezas en mesón
          </button>
        </div>
      </div>

      {/* Tarjetas de talleres verificados */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((w) => (
          <div
            key={w.id}
            className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="flex items-center gap-1 font-semibold text-blue-700">
                  <ShieldCheck className="w-4 h-4" />
                  Verificado AutoRed · desde {w.verifiedSince}
                </span>
                <span className="font-mono tabular-nums">
                  {w.completedSubOrders} subórdenes
                </span>
              </div>

              <h3 className="text-base font-bold text-slate-950">{w.tradeName}</h3>

              <p className="text-xs text-slate-600 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                {w.city} · {w.sector} · Respuesta promedio {w.avgResponseMinutes} min
              </p>

              <p className="text-xs text-slate-700 pt-1">
                <strong>Especialidades:</strong> {w.specialties.join(' · ')}
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {w.acceptsBenchParts ? 'Recibe piezas en mesón' : 'Atiende vehículos en taller'}
              </span>
              <button
                type="button"
                onClick={() => setSelectedPartner(w)}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                Derivar suborden
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Modal rápido de derivación directa */}
      {selectedPartner && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
          <form
            onSubmit={handleConfirmDerive}
            className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <div>
              <p className="text-xs text-blue-700 font-semibold">Derivación directa por Guest Link</p>
              <h3 className="text-lg font-bold text-slate-950 mt-0.5">
                Enviar trabajo a {selectedPartner.tradeName}
              </h3>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Orden de trabajo origen
              </label>
              <select
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} · {o.asset.plateDisplay ?? 'MESÓN'} ({o.asset.brand} {o.asset.model})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pieza o trabajo a derivar
              </label>
              <input
                type="text"
                value={componentDesc}
                onChange={(e) => setComponentDesc(e.target.value)}
                placeholder="Ej. Prueba y calibración 4 inyectores / Cepillado culata"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Instrucción técnica
              </label>
              <textarea
                rows={2}
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                placeholder="Códigos de falla, tolerancias o detalle técnico..."
                className="w-full p-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={hideCustomer}
                onChange={(e) => setHideCustomer(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-blue-700"
              />
              <span className="text-xs text-slate-700">
                <strong>Privacidad bidireccional:</strong> ocultar nombre y WhatsApp del cliente final a {selectedPartner.tradeName}.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedPartner(null)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
              >
                Crear suborden y abrir Guest Link
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};