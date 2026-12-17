/* eslint-disable @next/next/no-img-element */
'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Camera, Download, Lock, Plus, Trash2, Wallet } from 'lucide-react';
import type {
  GarageExpenseCategory,
  GaragePrivateExpense,
  GarageVehicle,
} from '@/types/garage';
import { EXPENSE_CATEGORY_LABELS } from '@/utils/ecuadorRtv';
import { compressWorkshopImage } from '@/utils/imageCompression';
import { formatNumberEc, formatUsd } from '@/utils/whatsapp';

interface GarageExpensesViewProps {
  vehicles: GarageVehicle[];
  selectedAssetId: string; // 'ALL' o assetId específico
  expenses: GaragePrivateExpense[];
  onAddExpense: (expense: GaragePrivateExpense) => void;
  onDeleteExpense: (expenseId: string) => void;
  referenceDate: Date | null;
}

function createExpenseId(): string {
  return `gexp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export const GarageExpensesView: React.FC<GarageExpensesViewProps> = ({
  vehicles,
  selectedAssetId,
  expenses,
  onAddExpense,
  onDeleteExpense,
  referenceDate,
}) => {
  const activeVehicles = useMemo(() => vehicles.filter((v) => v.isActive), [vehicles]);
  const fileRef = useRef<HTMLInputElement>(null);

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | GarageExpenseCategory>('ALL');
  const [formAssetId, setFormAssetId] = useState<string>(activeVehicles[0]?.assetId ?? '');
  const [category, setCategory] = useState<GarageExpenseCategory>('FUEL');
  const [amount, setAmount] = useState('');
  const [odometer, setOdometer] = useState('');
  const [expenseDate, setExpenseDate] = useState('');
  const defaultDate = referenceDate ? referenceDate.toISOString().slice(0, 10) : '';
  const effectiveExpenseDate = expenseDate || defaultDate;
  const [notes, setNotes] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | undefined>(undefined);
  const [compressing, setCompressing] = useState(false);

  const effectiveAssetId =
    selectedAssetId !== 'ALL'
      ? selectedAssetId
      : formAssetId || activeVehicles[0]?.assetId || '';

  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((item) => {
        if (selectedAssetId !== 'ALL' && item.assetId !== selectedAssetId) return false;
        if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
        return true;
      })
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  }, [expenses, selectedAssetId, categoryFilter]);

  const totalAmount = useMemo(
    () => filteredExpenses.reduce((sum, item) => sum + item.amount, 0),
    [filteredExpenses]
  );

  const fuelTotal = useMemo(
    () =>
      filteredExpenses
        .filter((item) => item.category === 'FUEL')
        .reduce((sum, item) => sum + item.amount, 0),
    [filteredExpenses]
  );

  const fixedLegalTotal = useMemo(
    () =>
      filteredExpenses
        .filter(
          (item) =>
            item.category === 'INSURANCE_PREMIUM' || item.category === 'MATRICULACION_RTV'
        )
        .reduce((sum, item) => sum + item.amount, 0),
    [filteredExpenses]
  );

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<GarageExpenseCategory, number>();
    filteredExpenses.forEach((item) => {
      totals.set(item.category, (totals.get(item.category) ?? 0) + item.amount);
    });
    return Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
  }, [filteredExpenses]);

  const costPerKm = useMemo(() => {
    if (selectedAssetId === 'ALL') return null;
    const withOdo = filteredExpenses
      .filter((e) => typeof e.odometerReading === 'number' && e.odometerReading > 0)
      .sort((a, b) => (a.odometerReading ?? 0) - (b.odometerReading ?? 0));
    if (withOdo.length < 2) return null;
    const minKm = withOdo[0].odometerReading ?? 0;
    const maxKm = withOdo[withOdo.length - 1].odometerReading ?? 0;
    const deltaKm = maxKm - minKm;
    if (deltaKm < 50) return null;
    return totalAmount / deltaKm;
  }, [filteredExpenses, selectedAssetId, totalAmount]);

  const vehicleByAssetId = useMemo(() => {
    const map = new Map<string, GarageVehicle>();
    vehicles.forEach((v) => map.set(v.assetId, v));
    return map;
  }, [vehicles]);

  const handleUploadReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressWorkshopImage(file, 'Comprobante privado Garage', 1024, 0.72);
      setReceiptUrl(compressed.url);
    } finally {
      setCompressing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!effectiveAssetId || !Number.isFinite(numericAmount) || numericAmount <= 0) return;

    const parsedOdo = odometer.trim() ? Math.round(Number(odometer)) : undefined;
    const newExpense: GaragePrivateExpense = {
      id: createExpenseId(),
      assetId: effectiveAssetId,
      category,
      amount: Number(numericAmount.toFixed(2)),
      odometerReading:
        parsedOdo && Number.isFinite(parsedOdo) && parsedOdo > 0 ? parsedOdo : undefined,
      expenseDate: effectiveExpenseDate || new Date().toISOString().slice(0, 10),
      notes: notes.trim() || EXPENSE_CATEGORY_LABELS[category],
      receiptUrl,
      createdAt: new Date().toISOString(),
    };

    onAddExpense(newExpense);
    setAmount('');
    setOdometer('');
    setNotes('');
    setReceiptUrl(undefined);
  };

  const handleExportCsv = () => {
    const header = ['Fecha', 'Placa', 'Vehiculo', 'Categoria', 'Monto_USD', 'Odometro', 'Detalle'];
    const rows = filteredExpenses.map((item) => {
      const v = vehicleByAssetId.get(item.assetId);
      return [
        item.expenseDate,
        v?.plateDisplay ?? '',
        `"${v ? `${v.brand} ${v.model}` : 'Vehículo'}"`,
        EXPENSE_CATEGORY_LABELS[item.category],
        item.amount.toFixed(2),
        item.odometerReading ?? '',
        `"${item.notes.replace(/"/g, '""')}"`,
      ];
    });
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `autored-garage-gastos-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950 tracking-tight">Gastos Privados</h1>
          <p className="text-sm text-slate-600 mt-1 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            Registro personal aislado: ningún taller de la red tiene acceso a estos montos.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-blue-700" />
          Exportar CSV personal
        </button>
      </div>

      {/* KPIs de gasto */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-950 text-white rounded-xl p-4">
          <p className="text-xs text-slate-300">Total filtrado</p>
          <p className="text-2xl font-mono font-bold tabular-nums mt-1">
            {formatUsd(totalAmount)}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">{filteredExpenses.length} registros</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Combustible</p>
          <p className="text-2xl font-mono font-bold text-slate-950 tabular-nums mt-1">
            {formatUsd(fuelTotal)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Seguro + Matrícula/RTV</p>
          <p className="text-2xl font-mono font-bold text-slate-950 tabular-nums mt-1">
            {formatUsd(fixedLegalTotal)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Costo estimado / km</p>
          <p className="text-2xl font-mono font-bold text-slate-950 tabular-nums mt-1">
            {costPerKm !== null ? `$${costPerKm.toFixed(2)}` : '—'}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {selectedAssetId === 'ALL'
              ? 'Selecciona 1 vehículo'
              : 'Requiere ≥2 lecturas de km'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Formulario rápido de registro */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start"
        >
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-blue-700" />
            <h2 className="text-base font-bold text-slate-950">Registrar gasto</h2>
          </div>

          {selectedAssetId === 'ALL' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Vehículo</label>
              <select
                value={effectiveAssetId}
                onChange={(e) => setFormAssetId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {activeVehicles.map((v) => (
                  <option key={v.assetId} value={v.assetId}>
                    {v.plateDisplay} · {v.nickname} ({v.brand} {v.model})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Categoría</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as GarageExpenseCategory)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {(Object.keys(EXPENSE_CATEGORY_LABELS) as GarageExpenseCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {EXPENSE_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Monto (USD) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Fecha</label>
              <input
                type="date"
                value={effectiveExpenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Km / hrs (opcional)
              </label>
              <input
                type="number"
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
                placeholder="Ej. 64320"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Descripción / nota privada
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Tanque lleno Súper Primax, peaje Ruta Viva..."
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleUploadReceipt}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={compressing}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Camera className="w-4 h-4 text-slate-500" />
              {compressing
                ? 'Comprimiendo...'
                : receiptUrl
                  ? 'Cambiar foto recibo'
                  : 'Adjuntar foto recibo'}
            </button>
            {receiptUrl && (
              <span className="text-xs font-semibold text-emerald-700">Recibo listo</span>
            )}
          </div>

          <button
            type="submit"
            className="w-full min-h-[46px] rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Guardar gasto privado
          </button>
        </form>

        {/* Desglose + historial */}
        <div className="lg:col-span-7 space-y-4">
          {categoryBreakdown.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Distribución por categoría</h2>
              <div className="space-y-2.5">
                {categoryBreakdown.map(([cat, value]) => {
                  const pct = totalAmount > 0 ? Math.round((value / totalAmount) * 100) : 0;
                  return (
                    <div key={cat} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-700">
                          {EXPENSE_CATEGORY_LABELS[cat]}
                        </span>
                        <span className="font-mono font-semibold text-slate-950 tabular-nums">
                          {formatUsd(value)} · {pct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-700"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-950">Historial de movimientos</h2>
              <select
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as 'ALL' | GarageExpenseCategory)
                }
                className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="ALL">Todas las categorías</option>
                {(Object.keys(EXPENSE_CATEGORY_LABELS) as GarageExpenseCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {EXPENSE_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            {filteredExpenses.length === 0 ? (
              <p className="p-6 text-sm text-slate-500 text-center">
                No hay gastos registrados para este filtro.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredExpenses.map((item) => {
                  const vehicle = vehicleByAssetId.get(item.assetId);
                  return (
                    <div
                      key={item.id}
                      className="p-4 flex items-start justify-between gap-3 hover:bg-slate-50/70"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono text-slate-700">{item.expenseDate}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {vehicle?.plateDisplay ?? 'Vehículo'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-blue-800">
                            {EXPENSE_CATEGORY_LABELS[item.category]}
                          </span>
                        </div>
                        <p className="text-sm text-slate-900">{item.notes}</p>
                        {item.odometerReading && (
                          <p className="text-xs font-mono text-slate-500">
                            Odómetro: {formatNumberEc(item.odometerReading)} km
                          </p>
                        )}
                        {item.receiptUrl && (
                          <img
                            src={item.receiptUrl}
                            alt="Comprobante de gasto"
                            className="mt-2 h-20 w-32 object-cover rounded-lg border border-slate-200"
                          />
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-sm font-mono font-bold text-slate-950 tabular-nums">
                          {formatUsd(item.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteExpense(item.id)}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50"
                          aria-label="Eliminar gasto"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};