'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  ClipboardList,
  CloudOff,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Sliders,
  Wrench,
} from 'lucide-react';
import { ClientApprovalView } from '@/components/ClientApprovalView';
import { OnboardingModal } from '@/components/OnboardingModal';
import { PartnerGuestLinkView } from '@/components/PartnerGuestLinkView';
import { PrivateLibraryView } from '@/components/PrivateLibraryView';
import { QuickReceptionModal } from '@/components/QuickReceptionModal';
import { VehiclePassportView } from '@/components/VehiclePassportView';
import { WorkOrderDetail } from '@/components/WorkOrderDetail';
import { ORDER_STATUS_LABELS, WORKSHOP_PRESETS } from '@/data/presets';
import {
  HISTORICAL_PASSPORT_ENTRIES,
  INITIAL_ORDERS,
  INITIAL_PRIVATE_LIBRARY,
} from '@/data/seedOrders';
import {
  ApprovalState,
  PrivateLibraryDoc,
  SubWorkOrder,
  WorkOrder,
  WorkshopProfile,
} from '@/types/autored';
import { formatUsd, normalizePlate } from '@/utils/whatsapp';

const STORAGE_KEYS = {
  orders: 'autored_ecuador_orders_v1',
  profile: 'autored_ecuador_profile_v1',
  library: 'autored_ecuador_library_v1',
};

type MainSection = 'ORDERS' | 'SUBORDERS' | 'LIBRARY';

type ActiveRoute =
  | { type: 'SECTION'; section: MainSection }
  | { type: 'ORDER_DETAIL'; orderId: string }
  | { type: 'CLIENT_LINK'; orderId: string }
  | { type: 'PASSPORT_LINK'; orderId: string }
  | { type: 'PARTNER_GUEST_LINK'; orderId: string; subOrderId: string };

type OrderFilter = 'ALL' | 'ACTIVE' | 'AWAITING_APPROVAL' | 'BENCH_PARTS';

