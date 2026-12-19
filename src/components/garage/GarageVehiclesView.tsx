'use client';

import React, { useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Gauge,
  Plus,
  Share2,
  ShieldCheck,
  Unlink,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import type { AssetType, UsageUnit } from '@/types/autored';
import type {
  GarageActiveWorkshopOrder,
  GarageAlert,
  GaragePrivateExpense,
  GarageVehicle,
} from '@/types/garage';
import {
  ECUADOR_MONTH_NAMES,
  getRtvMonthFromPlate,
  getRtvScheduleForVehicle,
} from '@/utils/ecuadorRtv';
import {
  buildWhatsAppUrl,
  formatNumberEc,
  formatPlateDisplay,
  formatUsd,
  getAppBaseUrl,
  normalizePlate,
} from '@/utils/whatsapp';

interface GarageVehiclesViewProps {
  vehicles: GarageVehicle[];
  expenses: GaragePrivateExpense[];
  alerts: GarageAlert[];
  workshopOrders: GarageActiveWorkshopOrder[];
  onAddVehicle: (vehicle: GarageVehicle) => void;
  onUpdateVehicle: (vehicle: GarageVehicle) => void;
  onJumpToSection: (
    section: 'EXPENSES' | 'VAULT' | 'PASSPORT' | 'DIRECTORY',
    assetId: string
  ) => void;
  referenceDate: Date | null;
}

const ASSET_TYPE_LABELS: Record<Exclude<AssetType, 'STANDALONE_PART'>, string> = {
  VEHICLE_LIGHT: 'Auto / SUV / Camioneta',
  VEHICLE_HEAVY: 'Camión / Bus / Pesado',
  MOTORCYCLE: 'Motocicleta',
  MACHINERY: 'Maquinaria',
};

function createGarageId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export const GarageVehiclesView: React.FC<GarageVehiclesViewProps> = ({
  vehicles,
  expenses,
  alerts,
  workshopOrders,
  onAddVehicle,
  onUpdateVehicle,
  onJumpToSection,
  referenceDate,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [editingKmId, setEditingKmId] = useState<string | null>(null);
  const [kmDraft, setKmDraft] = useState('');
  const [transferVehicle, setTransferVehicle] = useState<GarageVehicle | null>(null);
  const [copiedTransferLink, setCopiedTransferLink] = useState(false);

  // Formulario nuevo vehículo
  const [nickname, setNickname] = useState('');
  const [assetType, setAssetType] =
    useState<Exclude<AssetType, 'STANDALONE_PART'>>('VEHICLE_LIGHT');
  const [plate, setPlate] = useState('');
  const [vin, setVin] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [fuelType, setFuelType] = useState('Gasolina');
  const [color, setColor] = useState('');
  const [usageUnit, setUsageUnit] = useState<UsageUnit>('KM');
  const [currentUsage, setCurrentUsage] = useState('');
  const [nextServiceKm, setNextServiceKm] = useState('');

  const activeVehicles = useMemo(() => vehicles.filter((v) => v.isActive), [vehicles]);
  const archivedVehicles = useMemo(() => vehicles.filter((v) => !v.isActive), [vehicles]);
  const visibleVehicles = showArchived ? archivedVehicles : activeVehicles;

  const openAlertsCount = useMemo(
    () => alerts.filter((a) => !a.isResolved).length,
    [alerts]
  );

  const pendingApprovalsCount = useMemo(
    () =>
      workshopOrders.reduce(
        (acc, order) =>
          acc + order.lines.filter((line) => line.approvalState === 'PENDING').length,
        0
      ),
    [workshopOrders]
  );

  const totalPrivateSpend = useMemo(
    () => expenses.reduce((acc, item) => acc + item.amount, 0),
    [expenses]
  );

  const detectedRtvMonth = getRtvMonthFromPlate(plate);
  const currentYear = referenceDate ? referenceDate.getFullYear() : 2026;

  const handleCreateVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPlate = normalizePlate(plate);
    if (!brand.trim() || !model.trim() || !cleanPlate) return;

    const reading = Math.max(0, Math.round(Number(currentUsage) || 0));
    const parsedNextKm = nextServiceKm.trim() ? Math.round(Number(nextServiceKm)) : undefined;
    const displayPlate = formatPlateDisplay(cleanPlate);
    const assetId = createGarageId('asset-garage');

    const created: GarageVehicle = {
      id: createGarageId('gv'),
      assetId,
      nickname: nickname.trim() || `${brand.trim()} ${model.trim()}`,
      assetType,
      plateDisplay: displayPlate,
      plateNormalized: cleanPlate,
      vin: vin.trim().toUpperCase() || undefined,
      brand: brand.trim(),
      model: model.trim(),
      year: Math.max(1960, Math.min(2035, Number(year) || currentYear)),
      fuelType: fuelType.trim() || 'Gasolina',
      color: color.trim() || 'Sin definir',
      currentUsageReading: reading,
      usageUnit,
      nextServiceKm:
        parsedNextKm && Number.isFinite(parsedNextKm) && parsedNextKm > 0
          ? parsedNextKm
          : undefined,
      rtvCalendarMonth: getRtvMonthFromPlate(cleanPlate),
      isActive: true,
      allowWorkshopHistorySync: true,
      passportToken: createGarageId(`pass-${cleanPlate.toLowerCase()}`),
    };

    onAddVehicle(created);
    setNickname('');
    setPlate('');
    setVin('');
    setBrand('');
    setModel('');
    setColor('');
    setCurrentUsage('');
    setNextServiceKm('');
    setShowAddForm(false);
  };

  const handleSaveKm = (vehicle: GarageVehicle) => {
    const parsed = Math.max(0, Math.round(Number(kmDraft) || 0));
    if (parsed <= 0) {
      setEditingKmId(null);
      return;
    }
    onUpdateVehicle({
      ...vehicle,
      currentUsageReading: parsed,
    });
    setEditingKmId(null);
  };

  const handleConfirmVehicleSold = (vehicle: GarageVehicle) => {
    onUpdateVehicle({
      ...vehicle,
      isActive: false,
      allowWorkshopHistorySync: false,
    });
    setTransferVehicle(null);
  };

  return (
    <div className="space-y-6">
      {/* Encabezado y acción principal */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950 tracking-tight">Mi Garage</h1>
          <p className="text-sm text-slate-600 mt-1">
            Control privado multi-vehículo: kilometraje, RTV Ecuador, gastos y conexión con talleres.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {archivedVehicles.length > 0 && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className="min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {showArchived
                ? `Ver activos (${activeVehicles.length})`
                : `Vendidos / archivados (${archivedVehicles.length})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 flex items-center gap-2 whitespace-nowrap"
          >
            {showAddForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {showAddForm ? 'Cerrar formulario' : 'Agregar vehículo'}
          </button>
        </div>
      </div>

      {/* KPIs consolidados del propietario */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Vehículos activos</p>
          <p className="text-2xl font-mono font-bold text-slate-950 tabular-nums mt-1">
            {activeVehicles.length}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">En tu cuenta personal</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Alertas pendientes</p>
          <p
            className={`text-2xl font-mono font-bold tabular-nums mt-1 ${
              openAlertsCount > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {openAlertsCount}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">RTV, seguro y servicios</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Ítems por aprobar</p>
          <p
            className={`text-2xl font-mono font-bold tabular-nums mt-1 ${
              pendingApprovalsCount > 0 ? 'text-blue-700' : 'text-slate-950'
            }`}
          >
            {pendingApprovalsCount}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Presupuestos de talleres</p>
        </div>
        <div className="bg-slate-950 text-white rounded-xl p-4">
          <p className="text-xs text-slate-300">Gasto privado registrado</p>
          <p className="text-2xl font-mono font-bold tabular-nums mt-1">
            {formatUsd(totalPrivateSpend)}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">Visible solo para ti</p>
        </div>
      </div>

      {/* Formulario para vincular un nuevo vehículo al Garage */}
      {showAddForm && (
        <form
          onSubmit={handleCreateVehicle}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-950">Agregar vehículo a Mi Garage</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                El calendario RTV Ecuador se calcula automáticamente con el último dígito de la placa.
              </p>
            </div>
            {detectedRtvMonth && (
              <span className="text-xs font-semibold text-blue-800">
                RTV Ecuador: {ECUADOR_MONTH_NAMES[detectedRtvMonth]}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Placa *</label>
              <input
                type="text"
                required
                value={plate}
                onChange={(e) => setPlate(e.target.value.toUpperCase())}
                placeholder="Ej. PBA-7412"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tipo de vehículo
              </label>
              <select
                value={assetType}
                onChange={(e) => {
                  const nextType = e.target.value as Exclude<AssetType, 'STANDALONE_PART'>;
                  setAssetType(nextType);
                  setUsageUnit(nextType === 'MACHINERY' ? 'ENGINE_HOURS' : 'KM');
                }}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {(Object.keys(ASSET_TYPE_LABELS) as Array<Exclude<AssetType, 'STANDALONE_PART'>>).map(
                  (key) => (
                    <option key={key} value={key}>
                      {ASSET_TYPE_LABELS[key]}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alias / apodo (opcional)
              </label>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Ej. Auto familiar, Camioneta finca"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Marca *</label>
              <input
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Ej. Toyota, Kia, Chevrolet"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Modelo *</label>
              <input
                type="text"
                required
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="Ej. Hilux 2.4, Sportage, Sail"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Año</label>
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {usageUnit === 'ENGINE_HOURS' ? 'Horómetro actual (hrs)' : 'Kilometraje actual'}
              </label>
              <input
                type="number"
                value={currentUsage}
                onChange={(e) => setCurrentUsage(e.target.value)}
                placeholder="Ej. 48500"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Próximo mantenimiento ({usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'})
              </label>
              <input
                type="number"
                value={nextServiceKm}
                onChange={(e) => setNextServiceKm(e.target.value)}
                placeholder="Ej. 50000"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Combustible / color
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={fuelType}
                  onChange={(e) => setFuelType(e.target.value)}
                  placeholder="Gasolina"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                />
                <input
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="Blanco"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              VIN / Chasis (opcional — enriquecimiento progresivo)
            </label>
            <input
              type="text"
              value={vin}
              onChange={(e) => setVin(e.target.value.toUpperCase())}
              placeholder="17 caracteres (puedes agregarlo después)"
              className="w-full sm:max-w-md min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono uppercase"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[44px] px-4 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
            >
              Guardar en Mi Garage
            </button>
          </div>
        </form>
      )}

      {/* Tarjetas de vehículos */}
      {visibleVehicles.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <Car className="w-9 h-9 text-slate-400 mx-auto" />
          <p className="text-base font-bold text-slate-900">
            {showArchived
              ? 'No tienes vehículos archivados o vendidos.'
              : 'Agrega tu primera placa en 10 segundos'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {showArchived
              ? 'Cuando vendas un vehículo, aparecerá aquí conservando tus gastos históricos de forma privada.'
              : 'Calculamos automáticamente tu mes de RTV / matriculación Ecuador y sincronizamos el Pasaporte Técnico cuando visites talleres AutoRed.'}
          </p>
          {!showArchived && (
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="min-h-[44px] px-5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Agregar mi primer vehículo
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleVehicles.map((vehicle) => {
            const rtv = getRtvScheduleForVehicle(
              vehicle.plateDisplay,
              vehicle.rtvCompletedYear,
              referenceDate
            );
            const vehicleExpenses = expenses
              .filter((e) => e.assetId === vehicle.assetId)
              .reduce((sum, e) => sum + e.amount, 0);
            const vehicleAlerts = alerts.filter(
              (a) => a.assetId === vehicle.assetId && !a.isResolved
            );
            const activeOrder = workshopOrders.find((o) => o.assetId === vehicle.assetId);
            const pendingLines = activeOrder
              ? activeOrder.lines.filter((l) => l.approvalState === 'PENDING').length
              : 0;
            const unitLabel = vehicle.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km';
            const remainingToService =
              vehicle.nextServiceKm !== undefined
                ? vehicle.nextServiceKm - vehicle.currentUsageReading
                : null;

            const rtvColor =
              rtv.status === 'AL_DIA'
                ? 'text-emerald-700'
                : rtv.status === 'REZAGADO' || rtv.status === 'ESTE_MES'
                  ? 'text-red-700'
                  : rtv.status === 'PROXIMO_MES'
                    ? 'text-amber-700'
                    : 'text-slate-600';

            return (
              <div
                key={vehicle.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Cabecera del vehículo */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-base font-bold text-slate-950 tracking-wide">
                          {vehicle.plateDisplay}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-sm font-semibold text-slate-900">
                          {vehicle.nickname}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        {vehicle.brand} {vehicle.model} {vehicle.year} · {vehicle.fuelType} ·{' '}
                        {vehicle.color}
                      </p>
                      {vehicle.vin && (
                        <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                          VIN {vehicle.vin}
                        </p>
                      )}
                    </div>

                    {pendingLines > 0 && (
                      <button
                        type="button"
                        onClick={() => onJumpToSection('PASSPORT', vehicle.assetId)}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800 whitespace-nowrap hover:bg-blue-100"
                      >
                        {pendingLines} por aprobar
                      </button>
                    )}
                  </div>

                  {/* Lectura actual + próximo mantenimiento */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                    <div className="bg-slate-50 rounded-lg p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                          <Gauge className="w-3.5 h-3.5" />
                          Lectura actual
                        </span>
                        {editingKmId !== vehicle.id && vehicle.isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingKmId(vehicle.id);
                              setKmDraft(String(vehicle.currentUsageReading));
                            }}
                            className="text-[11px] font-semibold text-blue-700 hover:underline"
                          >
                            Actualizar
                          </button>
                        )}
                      </div>
                      {editingKmId === vehicle.id ? (
                        <div className="flex items-center gap-1.5 mt-1.5">
                          <input
                            type="number"
                            value={kmDraft}
                            onChange={(e) => setKmDraft(e.target.value)}
                            className="w-full min-h-[36px] px-2 rounded border border-slate-300 bg-white text-sm font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveKm(vehicle)}
                            className="min-h-[36px] px-2.5 rounded bg-slate-900 text-white text-xs font-semibold"
                          >
                            OK
                          </button>
                        </div>
                      ) : (
                        <p className="text-base font-mono font-bold text-slate-950 tabular-nums mt-1">
                          {formatNumberEc(vehicle.currentUsageReading)} {unitLabel}
                        </p>
                      )}
                      {remainingToService !== null && (
                        <p
                          className={`text-[11px] mt-1 ${
                            remainingToService <= 1000
                              ? 'text-amber-700 font-semibold'
                              : 'text-slate-500'
                          }`}
                        >
                          {remainingToService <= 0
                            ? `Servicio vencido hace ${formatNumberEc(Math.abs(remainingToService))} ${unitLabel}`
                            : `Próximo servicio en ${formatNumberEc(remainingToService)} ${unitLabel}`}
                        </p>
                      )}
                    </div>

                    {/* Calendario RTV Ecuador */}
                    <div className="bg-slate-50 rounded-lg p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          Matriculación / RTV
                        </span>
                        {vehicle.isActive && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateVehicle({
                                ...vehicle,
                                rtvCompletedYear:
                                  vehicle.rtvCompletedYear === currentYear
                                    ? currentYear - 1
                                    : currentYear,
                              })
                            }
                            className="text-[11px] font-semibold text-blue-700 hover:underline"
                          >
                            {vehicle.rtvCompletedYear === currentYear
                              ? 'Desmarcar'
                              : `Marcar ${currentYear}`}
                          </button>
                        )}
                      </div>
                      <p className={`text-sm font-semibold mt-1 flex items-center gap-1.5 ${rtvColor}`}>
                        {rtv.status === 'AL_DIA' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                        {rtv.label}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Gasto privado acumulado:{' '}
                        <span className="font-mono font-semibold text-slate-800">
                          {formatUsd(vehicleExpenses)}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Controles de privacidad / transferencia */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateVehicle({
                          ...vehicle,
                          allowWorkshopHistorySync: !vehicle.allowWorkshopHistorySync,
                        })
                      }
                      className="flex items-center gap-1.5 hover:text-slate-950"
                    >
                      <ShieldCheck
                        className={`w-4 h-4 ${
                          vehicle.allowWorkshopHistorySync ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      />
                      <span>
                        Pasaporte técnico:{' '}
                        <strong className="text-slate-900">
                          {vehicle.allowWorkshopHistorySync ? 'Sincronizado' : 'Pausado'}
                        </strong>
                      </span>
                    </button>

                    {vehicle.isActive ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCopiedTransferLink(false);
                          setTransferVehicle(vehicle);
                        }}
                        className="flex items-center gap-1 text-slate-600 hover:text-blue-700 font-semibold"
                        title="Desvincular por venta y entregar Pasaporte Técnico al comprador"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        Vendí este vehículo
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateVehicle({
                            ...vehicle,
                            isActive: true,
                            allowWorkshopHistorySync: true,
                          })
                        }
                        className="flex items-center gap-1 text-blue-700 hover:underline font-semibold"
                      >
                        Reactivar en Garage
                      </button>
                    )}
                  </div>
                </div>

                {/* Acciones rápidas por vehículo */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => onJumpToSection('EXPENSES', vehicle.assetId)}
                    className="min-h-[42px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5"
                  >
                    <Wallet className="w-3.5 h-3.5 text-slate-600" />
                    Gastos
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToSection('VAULT', vehicle.assetId)}
                    className="min-h-[42px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5"
                  >
                    <Bell className="w-3.5 h-3.5 text-slate-600" />
                    Bóveda ({vehicleAlerts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToSection('PASSPORT', vehicle.assetId)}
                    className="min-h-[42px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5 text-blue-700" />
                    Pasaporte
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToSection('DIRECTORY', vehicle.assetId)}
                    className="min-h-[42px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    Pedir cita
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Transferencia Segura por Venta */}
      {transferVehicle && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setTransferVehicle(null)}
        >
          <div
            className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-950">
                  Transferencia segura · {transferVehicle.plateDisplay}
                </h2>
                <p className="text-xs text-slate-500">
                  {transferVehicle.brand} {transferVehicle.model} {transferVehicle.year}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTransferVehicle(null)}
                aria-label="Cerrar"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-1.5">
                <p className="font-bold text-emerald-950">Privacidad protegida al 100%</p>
                <ul className="list-disc pl-4 space-y-1 text-emerald-900">
                  <li>
                    Tus <strong>gastos privados, recibos y bóveda de documentos</strong> nunca pasan
                    al comprador (quedan archivados solo para ti).
                  </li>
                  <li>
                    Al marcarlo vendido, dejarás de recibir nuevas órdenes de taller de esta placa.
                  </li>
                  <li>
                    El nuevo comprador hereda únicamente el <strong>Pasaporte Técnico Capa 1</strong>{' '}
                    al registrar la placa {transferVehicle.plateDisplay} en su propio AutoRed Garage.
                  </li>
                </ul>
              </div>

              {transferVehicle.passportToken && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                  <p className="font-semibold text-slate-900">
                    Envía el Pasaporte Técnico al comprador antes de cerrar:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={buildWhatsAppUrl(
                        null,
                        [
                          `Hola, aquí tienes el Pasaporte Técnico Verificado de tu nuevo ${transferVehicle.brand} ${transferVehicle.model} ${transferVehicle.year} (Placa ${transferVehicle.plateDisplay}):`,
                          `${getAppBaseUrl()}/p/${transferVehicle.passportToken}`,
                          `Puedes registrar la placa gratis en ${getAppBaseUrl()}/garage para seguir su historial y alertas RTV Ecuador.`,
                        ].join('\n')
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 inline-flex items-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Enviar por WhatsApp al comprador
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard
                          ?.writeText(`${getAppBaseUrl()}/p/${transferVehicle.passportToken}`)
                          .catch(() => {});
                        setCopiedTransferLink(true);
                      }}
                      className="min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5"
                    >
                      {copiedTransferLink ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          Enlace copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar enlace
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransferVehicle(null)}
                className="min-h-[42px] px-4 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleConfirmVehicleSold(transferVehicle)}
                className="min-h-[42px] px-4 rounded-lg bg-slate-950 text-white text-xs font-semibold hover:bg-slate-800"
              >
                Confirmar venta y archivar vehículo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};