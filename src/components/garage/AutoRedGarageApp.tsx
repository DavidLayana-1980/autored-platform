'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Bell,
  Car,
  CheckCircle2,
  FileCheck2,
  LogOut,
  MapPin,
  RefreshCw,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { GarageDirectoryBookingView } from '@/components/garage/GarageDirectoryBookingView';
import { GarageExpensesView } from '@/components/garage/GarageExpensesView';
import { GaragePassportOrdersView } from '@/components/garage/GaragePassportOrdersView';
import { GarageVaultAlertsView } from '@/components/garage/GarageVaultAlertsView';
import { GarageVehiclesView } from '@/components/garage/GarageVehiclesView';
import type { ApprovalState } from '@/types/autored';
import type { VerifiedWorkshopListing } from '@/types/autored-extended';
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

interface GarageSessionUser {
  id: string;
  email: string;
  fullName: string;
  role: 'WORKSHOP_OWNER' | 'WORKSHOP_ADVISOR' | 'WORKSHOP_TECHNICIAN' | 'GARAGE_OWNER';
  ownerAccountId: string | null;
}

interface GarageToast {
  type: 'error' | 'success';
  message: string;
}

const GARAGE_STORAGE_KEY_PREFIX = 'autored_garage_b2c_v1';
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const EMPTY_OWNER_PROFILE: OwnerAccountProfile = {
  id: '',
  fullName: '',
  email: '',
  whatsappPhone: '',
  city: 'Quito',
};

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

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error.trim();
    }
  } catch {
    // Ignorar cuerpo no JSON
  }
  return fallback;
}

