'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  Car,
  FileCheck2,
  MapPin,
  Wallet,
  Wrench,
} from 'lucide-react';
import { GarageDirectoryBookingView } from '@/components/garage/GarageDirectoryBookingView';
import { GarageExpensesView } from '@/components/garage/GarageExpensesView';
import { GaragePassportOrdersView } from '@/components/garage/GaragePassportOrdersView';
import { GarageVaultAlertsView } from '@/components/garage/GarageVaultAlertsView';
import { GarageVehiclesView } from '@/components/garage/GarageVehiclesView';
import { VERIFIED_DIRECTORY_WORKSHOPS } from '@/data/seedExtended';
import {
  INITIAL_GARAGE_ALERTS,
  INITIAL_GARAGE_DOCUMENTS,
  INITIAL_GARAGE_EXPENSES,
  INITIAL_GARAGE_PASSPORT_RECORDS,
  INITIAL_GARAGE_VEHICLES,
  INITIAL_GARAGE_WORKSHOP_ORDERS,
  INITIAL_OWNER_ACCOUNT,
} from '@/data/seedGarage';
import type { ApprovalState } from '@/types/autored';
import type {
  GarageActiveWorkshopOrder,
  GarageAlert,
  GarageBookingRequest,
  GaragePassportRecord,
  GaragePrivateExpense,
  GarageVaultDocument,
  GarageVehicle,
  OwnerAccountProfile,
} from '@/types/garage';

type GarageSection = 'VEHICLES' | 'EXPENSES' | 'VAULT' | 'PASSPORT' | 'DIRECTORY';

/** Clave local 100% aislada de AutoRed Talleres (B2B) */
const GARAGE_STORAGE_KEY = 'autored_garage_b2c_v1';

interface PersistedGarageState {
  owner?: OwnerAccountProfile;
  vehicles?: GarageVehicle[];
  expenses?: GaragePrivateExpense[];
  documents?: GarageVaultDocument[];
  alerts?: GarageAlert[];
  passportRecords?: GaragePassportRecord[];
  workshopOrders?: GarageActiveWorkshopOrder[];
  bookings?: GarageBookingRequest[];
}

