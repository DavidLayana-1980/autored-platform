'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Package, Plus, Search } from 'lucide-react';
import { INITIAL_WAREHOUSES, InventoryItemWithWarehouse } from '@/data/seedExtended';
import { InventoryMovement } from '@/types/autored-extended';
import { formatUsd } from '@/utils/whatsapp';

function createInventoryItemId(): string {
  return `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

interface InventoryViewProps {
  items: InventoryItemWithWarehouse[];
  movements: InventoryMovement[];
  onAddItem: (item: InventoryItemWithWarehouse) => void;
  onRegisterPurchase: (
    itemId: string,
    quantity: number,
    unitCost: number,
    notes: string
  ) => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  items,
  movements,
  onAddItem,
  onRegisterPurchase,
}) => {
  const [tab, setTab] = useState<'STOCK' | 'KARDEX'>('STOCK');
  const [warehouseFilter, setWarehouseFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);

  // Nuevo producto
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Frenos');
  const [brand, setBrand] = useState('');
  const [warehouse, setWarehouse] = useState(INITIAL_WAREHOUSES[0]);
  const [stockOnHand, setStockOnHand] = useState('4');
  const [minStockAlert, setMinStockAlert] = useState('2');
  const [averageCost, setAverageCost] = useState('');
  const [salePrice, setSalePrice] = useState('');

  // Registro rápido de compra / ingreso
  const [purchaseItemId, setPurchaseItemId] = useState<string>(items[0]?.id ?? '');
  const [purchaseQty, setPurchaseQty] = useState('5');
  const [purchaseCost, setPurchaseCost] = useState('');
  const [purchaseNotes, setPurchaseNotes] = useState('');

  const lowStockCount = useMemo(
    () => items.filter((i) => i.stockOnHand <= i.minStockAlert).length,
    [items]
  );

  const inventoryValue = useMemo(
    () => items.reduce((sum, i) => sum + i.stockOnHand * i.averageCost, 0),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (warehouseFilter !== 'ALL' && item.warehouse !== warehouseFilter) return false;
      if (!q) return true;
      return (
        item.sku.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.compatibleModels.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q)
      );
    });
  }, [items, warehouseFilter, search]);

  const handleCreateItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sku.trim() || !name.trim()) return;
    onAddItem({
      id: createInventoryItemId(),
      sku: sku.trim().toUpperCase(),
      name: name.trim(),
      category,
      brand: brand.trim() || 'Genérico',
      compatibleModels: 'Vehículos multimarca',
      unit: 'UND',
      stockOnHand: Math.max(0, Number(stockOnHand) || 0),
      minStockAlert: Math.max(0, Number(minStockAlert) || 1),
      averageCost: Math.max(0, Number(averageCost) || 0),
      salePrice: Math.max(0, Number(salePrice) || 0),
      defaultWarrantyMonths: 6,
      warehouse,
    });
    setSku('');
    setName('');
    setBrand('');
    setStockOnHand('4');
    setMinStockAlert('2');
    setAverageCost('');
    setSalePrice('');
    setShowNewForm(false);
  };

  const handlePurchaseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(purchaseQty);
    if (!purchaseItemId || !qty || qty <= 0) return;
    const item = items.find((i) => i.id === purchaseItemId);
    const unitCost = purchaseCost ? Number(purchaseCost) : item?.averageCost ?? 0;
    onRegisterPurchase(
      purchaseItemId,
      qty,
      unitCost,
      purchaseNotes.trim() || 'Compra / reposición de bodega'
    );
    setPurchaseQty('5');
    setPurchaseCost('');
    setPurchaseNotes('');
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">Inventario, Bodegas y Kardex</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Solo descuenta stock en líneas marcadas como <strong>Repuesto del taller</strong>; los
            repuestos de terceros o traídos por el cliente jamás descuadran tu inventario.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewForm((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Nuevo repuesto
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Referencias activas</p>
          <p className="text-2xl font-mono font-bold text-slate-950 tabular-nums mt-1">
            {items.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Valorizado en bodega</p>
          <p className="text-2xl font-mono font-bold text-slate-950 tabular-nums mt-1">
            {formatUsd(inventoryValue)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">En stock mínimo</p>
          <p className="text-2xl font-mono font-bold text-amber-700 tabular-nums mt-1">
            {lowStockCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Movimientos Kardex</p>
          <p className="text-2xl font-mono font-bold text-slate-950 tabular-nums mt-1">
            {movements.length}
          </p>
        </div>
      </div>

      {/* Formulario Nuevo Repuesto */}
      {showNewForm && (
        <form
          onSubmit={handleCreateItem}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900">Registrar Repuesto en Bodega</h2>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="Código / SKU (ej. FIL-ACE-01)"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono uppercase"
              required
            />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre del repuesto"
              className="sm:col-span-2 min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              required
            />
            <input
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Marca (ej. Bosch)"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
            <select
              value={warehouse}
              onChange={(e) => setWarehouse(e.target.value)}
              className="col-span-2 sm:col-span-1 min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {INITIAL_WAREHOUSES.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Categoría"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
            />
            <input
              type="number"
              min={0}
              value={stockOnHand}
              onChange={(e) => setStockOnHand(e.target.value)}
              placeholder="Stock inicial"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
            <input
              type="number"
              min={0}
              value={minStockAlert}
              onChange={(e) => setMinStockAlert(e.target.value)}
              placeholder="Alerta mín."
              aria-label="Alerta stock mínimo"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
            <input
              type="number"
              step="0.01"
              value={averageCost}
              onChange={(e) => setAverageCost(e.target.value)}
              placeholder="Costo USD"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
            <input
              type="number"
              step="0.01"
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              placeholder="PVP USD"
              className="min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="min-h-[42px] px-4 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              Guardar en stock
            </button>
          </div>
        </form>
      )}

      {/* Tabs Stock vs Kardex + Filtros */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('STOCK')}
            className={`min-h-[38px] px-4 rounded-md text-xs font-semibold whitespace-nowrap ${
              tab === 'STOCK' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
            }`}
          >
            Existencias por bodega
          </button>
          <button
            type="button"
            onClick={() => setTab('KARDEX')}
            className={`min-h-[38px] px-4 rounded-md text-xs font-semibold whitespace-nowrap ${
              tab === 'KARDEX' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
            }`}
          >
            Kardex auditable ({movements.length})
          </button>
        </div>

        {tab === 'STOCK' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar SKU, modelo o repuesto..."
                className="min-h-[42px] pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-sm"
              />
            </div>
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              className="min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-sm"
            >
              <option value="ALL">Todas las bodegas</option>
              {INITIAL_WAREHOUSES.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Vista Existencias + Compra rápida */}
      {tab === 'STOCK' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="divide-y divide-slate-100">
              {filteredItems.map((item) => {
                const isLow = item.stockOnHand <= item.minStockAlert;
                return (
                  <div
                    key={item.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-900">{item.sku}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.warehouse}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.brand}</span>
                      </div>
                      <p className="text-sm font-bold text-slate-950">{item.name}</p>
                      <p className="text-xs text-slate-500 truncate">{item.compatibleModels}</p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0">
                      <div className="text-left sm:text-right">
                        <p className="text-xs text-slate-500">Costo / PVP</p>
                        <p className="text-xs font-mono tabular-nums text-slate-900">
                          {formatUsd(item.averageCost)} / <strong>{formatUsd(item.salePrice)}</strong>
                        </p>
                      </div>
                      <div className="text-right min-w-[82px]">
                        <p
                          className={`text-base font-mono font-bold tabular-nums flex items-center justify-end gap-1 ${
                            isLow ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {isLow && <AlertTriangle className="w-4 h-4" />}
                          {item.stockOnHand} {item.unit}
                        </p>
                        <p className="text-[11px] text-slate-500">Mín. {item.minStockAlert}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handlePurchaseSubmit}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start"
          >
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-blue-700" />
              <h2 className="text-base font-bold text-slate-900">Registrar Compra / Ingreso</h2>
            </div>
            <p className="text-xs text-slate-500">
              Recalcula automáticamente el costo promedio ponderado y registra entrada en el Kardex.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Repuesto</label>
              <select
                value={purchaseItemId}
                onChange={(e) => setPurchaseItemId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.sku} — {item.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Cantidad</label>
                <input
                  type="number"
                  min={1}
                  value={purchaseQty}
                  onChange={(e) => setPurchaseQty(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Costo unit. (USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={purchaseCost}
                  onChange={(e) => setPurchaseCost(e.target.value)}
                  placeholder="Opcional"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Factura / Proveedor
              </label>
              <input
                type="text"
                value={purchaseNotes}
                onChange={(e) => setPurchaseNotes(e.target.value)}
                placeholder="Ej. Fact. #001-889 Importadora 10 de Agosto"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[46px] rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
            >
              Ingresar a bodega
            </button>
          </form>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
          {movements.map((mov) => {
            const isOut = mov.quantityDelta < 0;
            return (
              <div
                key={mov.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">{mov.sku}</span>
                    <span aria-hidden="true">·</span>
                    <span>{mov.orderNumber ? `Orden ${mov.orderNumber}` : 'Movimiento bodega'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{mov.createdAt.slice(0, 10)}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{mov.itemName}</p>
                  <p className="text-xs text-slate-500">{mov.notes}</p>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <span
                    className={`text-sm font-mono font-bold tabular-nums flex items-center gap-1 ${
                      isOut ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {isOut ? (
                      <ArrowDownRight className="w-4 h-4" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4" />
                    )}
                    {mov.quantityDelta > 0 ? `+${mov.quantityDelta}` : mov.quantityDelta}
                  </span>
                  <span className="text-xs font-mono text-slate-600 tabular-nums">
                    Saldo: <strong>{mov.balanceAfter}</strong>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};