'use client';

import React, { useState } from 'react';
import { Award, Check, Copy, Plus, ShoppingCart } from 'lucide-react';
import { WorkOrder } from '@/types/autored';
import {
  PartQuality,
  PartsQuoteOffer,
  PartsQuoteRequest,
} from '@/types/autored-extended';
import { formatUsd } from '@/utils/whatsapp';

interface PartsRfqViewProps {
  orders: WorkOrder[];
  requests: PartsQuoteRequest[];
  workshopName: string;
  onCreateRequest: (req: PartsQuoteRequest) => void;
  onAddOffer: (requestId: string, offer: PartsQuoteOffer) => void;
  onAwardOffer: (
    requestId: string,
    offer: PartsQuoteOffer,
    retailPriceToClient: number
  ) => void;
}

const QUALITY_LABELS: Record<PartQuality, string> = {
  OEM_ORIGINAL: 'Original OEM',
  AFTERMARKET_AAA: 'Alterno AAA',
  USED_VERIFIED: 'Usado verificado',
};

export const PartsRfqView: React.FC<PartsRfqViewProps> = ({
  orders,
  requests,
  workshopName,
  onCreateRequest,
  onAddOffer,
  onAwardOffer,
}) => {
  const [selectedRfqId, setSelectedRfqId] = useState<string>(requests[0]?.id ?? '');
  const [showNewRfq, setShowNewRfq] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [markupPct, setMarkupPct] = useState('35');

  // Nueva solicitud
  const [orderId, setOrderId] = useState<string>(orders[0]?.id ?? '');
  const [partDescription, setPartDescription] = useState('');
  const [oemCode, setOemCode] = useState('');
  const [quantity, setQuantity] = useState('1');

  // Registrar oferta de un almacén
  const [supplierName, setSupplierName] = useState('');
  const [supplierCity, setSupplierCity] = useState('Quito');
  const [brandOffered, setBrandOffered] = useState('');
  const [quality, setQuality] = useState<PartQuality>('AFTERMARKET_AAA');
  const [unitCost, setUnitCost] = useState('');
  const [deliveryHours, setDeliveryHours] = useState('2');
  const [warrantyMonths, setWarrantyMonths] = useState('6');

  const activeRfq = requests.find((r) => r.id === selectedRfqId) ?? requests[0];

  const lowestCost =
    activeRfq && activeRfq.offers.length > 0
      ? Math.min(...activeRfq.offers.map((o) => o.unitCost))
      : null;

  const fastestHours =
    activeRfq && activeRfq.offers.length > 0
      ? Math.min(...activeRfq.offers.map((o) => o.deliveryHours))
      : null;

  const handleCreateRfq = (e: React.FormEvent) => {
    e.preventDefault();
    const linked = orders.find((o) => o.id === orderId);
    if (!linked || !partDescription.trim()) return;

    const vehicleRef = linked.asset.plateDisplay
      ? `${linked.asset.brand} ${linked.asset.model} ${linked.asset.year ?? ''} (${linked.asset.plateDisplay})`
      : `${linked.asset.brand} ${linked.asset.model}`;

    const newReq: PartsQuoteRequest = {
      id: `rfq-${Date.now()}`,
      workOrderId: linked.id,
      orderNumber: linked.orderNumber,
      vehicleReference: vehicleRef.trim(),
      partDescription: partDescription.trim(),
      oemCode: oemCode.trim() || undefined,
      quantity: Math.max(1, Number(quantity) || 1),
      status: 'OPEN',
      suggestedMarkupPct: Math.max(0, Number(markupPct) || 30),
      offers: [],
      createdAt: new Date().toISOString(),
    };

    onCreateRequest(newReq);
    setSelectedRfqId(newReq.id);
    setPartDescription('');
    setOemCode('');
    setQuantity('1');
    setShowNewRfq(false);
  };

  const handleAddOfferSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRfq || !supplierName.trim() || !unitCost) return;
    onAddOffer(activeRfq.id, {
      id: `off-${Date.now()}`,
      supplierName: supplierName.trim(),
      supplierCity: supplierCity.trim() || 'Quito',
      supplierWhatsapp: '593990000000',
      brandOffered: brandOffered.trim() || 'Por confirmar',
      quality,
      unitCost: Math.max(0, Number(unitCost) || 0),
      deliveryHours: Math.max(1, Number(deliveryHours) || 2),
      warrantyMonths: Math.max(0, Number(warrantyMonths) || 6),
      inStock: true,
    });
    setSupplierName('');
    setBrandOffered('');
    setUnitCost('');
  };

  const handleCopySupplierWhatsApp = (rfq: PartsQuoteRequest) => {
    const msg = [
      `Hola, te escribe *${workshopName}*. Necesitamos cotizar el siguiente repuesto:`,
      `• Repuesto: ${rfq.partDescription} (Cant: ${rfq.quantity})`,
      rfq.oemCode ? `• Código OEM / Ref: ${rfq.oemCode}` : null,
      `• Vehículo: ${rfq.vehicleReference}`,
      `Por favor indícanos marca (original / alterno), precio taller, garantía y tiempo de entrega.`,
    ]
      .filter(Boolean)
      .join('\n');

    navigator.clipboard?.writeText(msg).catch(() => {});
    setCopiedId(rfq.id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const computeRetailPrice = (cost: number) => {
    const pct = Math.max(0, Number(markupPct) || 0);
    return Number((cost * (1 + pct / 100)).toFixed(2));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            Cotizaciones con Almacenes de Repuestos
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Compara original vs. alterno, tiempo de entrega y garantía. Al adjudicar, se agrega directo a la orden como repuesto de tercero sin descuadrar tu Kardex.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewRfq((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Nueva solicitud
        </button>
      </div>

      {showNewRfq && (
        <form
          onSubmit={handleCreateRfq}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900">
            Solicitar Cotización a Almacenes
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} · {o.asset.plateDisplay ?? 'MESÓN'} ({o.asset.brand} {o.asset.model})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={partDescription}
              onChange={(e) => setPartDescription(e.target.value)}
              placeholder="Repuesto requerido (ej. Kit embrague completo)"
              className="sm:col-span-2 min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              required
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={oemCode}
              onChange={(e) => setOemCode(e.target.value)}
              placeholder="Código OEM / número de parte (opcional)"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="Cantidad"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
            <div className="col-span-2 sm:col-span-1 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewRfq(false)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
              >
                Crear solicitud
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Lista de solicitudes */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 self-start overflow-hidden">
          {requests.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No hay solicitudes de cotización creadas aún.
            </div>
          ) : (
            requests.map((rfq) => {
              const selected = activeRfq?.id === rfq.id;
              return (
                <button
                  key={rfq.id}
                  type="button"
                  onClick={() => setSelectedRfqId(rfq.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">
                      {rfq.orderNumber}
                    </span>
                    <span
                      className={
                        rfq.status === 'AWARDED'
                          ? 'text-emerald-700 font-semibold'
                          : 'text-amber-700 font-semibold'
                      }
                    >
                      {rfq.status === 'AWARDED'
                        ? 'Adjudicada'
                        : `${rfq.offers.length} oferta(s)`}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-950 mt-1">{rfq.partDescription}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{rfq.vehicleReference}</p>
                </button>
              );
            })
          )}
        </div>

        {/* Comparador de ofertas */}
        {activeRfq && (
          <div className="lg:col-span-8 space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">
                    Orden <strong className="font-mono text-slate-900">{activeRfq.orderNumber}</strong> ·{' '}
                    {activeRfq.vehicleReference}
                    {activeRfq.oemCode ? ` · OEM ${activeRfq.oemCode}` : ''}
                  </p>
                  <h2 className="text-lg font-bold text-slate-950 mt-1">
                    {activeRfq.partDescription} (x{activeRfq.quantity})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopySupplierWhatsApp(activeRfq)}
                  className="min-h-[42px] px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedId === activeRfq.id ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  {copiedId === activeRfq.id ? 'Copiado para almacenes' : 'Copiar pedido WhatsApp'}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
                <span className="text-slate-600">
                  Margen del taller al incorporar a la orden (oculto al cliente):
                </span>
                <label className="flex items-center gap-2 font-semibold text-slate-800">
                  Markup %:
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={markupPct}
                    onChange={(e) => setMarkupPct(e.target.value)}
                    className="w-20 min-h-[36px] px-2.5 rounded-lg border border-slate-300 font-mono text-xs tabular-nums"
                  />
                </label>
              </div>
            </div>

            {/* Tabla comparativa de ofertas */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-blue-700" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Comparador de Ofertas ({activeRfq.offers.length})
                  </h3>
                </div>
                <span className="text-xs text-slate-500">Costo taller vs. PVP sugerido</span>
              </div>

              {activeRfq.offers.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Aún no hay ofertas registradas. Copia el texto de WhatsApp, envíalo a tus almacenes y carga abajo sus cotizaciones.
                </div>
              ) : (
                activeRfq.offers.map((offer) => {
                  const isAwarded = activeRfq.awardedOfferId === offer.id;
                  const retail = computeRetailPrice(offer.unitCost);
                  const isLowest = lowestCost === offer.unitCost;
                  const isFastest = fastestHours === offer.deliveryHours;

                  return (
                    <div
                      key={offer.id}
                      className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                        isAwarded ? 'bg-emerald-50/50' : ''
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-bold text-slate-950">{offer.supplierName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{offer.supplierCity}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-blue-800">
                            {QUALITY_LABELS[offer.quality]}
                          </span>
                          {isLowest && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-700 font-semibold">Mejor precio</span>
                            </>
                          )}
                          {isFastest && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-900 font-semibold">Entrega más rápida</span>
                            </>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-slate-900">
                          {offer.brandOffered} · Entrega {offer.deliveryHours}h · Garantía{' '}
                          {offer.warrantyMonths} meses
                        </p>
                        {offer.notes && <p className="text-xs text-slate-500">{offer.notes}</p>}
                      </div>

                      <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                        <div className="text-left md:text-right">
                          <p className="text-xs text-slate-500 font-mono tabular-nums">
                            Costo: <strong className="text-slate-900">{formatUsd(offer.unitCost)}</strong>
                          </p>
                          <p className="text-sm font-mono font-bold text-blue-800 tabular-nums">
                            PVP: {formatUsd(retail)}
                          </p>
                        </div>

                        {isAwarded ? (
                          <span className="min-h-[40px] px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap">
                            <Award className="w-4 h-4" />
                            Adjudicada
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onAwardOffer(activeRfq.id, offer, retail)}
                            className="min-h-[42px] px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
                          >
                            Adjudicar a orden
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              {/* Cargar nueva cotización recibida de un almacén */}
              <form
                onSubmit={handleAddOfferSubmit}
                className="p-4 bg-slate-50 border-t border-slate-200 space-y-3"
              >
                <p className="text-xs font-semibold text-slate-700">
                  Registrar cotización recibida de un almacén
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="Nombre del almacén"
                    className="sm:col-span-2 min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs"
                    required
                  />
                  <input
                    type="text"
                    value={supplierCity}
                    onChange={(e) => setSupplierCity(e.target.value)}
                    placeholder="Ciudad"
                    className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={brandOffered}
                    onChange={(e) => setBrandOffered(e.target.value)}
                    placeholder="Marca ofertada"
                    className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <select
                    value={quality}
                    onChange={(e) => setQuality(e.target.value as PartQuality)}
                    className="col-span-2 sm:col-span-1 min-h-[42px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    <option value="OEM_ORIGINAL">Original OEM</option>
                    <option value="AFTERMARKET_AAA">Alterno AAA</option>
                    <option value="USED_VERIFIED">Usado verificado</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    placeholder="Costo USD"
                    className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
                    required
                  />
                  <input
                    type="number"
                    min={1}
                    value={deliveryHours}
                    onChange={(e) => setDeliveryHours(e.target.value)}
                    placeholder="Entrega (hrs)"
                    className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    value={warrantyMonths}
                    onChange={(e) => setWarrantyMonths(e.target.value)}
                    placeholder="Garantía (meses)"
                    className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
                  />
                  <button
                    type="submit"
                    className="col-span-2 sm:col-span-1 min-h-[42px] px-3 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap"
                  >
                    Agregar oferta
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};