export const AutoRedGarageApp: React.FC = () => {
  const [owner, setOwner] = useState<OwnerAccountProfile>(INITIAL_OWNER_ACCOUNT);
  const [vehicles, setVehicles] = useState<GarageVehicle[]>(INITIAL_GARAGE_VEHICLES);
  const [expenses, setExpenses] = useState<GaragePrivateExpense[]>(INITIAL_GARAGE_EXPENSES);
  const [documents, setDocuments] = useState<GarageVaultDocument[]>(INITIAL_GARAGE_DOCUMENTS);
  const [alerts, setAlerts] = useState<GarageAlert[]>(INITIAL_GARAGE_ALERTS);
  const [passportRecords, setPassportRecords] = useState<GaragePassportRecord[]>(
    INITIAL_GARAGE_PASSPORT_RECORDS
  );
  const [workshopOrders, setWorkshopOrders] = useState<GarageActiveWorkshopOrder[]>(
    INITIAL_GARAGE_WORKSHOP_ORDERS
  );
  const [bookings, setBookings] = useState<GarageBookingRequest[]>([]);

  const [section, setSection] = useState<GarageSection>('VEHICLES');
  const [selectedAssetId, setSelectedAssetId] = useState<string>('ALL');
  const [clientNow, setClientNow] = useState<Date | null>(null);
  const hydratedRef = useRef(false);

  // Hidratación SSR-safe en cliente (sin disparar cascading renders)
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setClientNow(new Date());
      try {
        const raw = localStorage.getItem(GARAGE_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as PersistedGarageState;
          if (parsed.owner) setOwner(parsed.owner);
          if (parsed.vehicles) setVehicles(parsed.vehicles);
          if (parsed.expenses) setExpenses(parsed.expenses);
          if (parsed.documents) setDocuments(parsed.documents);
          if (parsed.alerts) setAlerts(parsed.alerts);
          if (parsed.passportRecords) setPassportRecords(parsed.passportRecords);
          if (parsed.workshopOrders) setWorkshopOrders(parsed.workshopOrders);
          if (parsed.bookings) setBookings(parsed.bookings);
        }
      } catch {
        // Ignorar estado corrupto
      } finally {
        hydratedRef.current = true;
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      const payload: PersistedGarageState = {
        owner,
        vehicles,
        expenses,
        documents,
        alerts,
        passportRecords,
        workshopOrders,
        bookings,
      };
      localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignorar si se supera la cuota de almacenamiento local
    }
  }, [owner, vehicles, expenses, documents, alerts, passportRecords, workshopOrders, bookings]);

  const activeVehicles = useMemo(() => vehicles.filter((v) => v.isActive), [vehicles]);

  const pendingApprovals = useMemo(
    () =>
      workshopOrders.reduce(
        (sum, order) =>
          sum + order.lines.filter((line) => line.approvalState === 'PENDING').length,
        0
      ),
    [workshopOrders]
  );

  const openAlertsCount = useMemo(
    () => alerts.filter((a) => !a.isResolved).length,
    [alerts]
  );

  const handleDecideQuoteLine = (
    orderId: string,
    lineId: string,
    approvalState: Exclude<ApprovalState, 'PENDING'>
  ) => {
    setWorkshopOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const nextLines = order.lines.map((line) =>
          line.id === lineId
            ? { ...line, approvalState, approvedAt: new Date().toISOString() }
            : line
        );
        const stillPending = nextLines.some((l) => l.approvalState === 'PENDING');
        return {
          ...order,
          status: stillPending ? order.status : 'IN_PROGRESS',
          lines: nextLines,
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const navItems: Array<{
    id: GarageSection;
    label: string;
    icon: React.FC<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'VEHICLES', label: 'Mi Garage', icon: Car },
    { id: 'EXPENSES', label: 'Gastos', icon: Wallet },
    { id: 'VAULT', label: 'Bóveda', icon: Bell, count: openAlertsCount },
    { id: 'PASSPORT', label: 'Pasaporte', icon: FileCheck2, count: pendingApprovals },
    { id: 'DIRECTORY', label: 'Talleres', icon: MapPin },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Barra superior limpia de 3 zonas */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Zona 1: Marca */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-8 h-8 rounded-lg bg-blue-700 text-white font-bold text-sm flex items-center justify-center">
              AG
            </span>
            <span className="text-base font-bold text-slate-950 tracking-tight whitespace-nowrap">
              AutoRed Garage
            </span>
          </div>

          {/* Zona 2: Navegación principal (máx 5 ítems, una sola línea) */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Navegación AutoRed Garage">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`min-h-[40px] px-3.5 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                  {item.count !== undefined && item.count > 0 && (
                    <span
                      className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded-md ${
                        active ? 'bg-white/20 text-white' : 'bg-blue-50 text-blue-800'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zona 3: Selector rápido de vehículo + enlace a AutoRed Talleres */}
          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Filtrar por vehículo"
              value={selectedAssetId}
              onChange={(e) => setSelectedAssetId(e.target.value)}
              className="min-h-[40px] max-w-[170px] sm:max-w-[220px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
            >
              <option value="ALL">Todos ({activeVehicles.length} veh.)</option>
              {activeVehicles.map((v) => (
                <option key={v.assetId} value={v.assetId}>
                  {v.plateDisplay} · {v.nickname}
                </option>
              ))}
            </select>

            <Link
              href="/"
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap flex items-center gap-1.5"
              title="Cambiar a la app de talleres (B2B)"
            >
              <Wrench className="w-3.5 h-3.5 text-slate-600" />
              <span className="hidden sm:inline">Talleres</span>
            </Link>
          </div>
        </div>

        {/* Navegación táctil en móvil */}
        <div className="md:hidden border-t border-slate-100 px-3 py-2 flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  active ? 'bg-slate-900 text-white' : 'text-slate-600 bg-slate-100/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
                {item.count !== undefined && item.count > 0 && (
                  <span className="font-mono">({item.count})</span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Contenido principal */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {section === 'VEHICLES' && (
          <GarageVehiclesView
            vehicles={vehicles}
            referenceDate={clientNow}
            expenses={expenses}
            alerts={alerts}
            workshopOrders={workshopOrders}
            onAddVehicle={(vehicle) => setVehicles((prev) => [vehicle, ...prev])}
            onUpdateVehicle={(updated) =>
              setVehicles((prev) => prev.map((v) => (v.id === updated.id ? updated : v)))
            }
            onJumpToSection={(targetSection, assetId) => {
              setSelectedAssetId(assetId);
              setSection(targetSection);
            }}
          />
        )}

        {section === 'EXPENSES' && (
          <GarageExpensesView
            vehicles={vehicles}
            referenceDate={clientNow}
            selectedAssetId={selectedAssetId}
            expenses={expenses}
            onAddExpense={(expense) => setExpenses((prev) => [expense, ...prev])}
            onDeleteExpense={(id) => setExpenses((prev) => prev.filter((e) => e.id !== id))}
          />
        )}

        {section === 'VAULT' && (
          <GarageVaultAlertsView
            vehicles={vehicles}
            referenceDate={clientNow}
            selectedAssetId={selectedAssetId}
            documents={documents}
            alerts={alerts}
            onAddDocument={(doc) => setDocuments((prev) => [doc, ...prev])}
            onDeleteDocument={(id) => setDocuments((prev) => prev.filter((d) => d.id !== id))}
            onAddAlert={(alert) => setAlerts((prev) => [alert, ...prev])}
            onToggleAlert={(id) =>
              setAlerts((prev) =>
                prev.map((a) => (a.id === id ? { ...a, isResolved: !a.isResolved } : a))
              )
            }
          />
        )}

        {section === 'PASSPORT' && (
          <GaragePassportOrdersView
            vehicles={vehicles}
            selectedAssetId={selectedAssetId}
            passportRecords={passportRecords}
            workshopOrders={workshopOrders}
            onDecideQuoteLine={handleDecideQuoteLine}
          />
        )}

        {section === 'DIRECTORY' && (
          <GarageDirectoryBookingView
            owner={owner}
            vehicles={vehicles}
            referenceDate={clientNow}
            selectedAssetId={selectedAssetId}
            workshops={VERIFIED_DIRECTORY_WORKSHOPS}
            bookings={bookings}
            onCreateBooking={(booking) => setBookings((prev) => [booking, ...prev])}
          />
        )}
      </main>

      {/* Pie discreto con datos de cuenta */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Cuenta Garage: <strong className="text-slate-800">{owner.fullName}</strong> ·{' '}
            {owner.city} · WhatsApp {owner.whatsappPhone}
          </span>
          <span>Datos privados B2C aislados de la operación de talleres</span>
        </div>
      </footer>
    </div>
  );
};