'use client';

import React, { useMemo, useState } from 'react';
import { Building2, Car, Check, Copy, Plus, Search } from 'lucide-react';
import { WorkOrder } from '@/types/autored';
import { FleetAccount } from '@/types/autored-extended';
import { formatPlateDisplay, formatUsd, normalizePlate } from '@/utils/whatsapp';

interface FleetsViewProps {
  fleets: FleetAccount[];
  orders: WorkOrder[];
  workshopName: string;
  onAddFleet: (fleet: FleetAccount) => void;
  onAddVehicleToFleet: (
    fleetId: string,
    vehicle: FleetAccount['vehicles'][number]
  ) => void;
  onOpenOrder: (orderId: string) => void;
}

const HEALTH_META: Record<'GREEN' | 'YELLOW' | 'RED', { label: string; className: string }> = {
  GREEN: { label: 'Operativo', className: 'text-emerald-700 font-semibold' },
  YELLOW: { label: 'Próximo servicio', className: 'text-amber-700 font-semibold' },
  RED: { label: 'Atención urgente', className: 'text-red-700 font-semibold' },
};

/**
 * Calendario oficial de Matriculación / RTV en Ecuador según el último dígito de placa:
 * 1=Feb, 2=Mar, 3=Abr, 4=May, 5=Jun, 6=Jul, 7=Ago, 8=Sep, 9=Oct, 0=Nov.
 */
function getEcuadorRtvMonth(plateNormalized: string): string {
  const digits = plateNormalized.replace(/[^0-9]/g, '');
  if (!digits) return 'Sin dígito';
  const lastDigit = digits[digits.length - 1];
  const map: Record<string, string> = {
    '1': 'Febrero',
    '2': 'Marzo',
    '3': 'Abril',
    '4': 'Mayo',
    '5': 'Junio',
    '6': 'Julio',
    '7': 'Agosto',
    '8': 'Septiembre',
    '9': 'Octubre',
    '0': 'Noviembre',
  };
  return map[lastDigit] ?? 'Por confirmar';
}