export function AutoRedApp() {
  const [profile, setProfile] = useState<WorkshopProfile>(WORKSHOP_PRESETS.DIAGNOSTIC);
  const [orders, setOrders] = useState<WorkOrder[]>(INITIAL_ORDERS);
  const [libraryDocs, setLibraryDocs] = useState<PrivateLibraryDoc[]>(INITIAL_PRIVATE_LIBRARY);
  const hydratedRef = useRef(false);

  const [route, setRoute] = useState<ActiveRoute>({ type: 'SECTION', section: 'ORDERS' });
  const [searchQuery, setSearchQuery] = useState('');
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('ALL');
  const [selectedStage, setSelectedStage] = useState<string>('ALL');
  const [showReception, setShowReception] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);

  // Hidratación segura en cliente (sin discrepancias SSR en Next.js)
  useEffect(() => {
    try {
      const savedProfile = localStorage.getItem(STORAGE_KEYS.profile);
      const savedOrders = localStorage.getItem(STORAGE_KEYS.orders);
      const savedLibrary = localStorage.getItem(STORAGE_KEYS.library);
      if (savedProfile) setProfile(JSON.parse(savedProfile) as WorkshopProfile);
      if (savedOrders) setOrders(JSON.parse(savedOrders) as WorkOrder[]);
      if (savedLibrary) setLibraryDocs(JSON.parse(savedLibrary) as PrivateLibraryDoc[]);
    } catch {
      // Ignorar si localStorage no está disponible
    } finally {
      hydratedRef.current = true;
    }
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
    } catch {
      // Ignorar límite de cuota
    }
  }, [orders]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
    } catch {
      // Ignorar error de almacenamiento
    }
  }, [profile]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.library, JSON.stringify(libraryDocs));
    } catch {
      // Ignorar error de almacenamiento
    }
  }, [libraryDocs]);

  const pendingSyncCount = useMemo(() => orders.filter((o) => !o.synced).length, [orders]);

  const handleSyncOfflineQueue = () => {
    setOfflineMode(false);
    setOrders((prev) => prev.map((o) => ({ ...o, synced: true })));
  };

  const handleCreateOrder = (newOrder: WorkOrder) => {
    setOrders((prev) => [newOrder, ...prev]);
    setRoute({ type: 'ORDER_DETAIL', orderId: newOrder.id });
  };

  const handleUpdateOrder = (updated: WorkOrder) => {
    const withSyncFlag = offlineMode ? { ...updated, synced: false } : updated;
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? withSyncFlag : o)));
  };

  const handleClientDecision = (orderId: string, lineId: string, state: ApprovalState) => {
    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        const nextLines = o.commercialLines.map((l) =>
          l.id === lineId
            ? {
                ...l,
                approvalState: state,
                approvedAt: state === 'APPROVED' ? new Date().toISOString() : undefined,
              }
            : l
        );
        const anyPending = nextLines.some((l) => l.approvalState === 'PENDING');
        return {
          ...o,
          status: !anyPending && o.status === 'AWAITING_APPROVAL' ? 'IN_PROGRESS' : o.status,
          commercialLines: nextLines,
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const handlePartnerSubOrderUpdate = (orderId: string, updatedSub: SubWorkOrder) => {
    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        return {
          ...o,
          subOrders: o.subOrders.map((s) => (s.id === updatedSub.id ? updatedSub : s)),
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const filteredOrders = useMemo(() => {
    const cleanSearch = searchQuery.trim().toLowerCase();
    const plateSearch = normalizePlate(searchQuery);

    return orders.filter((order) => {
      if (orderFilter === 'ACTIVE' && order.status === 'DELIVERED') return false;
      if (orderFilter === 'AWAITING_APPROVAL' && order.status !== 'AWAITING_APPROVAL') return false;
      if (orderFilter === 'BENCH_PARTS' && order.asset.assetType !== 'STANDALONE_PART') return false;
      if (
        profile.capabilities.stagePipeline &&
        selectedStage !== 'ALL' &&
        order.stageName !== selectedStage
      ) {
        return false;
      }
      if (!cleanSearch) return true;
      const plateMatch =
        order.asset.plateNormalized && plateSearch
          ? order.asset.plateNormalized.includes(plateSearch)
          : false;
      const textMatch =
        order.orderNumber.toLowerCase().includes(cleanSearch) ||
        order.customer.fullName.toLowerCase().includes(cleanSearch) ||
        `${order.asset.brand} ${order.asset.model}`.toLowerCase().includes(cleanSearch) ||
        (order.asset.componentCategory ?? '').toLowerCase().includes(cleanSearch);
      return plateMatch || textMatch;
    });
  }, [orders, orderFilter, searchQuery, profile.capabilities.stagePipeline, selectedStage]);

  const allSubOrders = useMemo(
    () => orders.flatMap((order) => order.subOrders.map((sub) => ({ order, sub }))),
    [orders]
  );

  const metrics = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'DELIVERED').length;
    const approvedSum = orders.reduce(
      (sum, o) =>
        sum +
        o.commercialLines
          .filter((l) => l.approvalState === 'APPROVED')
          .reduce((ls, l) => ls + l.quantity * l.unitPrice, 0),
      0
    );
    const paidSum = orders.reduce(
      (sum, o) => sum + o.payments.reduce((ps, p) => ps + p.amount, 0),
      0
    );
    return {
      activeOrders,
      approvedSum,
      paidSum,
      subOrdersCount: allSubOrders.length,
    };
  }, [orders, allSubOrders.length]);

  const activeOrder =
    route.type !== 'SECTION' ? orders.find((o) => o.id === route.orderId) : undefined;

  const activeSubOrder =
    route.type === 'PARTNER_GUEST_LINK' && activeOrder
      ? activeOrder.subOrders.find((s) => s.id === route.subOrderId)
      : undefined;

  const navItems: Array<{ id: MainSection; label: string; visible: boolean }> = [
    { id: 'ORDERS', label: 'Órdenes', visible: true },
    { id: 'SUBORDERS', label: 'Subórdenes', visible: profile.capabilities.subOrders },
    { id: 'LIBRARY', label: 'Biblioteca', visible: profile.capabilities.privateLibrary },
  ];

  const isExternalShareView =
    route.type === 'CLIENT_LINK' ||
    route.type === 'PASSPORT_LINK' ||
    route.type === 'PARTNER_GUEST_LINK';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {!isExternalShareView && (
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => setRoute({ type: 'SECTION', section: 'ORDERS' })}
              className="font-display text-lg font-extrabold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
            >
              AutoRed
            </button>

            <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
              {navItems
                .filter((i) => i.visible)
                .map((item) => {
                  const isActive = route.type === 'SECTION' && route.section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setRoute({ type: 'SECTION', section: item.id })}
                      className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                        isActive
                          ? 'text-slate-950 border-blue-700 font-semibold'
                          : 'border-transparent hover:text-slate-950'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              <button
                type="button"
                onClick={() => setShowOnboarding(true)}
                className="py-1 text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 border-b-2 border-transparent"
              >
                Perfil taller
              </button>
            </nav>

            <div className="shrink-0">
              <button
                type="button"
                onClick={() => setShowReception(true)}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Nueva recepción
              </button>
            </div>
          </div>
        </header>
      )}

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-12">
        {route.type === 'CLIENT_LINK' && activeOrder && (
          <ClientApprovalView
            order={activeOrder}
            profile={profile}
            onBack={() => setRoute({ type: 'ORDER_DETAIL', orderId: activeOrder.id })}
            onDecideLine={(lineId, state) => handleClientDecision(activeOrder.id, lineId, state)}
            onOpenPassport={() => setRoute({ type: 'PASSPORT_LINK', orderId: activeOrder.id })}
          />
        )}

        {route.type === 'PASSPORT_LINK' && activeOrder && (
          <VehiclePassportView
            order={activeOrder}
            profile={profile}
            historyEntries={HISTORICAL_PASSPORT_ENTRIES}
            onBack={() => setRoute({ type: 'ORDER_DETAIL', orderId: activeOrder.id })}
          />
        )}

        {route.type === 'PARTNER_GUEST_LINK' && activeOrder && activeSubOrder && (
          <PartnerGuestLinkView
            order={activeOrder}
            subOrder={activeSubOrder}
            originProfile={profile}
            onBack={() => setRoute({ type: 'ORDER_DETAIL', orderId: activeOrder.id })}
            onSubmitPartnerUpdate={(updatedSub) =>
              handlePartnerSubOrderUpdate(activeOrder.id, updatedSub)
            }
          />
        )}

        {route.type === 'ORDER_DETAIL' && activeOrder && (
          <WorkOrderDetail
            order={activeOrder}
            profile={profile}
            onBack={() => setRoute({ type: 'SECTION', section: 'ORDERS' })}
            onUpdateOrder={handleUpdateOrder}
            onOpenClientPreview={(orderId) => setRoute({ type: 'CLIENT_LINK', orderId })}
            onOpenPassportPreview={(orderId) => setRoute({ type: 'PASSPORT_LINK', orderId })}
            onOpenPartnerGuestPreview={(orderId, subOrderId) =>
              setRoute({ type: 'PARTNER_GUEST_LINK', orderId, subOrderId })
            }
          />
        )}

        {route.type === 'SECTION' && route.section === 'ORDERS' && (
          <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">
                  {profile.tradeName} · {profile.city} · RUC {profile.ruc}
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight mt-0.5">
                  {profile.profileLabel}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowOnboarding(true)}
                  className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Sliders className="w-4 h-4 text-blue-700" />
                  Cambiar tipo de taller
                </button>
                <button
                  type="button"
                  onClick={() => setOfflineMode((v) => !v)}
                  className={`min-h-[42px] px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    offlineMode
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <CloudOff className="w-4 h-4" />
                  {offlineMode ? 'Sin señal (offline activo)' : 'Probar modo sin señal'}
                </button>
                {pendingSyncCount > 0 && (
                  <button
                    type="button"
                    onClick={handleSyncOfflineQueue}
                    className="min-h-[42px] px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Sincronizar ({pendingSyncCount})
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Órdenes activas</p>
                <p className="text-2xl font-mono font-bold text-slate-950 tabular-nums mt-1">
                  {metrics.activeOrders}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Aprobado por clientes</p>
                <p className="text-2xl font-mono font-bold text-slate-950 tabular-nums mt-1">
                  {formatUsd(metrics.approvedSum)}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Cobrado en caja</p>
                <p className="text-2xl font-mono font-bold text-emerald-700 tabular-nums mt-1">
                  {formatUsd(metrics.paidSum)}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Subórdenes externas</p>
                <p className="text-2xl font-mono font-bold text-slate-950 tabular-nums mt-1">
                  {metrics.subOrdersCount}
                </p>
              </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por placa (PBA-4821), cliente o pieza..."
                  className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'ALL', label: 'Todas' },
                    { id: 'ACTIVE', label: 'Activas' },
                    { id: 'AWAITING_APPROVAL', label: 'Por aprobar' },
                    { id: 'BENCH_PARTS', label: 'Piezas mesón' },
                  ] as Array<{ id: OrderFilter; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrderFilter(tab.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      orderFilter === tab.id
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {profile.capabilities.stagePipeline && profile.pipelineStages && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedStage('ALL')}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${
                    selectedStage === 'ALL'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  Todas las etapas
                </button>
                {profile.pipelineStages.map((stage) => (
                  <button
                    key={stage}
                    type="button"
                    onClick={() => setSelectedStage(stage)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${
                      selectedStage === stage
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {stage}
                  </button>
                ))}
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {filteredOrders.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-900">
                    No se encontraron órdenes con este filtro
                  </p>
                  <p className="text-xs text-slate-500">
                    Ingresa una nueva placa o pieza en mesón en menos de 60 segundos.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowReception(true)}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    Crear primera recepción
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredOrders.map((order) => {
                    const total = order.commercialLines
                      .filter((l) => l.approvalState !== 'REJECTED')
                      .reduce((s, l) => s + l.quantity * l.unitPrice, 0);
                    const paid = order.payments.reduce((s, p) => s + p.amount, 0);
                    const urgentCount = order.technical.inspectionItems.filter(
                      (i) => i.condition === 'RED'
                    ).length;

                    return (
                      <button
                        key={order.id}
                        type="button"
                        onClick={() => setRoute({ type: 'ORDER_DETAIL', orderId: order.id })}
                        className="w-full text-left px-4 sm:px-5 py-4 hover:bg-slate-50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-slate-900">
                              {order.asset.assetType === 'STANDALONE_PART'
                                ? 'MESÓN'
                                : order.asset.plateDisplay}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{order.orderNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                order.status === 'AWAITING_APPROVAL'
                                  ? 'text-amber-700 font-semibold'
                                  : order.status === 'READY_FOR_PICKUP'
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-slate-600'
                              }
                            >
                              {order.stageName ? order.stageName : ORDER_STATUS_LABELS[order.status]}
                            </span>
                            {!order.synced && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-700 font-semibold">Offline</span>
                              </>
                            )}
                          </div>

                          <p className="text-base font-bold text-slate-950 truncate">
                            {order.asset.assetType === 'STANDALONE_PART'
                              ? `${order.asset.componentCategory ?? 'Pieza'} — ${order.asset.model}`
                              : `${order.asset.brand} ${order.asset.model} ${order.asset.year ?? ''}`}
                          </p>

                          <p className="text-xs text-slate-600 truncate">
                            {order.customer.fullName}
                            {urgentCount > 0 ? ` · ${urgentCount} hallazgo(s) urgente(s)` : ''}
                            {order.subOrders.length > 0
                              ? ` · ${order.subOrders.length} suborden(es) derivada(s)`
                              : ''}
                          </p>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                          <div className="text-left sm:text-right">
                            <p className="text-sm font-mono font-bold text-slate-950 tabular-nums">
                              {formatUsd(total)}
                            </p>
                            <p className="text-xs font-mono text-slate-500 tabular-nums">
                              Cobrado {formatUsd(paid)}
                            </p>
                          </div>
                          <ChevronRight className="w-5 h-5 text-slate-400" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {route.type === 'SECTION' && route.section === 'SUBORDERS' && (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-bold text-slate-950">Subórdenes y Derivaciones</h1>
              <p className="text-sm text-slate-600 mt-0.5">
                Trabajos enviados a especialistas externos mediante Guest Link con privacidad bidireccional.
              </p>
            </div>

            {allSubOrders.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                Aún no has derivado ninguna suborden. Abre una orden de trabajo y crea un Guest Link desde la pestaña Subórdenes.
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {allSubOrders.map(({ order, sub }) => (
                  <div
                    key={sub.id}
                    className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-900">{sub.partnerName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{order.orderNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {order.asset.plateDisplay ?? 'Pieza'} {order.asset.brand} {order.asset.model}
                        </span>
                      </div>
                      <p className="text-base font-bold text-slate-950">
                        {sub.componentDescription}
                      </p>
                      <p className="text-xs text-slate-600">
                        {sub.hideCustomerIdentity
                          ? 'Cliente final oculto al especialista'
                          : 'Datos del cliente visibles'}
                        {' · '}
                        Costo inter-taller:{' '}
                        <strong className="font-mono text-slate-900">
                          {sub.partnerCost !== null ? formatUsd(sub.partnerCost) : 'Pendiente'}
                        </strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setRoute({
                            type: 'PARTNER_GUEST_LINK',
                            orderId: order.id,
                            subOrderId: sub.id,
                          })
                        }
                        className="min-h-[42px] px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Abrir Guest Link
                      </button>
                      <button
                        type="button"
                        onClick={() => setRoute({ type: 'ORDER_DETAIL', orderId: order.id })}
                        className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                      >
                        Ver orden origen
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {route.type === 'SECTION' && route.section === 'LIBRARY' && (
          <PrivateLibraryView
            workshopName={profile.tradeName}
            docs={libraryDocs}
            onAddDoc={(doc) => setLibraryDocs((prev) => [doc, ...prev])}
          />
        )}
      </main>

      {!isExternalShareView && (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 h-16 grid grid-cols-4 items-center">
          <button
            type="button"
            onClick={() => setRoute({ type: 'SECTION', section: 'ORDERS' })}
            className={`flex flex-col items-center justify-center h-full gap-0.5 ${
              route.type === 'SECTION' && route.section === 'ORDERS'
                ? 'text-blue-700 font-semibold'
                : 'text-slate-500'
            }`}
          >
            <ClipboardList className="w-5 h-5" />
            <span className="text-[11px]">Órdenes</span>
          </button>
          <button
            type="button"
            onClick={() =>
              profile.capabilities.subOrders
                ? setRoute({ type: 'SECTION', section: 'SUBORDERS' })
                : setShowOnboarding(true)
            }
            className={`flex flex-col items-center justify-center h-full gap-0.5 ${
              route.type === 'SECTION' && route.section === 'SUBORDERS'
                ? 'text-blue-700 font-semibold'
                : 'text-slate-500'
            }`}
          >
            <Wrench className="w-5 h-5" />
            <span className="text-[11px]">Subórdenes</span>
          </button>
          <button
            type="button"
            onClick={() =>
              profile.capabilities.privateLibrary
                ? setRoute({ type: 'SECTION', section: 'LIBRARY' })
                : setShowOnboarding(true)
            }
            className={`flex flex-col items-center justify-center h-full gap-0.5 ${
              route.type === 'SECTION' && route.section === 'LIBRARY'
                ? 'text-blue-700 font-semibold'
                : 'text-slate-500'
            }`}
          >
            <BookOpen className="w-5 h-5" />
            <span className="text-[11px]">Biblioteca</span>
          </button>
          <button
            type="button"
            onClick={() => setShowOnboarding(true)}
            className="flex flex-col items-center justify-center h-full gap-0.5 text-slate-500"
          >
            <Sliders className="w-5 h-5" />
            <span className="text-[11px]">Perfil</span>
          </button>
        </nav>
      )}

      {showReception && (
        <QuickReceptionModal
          profile={profile}
          offlineMode={offlineMode}
          existingOrders={orders}
          onClose={() => setShowReception(false)}
          onCreateOrder={handleCreateOrder}
        />
      )}

      {showOnboarding && (
        <OnboardingModal
          currentProfile={profile}
          onClose={() => setShowOnboarding(false)}
          onApplyProfile={(next) => {
            setProfile(next);
            setSelectedStage('ALL');
            if (
              !next.capabilities.subOrders &&
              route.type === 'SECTION' &&
              route.section === 'SUBORDERS'
            ) {
              setRoute({ type: 'SECTION', section: 'ORDERS' });
            }
            if (
              !next.capabilities.privateLibrary &&
              route.type === 'SECTION' &&
              route.section === 'LIBRARY'
            ) {
              setRoute({ type: 'SECTION', section: 'ORDERS' });
            }
          }}
        />
      )}
    </div>
  );
}