export const AutoRedGarageApp: React.FC = () => {
  const router = useRouter();
  const [sessionUser, setSessionUser] = useState<GarageSessionUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [toast, setToast] = useState<GarageToast | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [owner, setOwner] = useState<OwnerAccountProfile>(EMPTY_OWNER_PROFILE);
  const [vehicles, setVehicles] = useState<GarageVehicle[]>([]);
  const [expenses, setExpenses] = useState<GaragePrivateExpense[]>([]);
  const [documents, setDocuments] = useState<GarageVaultDocument[]>([]);
  const [alerts, setAlerts] = useState<GarageAlert[]>([]);
  const [passportRecords, setPassportRecords] = useState<GaragePassportRecord[]>([]);
  const [workshopOrders, setWorkshopOrders] = useState<GarageActiveWorkshopOrder[]>([]);
  const [bookings, setBookings] = useState<GarageBookingRequest[]>([]);
  const [directoryWorkshops, setDirectoryWorkshops] = useState<VerifiedWorkshopListing[]>([]);

  const [section, setSection] = useState<GarageSection>('VEHICLES');
  const [selectedAssetId, setSelectedAssetId] = useState<string>('ALL');
  const [clientNow, setClientNow] = useState<Date | null>(null);
  const [syncing, setSyncing] = useState(false);
  const hydratedRef = useRef(false);

  const showToast = useCallback((type: GarageToast['type'], message: string) => {
    setToast({ type, message });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const loadFromPostgreSql = useCallback(
    async (silent = false) => {
      setSyncing(true);
      try {
        const [res, dirRes] = await Promise.all([
          fetch('/api/garage/overview', { cache: 'no-store' }),
          fetch('/api/directory', { cache: 'no-store' }).catch(() => null),
        ]);

        if (dirRes && dirRes.ok) {
          const dirData = (await dirRes.json().catch(() => ({}))) as {
            workshops?: VerifiedWorkshopListing[];
          };
          if (Array.isArray(dirData.workshops)) {
            setDirectoryWorkshops(dirData.workshops);
          }
        }

        if (res.status === 401 || res.status === 403) {
          router.replace('/login?next=/garage');
          return false;
        }
        if (!res.ok) {
          if (!silent) {
            const msg = await readApiError(res, 'No se pudo actualizar tu Garage desde la nube.');
            showToast('error', msg);
          }
          return false;
        }
        const data = (await res.json()) as {
          owner: OwnerAccountProfile;
          vehicles: GarageVehicle[];
          expenses: GaragePrivateExpense[];
          documents: GarageVaultDocument[];
          alerts: GarageAlert[];
          passportRecords: GaragePassportRecord[];
          activeWorkshopOrders: GarageActiveWorkshopOrder[];
        };
        setOwner(data.owner);
        setVehicles(data.vehicles);
        setExpenses(data.expenses);
        setDocuments(data.documents);
        setAlerts(data.alerts);
        setPassportRecords(data.passportRecords);
        setWorkshopOrders(data.activeWorkshopOrders);
        return true;
      } catch {
        if (!silent) {
          showToast('error', 'Sin conexión con el servidor. Mostrando tu última copia local.');
        }
        return false;
      } finally {
        setSyncing(false);
      }
    },
    [router, showToast]
  );

  useEffect(() => {
    let cancelled = false;

    const initGarageSession = async () => {
      try {
        const meRes = await fetch('/api/auth/me', { cache: 'no-store' });
        const meData = (await meRes.json().catch(() => ({}))) as {
          authenticated?: boolean;
          user?: GarageSessionUser | null;
        };

        if (cancelled) return;

        if (
          !meRes.ok ||
          !meData.authenticated ||
          !meData.user ||
          meData.user.role !== 'GARAGE_OWNER'
        ) {
          router.replace('/login?next=/garage');
          return;
        }

        const confirmedUser = meData.user;
        setSessionUser(confirmedUser);
        setOwner((prev) => ({
          ...prev,
          id: confirmedUser.ownerAccountId ?? prev.id,
          fullName: confirmedUser.fullName,
          email: confirmedUser.email,
        }));
        setClientNow(new Date());

        const storageKey = `${GARAGE_STORAGE_KEY_PREFIX}_${confirmedUser.id}`;

        // 1. Hidratar en vivo desde PostgreSQL (fuente de verdad) antes de mostrar pantalla
        const ok = await loadFromPostgreSql(true);
        if (cancelled) return;

        // 2. Si no hubo red, cargar copia local aislada de esta misma cuenta
        if (!ok) {
          try {
            const raw = localStorage.getItem(storageKey);
            if (raw) {
              const parsed = JSON.parse(raw) as PersistedGarageState;
              if (parsed.owner) setOwner(parsed.owner);
              if (Array.isArray(parsed.vehicles)) setVehicles(parsed.vehicles);
              if (Array.isArray(parsed.expenses)) setExpenses(parsed.expenses);
              if (Array.isArray(parsed.documents)) setDocuments(parsed.documents);
              if (Array.isArray(parsed.alerts)) setAlerts(parsed.alerts);
              if (Array.isArray(parsed.passportRecords)) setPassportRecords(parsed.passportRecords);
              if (Array.isArray(parsed.workshopOrders)) setWorkshopOrders(parsed.workshopOrders);
              if (Array.isArray(parsed.bookings)) setBookings(parsed.bookings);
            }
          } catch {
            // Ignorar caché corrupta
          }
          showToast('error', 'No se pudo conectar con la nube. Usando copia local.');
        } else {
          try {
            const raw = localStorage.getItem(storageKey);
            if (raw) {
              const parsed = JSON.parse(raw) as PersistedGarageState;
              if (Array.isArray(parsed.bookings)) setBookings(parsed.bookings);
            }
          } catch {
            // Ignorar
          }
        }

        hydratedRef.current = true;
        setAuthChecking(false);
      } catch {
        if (!cancelled) {
          router.replace('/login?next=/garage');
        }
      }
    };

    void initGarageSession();

    return () => {
      cancelled = true;
    };
  }, [loadFromPostgreSql, router, showToast]);

  useEffect(() => {
    if (!hydratedRef.current || !sessionUser) return;
    try {
      const storageKey = `${GARAGE_STORAGE_KEY_PREFIX}_${sessionUser.id}`;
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
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignorar si se supera la cuota de almacenamiento local
    }
  }, [
    sessionUser,
    owner,
    vehicles,
    expenses,
    documents,
    alerts,
    passportRecords,
    workshopOrders,
    bookings,
  ]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/login?next=/garage');
      router.refresh();
    }
  };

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

  const openAlertsCount = useMemo(() => alerts.filter((a) => !a.isResolved).length, [alerts]);

  const handleAddVehicle = async (vehicle: GarageVehicle) => {
    const tempId = vehicle.id;
    setVehicles((prev) => [vehicle, ...prev]);
    try {
      const res = await fetch('/api/garage/vehicles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nickname: vehicle.nickname,
          assetType: vehicle.assetType,
          plate: vehicle.plateDisplay,
          vin: vehicle.vin,
          brand: vehicle.brand,
          model: vehicle.model,
          year: vehicle.year,
          fuelType: vehicle.fuelType,
          color: vehicle.color,
        }),
      });
      if (res.status === 401) {
        router.replace('/login?next=/garage');
        return;
      }
      if (!res.ok) {
        const msg = await readApiError(res, 'No se pudo registrar el vehículo.');
        setVehicles((prev) => prev.filter((v) => v.id !== tempId));
        showToast('error', msg);
        return;
      }
      await loadFromPostgreSql(true);
      showToast('success', `Vehículo ${vehicle.plateDisplay} guardado en tu Garage.`);
    } catch {
      showToast('error', 'Sin conexión: no se pudo guardar el vehículo en la nube.');
    }
  };

  const handleUpdateVehicle = async (updated: GarageVehicle) => {
    const previous = vehicles.find((v) => v.id === updated.id);
    setVehicles((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
    if (!UUID_REGEX.test(updated.id)) return;
    try {
      const res = await fetch('/api/garage/vehicles', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: updated.id,
          nickname: updated.nickname,
          isActive: updated.isActive,
          allowWorkshopHistorySync: updated.allowWorkshopHistorySync,
        }),
      });
      if (res.status === 401) {
        router.replace('/login?next=/garage');
        return;
      }
      if (!res.ok) {
        const msg = await readApiError(res, 'No se pudo actualizar el vehículo.');
        if (previous) {
          setVehicles((prev) => prev.map((v) => (v.id === updated.id ? previous : v)));
        }
        showToast('error', msg);
        return;
      }
      await loadFromPostgreSql(true);
    } catch {
      showToast('error', 'Sin conexión: no se pudo actualizar el vehículo.');
    }
  };

  const handleAddExpense = async (expense: GaragePrivateExpense) => {
    const tempId = expense.id;
    setExpenses((prev) => [expense, ...prev]);
    if (!UUID_REGEX.test(expense.assetId)) return;
    try {
      const res = await fetch('/api/garage/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetId: expense.assetId,
          category: expense.category,
          amount: expense.amount,
          odometerReading: expense.odometerReading,
          expenseDate: expense.expenseDate,
          notes: expense.notes,
          receiptUrl: expense.receiptUrl,
        }),
      });
      if (res.status === 401) {
        router.replace('/login?next=/garage');
        return;
      }
      if (!res.ok) {
        const msg = await readApiError(res, 'No se pudo guardar el gasto privado.');
        setExpenses((prev) => prev.filter((e) => e.id !== tempId));
        showToast('error', msg);
        return;
      }
      await loadFromPostgreSql(true);
      showToast('success', 'Gasto privado registrado.');
    } catch {
      showToast('error', 'Sin conexión: no se pudo guardar el gasto en la nube.');
    }
  };

  const handleDeleteExpense = async (id: string) => {
    const previous = expenses.find((e) => e.id === id);
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    if (!UUID_REGEX.test(id)) return;
    try {
      const res = await fetch(`/api/garage/expenses?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        router.replace('/login?next=/garage');
        return;
      }
      if (!res.ok) {
        const msg = await readApiError(res, 'No se pudo eliminar el gasto.');
        if (previous) setExpenses((prev) => [previous, ...prev]);
        showToast('error', msg);
      }
    } catch {
      showToast('error', 'Sin conexión: no se pudo eliminar el gasto.');
    }
  };

  const handleAddDocument = async (doc: GarageVaultDocument) => {
    const tempId = doc.id;
    setDocuments((prev) => [doc, ...prev]);
    if (!UUID_REGEX.test(doc.assetId)) return;
    try {
      const res = await fetch('/api/garage/vault', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'DOCUMENT',
          assetId: doc.assetId,
          docType: doc.docType,
          title: doc.title,
          fileUrl: doc.fileUrl,
          expiresOn: doc.expiresOn,
        }),
      });
      if (res.status === 401) {
        router.replace('/login?next=/garage');
        return;
      }
      if (!res.ok) {
        const msg = await readApiError(res, 'No se pudo guardar el documento en tu bóveda.');
        setDocuments((prev) => prev.filter((d) => d.id !== tempId));
        showToast('error', msg);
        return;
      }
      await loadFromPostgreSql(true);
      showToast('success', 'Documento guardado en tu bóveda privada.');
    } catch {
      showToast('error', 'Sin conexión: no se pudo guardar el documento.');
    }
  };

  const handleDeleteDocument = async (id: string) => {
    const previous = documents.find((d) => d.id === id);
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    if (!UUID_REGEX.test(id)) return;
    try {
      const res = await fetch(`/api/garage/vault?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        router.replace('/login?next=/garage');
        return;
      }
      if (!res.ok) {
        const msg = await readApiError(res, 'No se pudo eliminar el documento.');
        if (previous) setDocuments((prev) => [previous, ...prev]);
        showToast('error', msg);
      }
    } catch {
      showToast('error', 'Sin conexión: no se pudo eliminar el documento.');
    }
  };

  const handleAddAlert = async (alert: GarageAlert) => {
    const tempId = alert.id;
    setAlerts((prev) => [alert, ...prev]);
    if (!UUID_REGEX.test(alert.assetId)) return;
    try {
      const res = await fetch('/api/garage/vault', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'ALERT',
          assetId: alert.assetId,
          alertType: alert.alertType,
          title: alert.title,
          dueDate: alert.dueDate,
          dueKm: alert.dueKm,
        }),
      });
      if (res.status === 401) {
        router.replace('/login?next=/garage');
        return;
      }
      if (!res.ok) {
        const msg = await readApiError(res, 'No se pudo guardar el recordatorio.');
        setAlerts((prev) => prev.filter((a) => a.id !== tempId));
        showToast('error', msg);
        return;
      }
      await loadFromPostgreSql(true);
      showToast('success', 'Alerta guardada.');
    } catch {
      showToast('error', 'Sin conexión: no se pudo guardar la alerta.');
    }
  };

  const handleToggleAlert = async (id: string) => {
    const target = alerts.find((a) => a.id === id);
    const nextResolved = target ? !target.isResolved : true;
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, isResolved: nextResolved } : a)));
    if (!UUID_REGEX.test(id)) return;
    try {
      const res = await fetch('/api/garage/vault', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alertId: id,
          isResolved: nextResolved,
        }),
      });
      if (res.status === 401) {
        router.replace('/login?next=/garage');
        return;
      }
      if (!res.ok && target) {
        const msg = await readApiError(res, 'No se pudo actualizar la alerta.');
        setAlerts((prev) => prev.map((a) => (a.id === id ? target : a)));
        showToast('error', msg);
      }
    } catch {
      showToast('error', 'Sin conexión: no se pudo actualizar la alerta.');
    }
  };

  const handleDecideQuoteLine = async (
    orderId: string,
    lineId: string,
    approvalState: Exclude<ApprovalState, 'PENDING'>
  ) => {
    const previousOrder = workshopOrders.find((o) => o.id === orderId);
    setWorkshopOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId) return order;
        const nextLines = order.lines.map((line) =>
          line.id === lineId
            ? { ...line, approvalState, approvedAt: new Date().toISOString() }
            : line
        );
        const stillPending = nextLines.some((l) => l.approvalState === 'PENDING');
        const hasApproved = nextLines.some((l) => l.approvalState === 'APPROVED');
        const nextStatus =
          order.status === 'AWAITING_APPROVAL' && !stillPending && hasApproved
            ? 'IN_PROGRESS'
            : order.status;
        return {
          ...order,
          status: nextStatus,
          lines: nextLines,
          updatedAt: new Date().toISOString(),
        };
      })
    );

    if (!UUID_REGEX.test(lineId)) return;
    try {
      const res = await fetch('/api/garage/overview', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lineId,
          approvalState,
        }),
      });
      if (res.status === 401) {
        router.replace('/login?next=/garage');
        return;
      }
      if (!res.ok) {
        const msg = await readApiError(res, 'No se pudo registrar tu aprobación.');
        if (previousOrder) {
          setWorkshopOrders((prev) => prev.map((o) => (o.id === orderId ? previousOrder : o)));
        }
        showToast('error', msg);
        return;
      }
      showToast(
        'success',
        approvalState === 'APPROVED'
          ? 'Trabajo aprobado y notificado al taller.'
          : 'Ítem rechazado y notificado al taller.'
      );
    } catch {
      showToast('error', 'Sin conexión: no se pudo enviar tu decisión al taller.');
    }
  };

  if (authChecking || !sessionUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl px-6 py-5 text-center space-y-2">
          <div className="w-9 h-9 rounded-xl bg-blue-700 text-white font-bold text-sm flex items-center justify-center mx-auto">
            AG
          </div>
          <p className="text-sm font-semibold text-slate-800">
            Cargando tu espacio de AutoRed Garage...
          </p>
        </div>
      </div>
    );
  }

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
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 right-4 left-4 md:left-auto md:max-w-md z-50"
        >
          <div
            className={`px-4 py-3 rounded-xl border shadow-lg flex items-start gap-2.5 text-xs font-semibold ${
              toast.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
            )}
            <span className="flex-1 leading-relaxed">{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Cerrar aviso"
              className="p-0.5 rounded hover:bg-black/5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-8 h-8 rounded-lg bg-blue-700 text-white font-bold text-sm flex items-center justify-center">
              AG
            </span>
            <span className="text-base font-bold text-slate-950 tracking-tight whitespace-nowrap">
              AutoRed Garage
            </span>
          </div>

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

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Filtrar por vehículo"
              value={selectedAssetId}
              onChange={(e) => setSelectedAssetId(e.target.value)}
              className="min-h-[40px] max-w-[155px] sm:max-w-[200px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
            >
              <option value="ALL">Todos ({activeVehicles.length} veh.)</option>
              {activeVehicles.map((v) => (
                <option key={v.assetId} value={v.assetId}>
                  {v.plateDisplay} · {v.nickname}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void loadFromPostgreSql()}
              disabled={syncing}
              className="min-h-[40px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
              title="Actualizar desde base de datos"
              aria-label="Actualizar datos"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin text-blue-700' : ''}`} />
            </button>

            <Link
              href="/"
              className="min-h-[40px] px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap hidden sm:flex items-center gap-1.5"
              title="Cambiar a la app de talleres (B2B)"
            >
              <Wrench className="w-3.5 h-3.5 text-slate-600" />
              <span>Talleres</span>
            </Link>

            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="min-h-[40px] px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 text-xs font-semibold text-slate-700 hover:text-red-700 flex items-center gap-1.5"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden lg:inline">Salir</span>
            </button>
          </div>
        </div>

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

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {section === 'VEHICLES' && (
          <GarageVehiclesView
            referenceDate={clientNow}
            vehicles={vehicles}
            expenses={expenses}
            alerts={alerts}
            workshopOrders={workshopOrders}
            onAddVehicle={(v) => void handleAddVehicle(v)}
            onUpdateVehicle={(v) => void handleUpdateVehicle(v)}
            onJumpToSection={(targetSection, assetId) => {
              setSelectedAssetId(assetId);
              setSection(targetSection);
            }}
          />
        )}

        {section === 'EXPENSES' && (
          <GarageExpensesView
            referenceDate={clientNow}
            vehicles={vehicles}
            selectedAssetId={selectedAssetId}
            expenses={expenses}
            onAddExpense={(e) => void handleAddExpense(e)}
            onDeleteExpense={(id) => void handleDeleteExpense(id)}
          />
        )}

        {section === 'VAULT' && (
          <GarageVaultAlertsView
            referenceDate={clientNow}
            vehicles={vehicles}
            selectedAssetId={selectedAssetId}
            documents={documents}
            alerts={alerts}
            onAddDocument={(d) => void handleAddDocument(d)}
            onDeleteDocument={(id) => void handleDeleteDocument(id)}
            onAddAlert={(a) => void handleAddAlert(a)}
            onToggleAlert={(id) => void handleToggleAlert(id)}
          />
        )}

        {section === 'PASSPORT' && (
          <GaragePassportOrdersView
            vehicles={vehicles}
            selectedAssetId={selectedAssetId}
            passportRecords={passportRecords}
            workshopOrders={workshopOrders}
            onDecideQuoteLine={(oId, lId, state) => void handleDecideQuoteLine(oId, lId, state)}
          />
        )}

        {section === 'DIRECTORY' && (
          <GarageDirectoryBookingView
            referenceDate={clientNow}
            owner={owner}
            vehicles={vehicles}
            selectedAssetId={selectedAssetId}
            workshops={directoryWorkshops}
            bookings={bookings}
            onCreateBooking={(booking) => setBookings((prev) => [booking, ...prev])}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Cuenta Garage: <strong className="text-slate-800">{owner.fullName}</strong> (
            {sessionUser.email}) · {owner.city}
            {owner.whatsappPhone ? ` · WhatsApp ${owner.whatsappPhone}` : ''}
          </span>
          <span>Datos privados B2C aislados de la operación de talleres</span>
        </div>
      </footer>
    </div>
  );
};