export const FleetsView: React.FC<FleetsViewProps> = ({
  fleets,
  orders,
  workshopName,
  onAddFleet,
  onAddVehicleToFleet,
  onOpenOrder,
}) => {
  const [selectedFleetId, setSelectedFleetId] = useState<string>(fleets[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showNewFleet, setShowNewFleet] = useState(false);

  // Nueva flota / propietario multi-vehículo
  const [companyName, setCompanyName] = useState('');
  const [ruc, setRuc] = useState('');
  const [managerName, setManagerName] = useState('');
  const [managerPhone, setManagerPhone] = useState('');
  const [creditDays, setCreditDays] = useState('15');

  // Agregar vehículo a la cuenta seleccionada
  const [plate, setPlate] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('2022');
  const [km, setKm] = useState('');

  const activeFleet = fleets.find((f) => f.id === selectedFleetId) ?? fleets[0];

  const fleetOrders = useMemo(() => {
    if (!activeFleet) return [];
    const plates = new Set(activeFleet.vehicles.map((v) => v.plateNormalized));
    return orders.filter((o) => o.asset.plateNormalized && plates.has(o.asset.plateNormalized));
  }, [activeFleet, orders]);

  const fleetApprovedTotal = useMemo(
    () =>
      fleetOrders.reduce(
        (sum, o) =>
          sum +
          o.commercialLines
            .filter((l) => l.approvalState === 'APPROVED')
            .reduce((ls, l) => ls + l.quantity * l.unitPrice, 0),
        0
      ),
    [fleetOrders]
  );

  const fleetBalanceDue = useMemo(() => {
    const paid = fleetOrders.reduce(
      (sum, o) => sum + o.payments.reduce((ps, p) => ps + p.amount, 0),
      0
    );
    return Math.max(0, fleetApprovedTotal - paid);
  }, [fleetOrders, fleetApprovedTotal]);

  const filteredFleets = fleets.filter(
    (f) =>
      f.companyName.toLowerCase().includes(search.toLowerCase()) ||
      f.managerName.toLowerCase().includes(search.toLowerCase()) ||
      f.vehicles.some((v) => v.plateDisplay.toLowerCase().includes(search.toLowerCase()))
  );

  const handleCreateFleet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim() || !managerName.trim()) return;
    const created: FleetAccount = {
      id: `fleet-${Date.now()}`,
      companyName: companyName.trim(),
      ruc: ruc.trim() || 'Por registrar',
      managerName: managerName.trim(),
      managerWhatsapp: managerPhone.replace(/[^0-9]/g, '') || '593990000000',
      creditDays: Math.max(0, Number(creditDays) || 0),
      portalToken: `flota-${Math.random().toString(36).slice(2, 9)}`,
      vehicles: [],
    };
    onAddFleet(created);
    setSelectedFleetId(created.id);
    setCompanyName('');
    setRuc('');
    setManagerName('');
    setManagerPhone('');
    setShowNewFleet(false);
  };

  const handleAddVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFleet || !plate.trim() || !brand.trim()) return;
    const norm = normalizePlate(plate);
    const reading = Math.max(0, Number(km) || 0);
    onAddVehicleToFleet(activeFleet.id, {
      plateNormalized: norm,
      plateDisplay: formatPlateDisplay(plate),
      brand: brand.trim(),
      model: model.trim() || 'Vehículo',
      year: Number(year) || 2022,
      lastUsageReading: reading,
      usageUnit: 'KM',
      nextServiceKm: reading > 0 ? reading + 5000 : 5000,
      health: 'GREEN',
    });
    setPlate('');
    setBrand('');
    setModel('');
    setKm('');
  };

  const handleCopyPortal = (fleet: FleetAccount) => {
    const msg = [
      `Hola ${fleet.managerName}, desde *${workshopName}* te compartimos el portal consolidado de tus ${fleet.vehicles.length} vehículo(s) (${fleet.companyName}):`,
      `https://autored.ec/flota/${fleet.portalToken}`,
      `Incluye historial técnico por placa, estado de mantenimiento y próximo calendario RTV.`,
    ].join('\n');
    navigator.clipboard?.writeText(msg).catch(() => {});
    setCopiedId(fleet.id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            Flotas y Propietarios Multi-Vehículo
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Gestiona empresas y clientes particulares con varios autos. Listo para sincronizar historiales con AutoRed Garage sin exponer gastos privados.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewFleet((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Nueva cuenta / flota
        </button>
      </div>

      {showNewFleet && (
        <form
          onSubmit={handleCreateFleet}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900">
            Registrar Cuenta Multi-Vehículo o Flota
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Empresa o Familia (ej. Transportes Andinos)"
              className="sm:col-span-2 min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              required
            />
            <input
              type="text"
              value={ruc}
              onChange={(e) => setRuc(e.target.value)}
              placeholder="RUC o Cédula"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={managerName}
              onChange={(e) => setManagerName(e.target.value)}
              placeholder="Responsable / Propietario"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              required
            />
            <input
              type="tel"
              value={managerPhone}
              onChange={(e) => setManagerPhone(e.target.value)}
              placeholder="WhatsApp (099...)"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
            <input
              type="number"
              min={0}
              value={creditDays}
              onChange={(e) => setCreditDays(e.target.value)}
              placeholder="Días crédito (0 = contado)"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewFleet(false)}
              className="min-h-[42px] px-4 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              Crear cuenta
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Lista de cuentas */}
        <div className="lg:col-span-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar flota, dueño o placa..."
              className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-300 bg-white text-sm"
            />
          </div>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
            {filteredFleets.map((fleet) => {
              const selected = activeFleet?.id === fleet.id;
              return (
                <button
                  key={fleet.id}
                  type="button"
                  onClick={() => setSelectedFleetId(fleet.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono">{fleet.ruc}</span>
                    <span>{fleet.vehicles.length} vehículo(s)</span>
                  </div>
                  <p className="text-sm font-bold text-slate-950 mt-0.5">{fleet.companyName}</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {fleet.managerName}
                    {fleet.creditDays > 0 ? ` · Crédito ${fleet.creditDays} días` : ' · Contado'}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Vista consolidada de la cuenta seleccionada */}
        {activeFleet && (
          <div className="lg:col-span-8 space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Building2 className="w-4 h-4 text-blue-700" />
                    <span>RUC / ID {activeFleet.ruc}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {activeFleet.creditDays > 0
                        ? `Cuenta corriente ${activeFleet.creditDays} días`
                        : 'Pago al contado'}
                    </span>
                  </div>
                  <h2 className="text-xl font-bold text-slate-950 mt-1">
                    {activeFleet.companyName}
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Responsable: {activeFleet.managerName} · WhatsApp {activeFleet.managerWhatsapp}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyPortal(activeFleet)}
                  className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedId === activeFleet.id ? (
                    <Check className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  {copiedId === activeFleet.id ? 'Enlace copiado' : 'Enviar portal por WhatsApp'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <p className="text-xs text-slate-500">Vehículos activos</p>
                  <p className="text-xl font-mono font-bold text-slate-950 tabular-nums mt-0.5">
                    {activeFleet.vehicles.length}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Facturado / Aprobado</p>
                  <p className="text-xl font-mono font-bold text-slate-950 tabular-nums mt-0.5">
                    {formatUsd(fleetApprovedTotal)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Saldo por cobrar</p>
                  <p className="text-xl font-mono font-bold text-amber-700 tabular-nums mt-0.5">
                    {formatUsd(fleetBalanceDue)}
                  </p>
                </div>
              </div>
            </div>

            {/* Vehículos de la cuenta + Calendario RTV Ecuador */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Car className="w-4 h-4 text-slate-600" />
                  <h3 className="text-base font-bold text-slate-900">Parque Vehicular Vinculado</h3>
                </div>
                <span className="text-xs text-slate-500">Calendario RTV Ecuador automático</span>
              </div>

              <div className="divide-y divide-slate-100">
                {activeFleet.vehicles.map((veh) => {
                  const health = HEALTH_META[veh.health];
                  const linkedOrder = orders.find(
                    (o) => o.id === veh.activeOrderId || o.asset.plateNormalized === veh.plateNormalized
                  );
                  return (
                    <div
                      key={veh.plateNormalized}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-bold text-slate-950">
                            {veh.plateDisplay}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={health.className}>{health.label}</span>
                          <span aria-hidden="true">·</span>
                          <span>RTV Ecuador: {getEcuadorRtvMonth(veh.plateNormalized)}</span>
                        </div>
                        <p className="text-sm font-bold text-slate-900">
                          {veh.brand} {veh.model} ({veh.year})
                        </p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          Última lectura: {veh.lastUsageReading.toLocaleString('es-EC')} km
                          {veh.nextServiceKm
                            ? ` · Próx. servicio: ${veh.nextServiceKm.toLocaleString('es-EC')} km`
                            : ''}
                        </p>
                      </div>
                      {linkedOrder && (
                        <button
                          type="button"
                          onClick={() => onOpenOrder(linkedOrder.id)}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap self-start sm:self-auto"
                        >
                          Ver orden {linkedOrder.orderNumber}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Agregar vehículo adicional a la flota */}
              <form
                onSubmit={handleAddVehicle}
                className="p-4 bg-slate-50 border-t border-slate-200 space-y-2.5"
              >
                <p className="text-xs font-semibold text-slate-700">
                  Vincular otro vehículo a {activeFleet.companyName}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                  <input
                    type="text"
                    value={plate}
                    onChange={(e) => setPlate(e.target.value.toUpperCase())}
                    placeholder="Placa"
                    className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono uppercase"
                    required
                  />
                  <input
                    type="text"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Marca"
                    className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs"
                    required
                  />
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="Modelo"
                    className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="number"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    placeholder="Año"
                    className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
                  />
                  <input
                    type="number"
                    value={km}
                    onChange={(e) => setKm(e.target.value)}
                    placeholder="Km actual"
                    className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
                  >
                    Vincular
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