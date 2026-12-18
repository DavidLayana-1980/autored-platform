'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  MessageCircle,
  Package,
  Send,
  Store,
} from 'lucide-react';
import { buildWhatsAppUrl, formatUsd } from '@/utils/whatsapp';

type PartQuality = 'OEM_ORIGINAL' | 'AFTERMARKET_AAA' | 'USED_VERIFIED';

interface PublicRfqData {
  id: string;
  orderNumber: string;
  partDescription: string;
  oemCode: string | null;
  quantity: number;
  vehicleReference: string;
  status: 'OPEN' | 'COMPARING' | 'AWARDED' | 'CANCELLED';
  createdAt: string;
  workshop: {
    tradeName: string;
    city: string;
    whatsappPhone: string;
  };
}

interface SubmittedOfferSummary {
  supplierName: string;
  brandOffered: string;
  unitCost: number;
  deliveryHours: number;
  warrantyMonths: number;
}

export const PublicRfqSupplierClient: React.FC = () => {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === 'string' ? params.token : '';

  const [data, setData] = useState<PublicRfqData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [supplierName, setSupplierName] = useState('');
  const [supplierCity, setSupplierCity] = useState('Quito');
  const [supplierWhatsapp, setSupplierWhatsapp] = useState('');
  const [brandOffered, setBrandOffered] = useState('');
  const [quality, setQuality] = useState<PartQuality>('AFTERMARKET_AAA');
  const [unitCost, setUnitCost] = useState('');
  const [deliveryHours, setDeliveryHours] = useState('2');
  const [warrantyMonths, setWarrantyMonths] = useState('6');
  const [inStock, setInStock] = useState(true);
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedOffer, setSubmittedOffer] = useState<SubmittedOfferSummary | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(`/api/public/rfq/${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errBody.error || 'Solicitud de repuesto no encontrada.');
        }
        const json = (await res.json()) as PublicRfqData;
        if (!cancelled) {
          setData(json);
          setSupplierCity(json.workshop.city || 'Quito');
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Error al cargar la solicitud.');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !data) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const numericCost = Number(unitCost);
      const res = await fetch(`/api/public/rfq/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplierName,
          supplierCity,
          supplierWhatsapp,
          brandOffered,
          quality,
          unitCost: numericCost,
          deliveryHours: Number(deliveryHours) || 2,
          warrantyMonths: Number(warrantyMonths) || 0,
          inStock,
          notes,
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'No se pudo enviar tu cotización.');
      }

      setSubmittedOffer({
        supplierName: supplierName.trim(),
        brandOffered: brandOffered.trim(),
        unitCost: numericCost,
        deliveryHours: Math.max(1, Math.round(Number(deliveryHours) || 2)),
        warrantyMonths: Math.max(0, Math.round(Number(warrantyMonths) || 0)),
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Error al enviar cotización.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2">
          <Package className="w-6 h-6 text-blue-700 mx-auto animate-pulse" />
          <p className="text-sm font-semibold text-slate-900">Cargando solicitud de repuesto...</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-950">Cotización no disponible</h1>
          <p className="text-sm text-slate-600">
            {error ?? 'Este enlace de solicitud ya no está activo.'}
          </p>
        </div>
      </div>
    );
  }

  const isClosed = data.status === 'AWARDED' || data.status === 'CANCELLED';

  const whatsappConfirmUrl = submittedOffer
    ? buildWhatsAppUrl(
        data.workshop.whatsappPhone,
        `Hola ${data.workshop.tradeName}, soy ${submittedOffer.supplierName}. Ya envié mi cotización para ${data.partDescription} (${submittedOffer.brandOffered}) a ${formatUsd(submittedOffer.unitCost)} c/u con entrega en ${submittedOffer.deliveryHours}h.`
      )
    : '';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-14">
      <header className="bg-slate-950 text-white">
        <div className="max-w-2xl mx-auto px-4 py-5 space-y-1">
          <p className="text-xs font-semibold text-blue-300">
            AutoRed · Cotización de Repuesto para Taller (sin registro)
          </p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">{data.partDescription}</h1>
          <p className="text-xs text-slate-300">
            Solicitado por <strong>{data.workshop.tradeName}</strong> ({data.workshop.city}) ·
            Cantidad: <strong className="font-mono">{data.quantity}</strong>
          </p>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-6 space-y-5">
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 text-sm">
          <p className="text-xs font-semibold text-slate-500">Datos del repuesto solicitado</p>
          <p className="font-bold text-slate-950">{data.vehicleReference}</p>
          <div className="flex flex-wrap gap-3 text-xs text-slate-600">
            <span>
              Cantidad: <strong className="font-mono text-slate-900">{data.quantity}</strong>
            </span>
            {data.oemCode && (
              <span>
                Código OEM / Ref:{' '}
                <strong className="font-mono text-slate-900">{data.oemCode}</strong>
              </span>
            )}
            <span>
              Ref. orden: <strong className="font-mono text-slate-900">{data.orderNumber}</strong>
            </span>
          </div>
        </section>

        {isClosed && !submittedOffer ? (
          <section className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2">
            <CheckCircle2 className="w-7 h-7 text-slate-500 mx-auto" />
            <p className="text-sm font-bold text-slate-950">Solicitud cerrada</p>
            <p className="text-xs text-slate-600">
              {data.workshop.tradeName} ya adjudicó o cerró esta cotización.
            </p>
          </section>
        ) : submittedOffer ? (
          <>
            <section className="bg-white border border-emerald-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-bold text-slate-950">
                    ¡Cotización enviada a {data.workshop.tradeName}!
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {submittedOffer.supplierName} · Marca {submittedOffer.brandOffered} ·{' '}
                    <strong className="font-mono">{formatUsd(submittedOffer.unitCost)}</strong> c/u
                    · Entrega {submittedOffer.deliveryHours}h · Garantía{' '}
                    {submittedOffer.warrantyMonths} meses.
                  </p>
                </div>
              </div>

              <a
                href={whatsappConfirmUrl}
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] px-4 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 inline-flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                Avisar al taller por WhatsApp
              </a>
            </section>

            {/* Bloque final no invasivo — Loop viral B2B -> B2B (solo tras cotizar) */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                  <Store className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-950">
                    Vende repuestos directo a más talleres en Ecuador
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Crea gratis el perfil de <strong>{submittedOffer.supplierName}</strong> en
                    AutoRed y recibe solicitudes de cotización ordenadas con placa, VIN y código
                    OEM.
                  </p>
                </div>
              </div>
              <Link
                href={`/?invite=supplier&name=${encodeURIComponent(submittedOffer.supplierName)}`}
                className="min-h-[42px] px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 flex items-center justify-center whitespace-nowrap shrink-0"
              >
                Crear perfil gratis
              </Link>
            </section>
          </>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-slate-950">Enviar precio taller</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tu precio es confidencial: solo lo verá {data.workshop.tradeName}.
              </p>
            </div>

            {submitError && (
              <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
                {submitError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nombre de tu almacén *
                </label>
                <input
                  type="text"
                  required
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Ej. Importadora Japón 10 de Agosto"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  WhatsApp del asesor *
                </label>
                <input
                  type="tel"
                  required
                  value={supplierWhatsapp}
                  onChange={(e) => setSupplierWhatsapp(e.target.value)}
                  placeholder="0991234567"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Marca ofrecida *
                </label>
                <input
                  type="text"
                  required
                  value={brandOffered}
                  onChange={(e) => setBrandOffered(e.target.value)}
                  placeholder="Ej. Bosch / Genuine"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Calidad</label>
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as PartQuality)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="OEM_ORIGINAL">Original OEM</option>
                  <option value="AFTERMARKET_AAA">Alterno AAA</option>
                  <option value="USED_VERIFIED">Usado verificado</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ciudad</label>
                <input
                  type="text"
                  value={supplierCity}
                  onChange={(e) => setSupplierCity(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Precio unit. USD *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  placeholder="28.50"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Entrega (horas)
                </label>
                <input
                  type="number"
                  min={1}
                  value={deliveryHours}
                  onChange={(e) => setDeliveryHours(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Garantía (meses)
                </label>
                <input
                  type="number"
                  min={0}
                  value={warrantyMonths}
                  onChange={(e) => setWarrantyMonths(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={inStock}
                onChange={(e) => setInStock(e.target.checked)}
                className="w-4 h-4 accent-blue-700"
              />
              <span>Disponible en stock inmediato</span>
            </label>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Observaciones (opcional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Incluye envío motorizado en Quito norte; aplica descuento por pago transferencia."
                className="w-full p-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-lg bg-slate-950 text-white text-sm font-semibold hover:bg-slate-800 flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4" />
              {submitting ? 'Enviando cotización...' : 'Enviar cotización al taller'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
};