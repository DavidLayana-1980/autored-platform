'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  CloudOff,
  ExternalLink,
  LogOut,
  Network,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Sliders,
  Users,
  X,
} from 'lucide-react';
import { AccountingBillingView } from '@/components/AccountingBillingView';
import { TeamRolesModal, type WorkshopRole } from '@/components/auth/TeamRolesModal';
import { ClientApprovalView } from '@/components/ClientApprovalView';
import { FleetsView } from '@/components/FleetsView';
import { InventoryView } from '@/components/InventoryView';
import { FiscalProfileSettings, OnboardingModal } from '@/components/OnboardingModal';
import { PartnerGuestLinkView } from '@/components/PartnerGuestLinkView';
import { PartsRfqView } from '@/components/PartsRfqView';
import { PrivateLibraryView } from '@/components/PrivateLibraryView';
import { QuickReceptionModal } from '@/components/QuickReceptionModal';
import { VehiclePassportView } from '@/components/VehiclePassportView';
import { VerifiedDirectoryView } from '@/components/VerifiedDirectoryView';
import { WorkOrderDetail } from '@/components/WorkOrderDetail';
import { ORDER_STATUS_LABELS, WORKSHOP_PRESETS } from '@/data/presets';
import { InventoryItemWithWarehouse } from '@/data/seedExtended';
import {
  addVehicleToFleetInDb,
  awardRfqOfferInDb,
  createBillingDocInDb,
  createFleetInDb,
  createInventoryItemInDb,
  createLibraryDocInDb,
  createOrderInDb,
  createRfqInDb,
  decideClientLineInDb,
  fetchBillingDocsFromDb,
  fetchDirectoryWorkshopsFromDb,
  fetchFleetsFromDb,
  fetchInsuranceClaimsFromDb,
  fetchInventoryFromDb,
  fetchLibraryDocsFromDb,
  fetchOrdersFromDb,
  fetchOrganizationProfileFromDb,
  fetchRfqsFromDb,
  getErrorMessage,
  isUnauthorizedError,
  isValidUuid,
  registerInventoryPurchaseInDb,
  saveInsuranceClaimInDb,
  submitPartnerSubOrderInDb,
  submitRfqOfferInDb,
  syncOrderDiffToDb,
  updateOrganizationProfileInDb,
} from '@/lib/workshopApi';
import {
  ApprovalState,
  PrivateLibraryDoc,
  SubWorkOrder,
  WorkOrder,
  WorkshopProfile,
} from '@/types/autored';
import {
  BillingDocumentRecord,
  FleetAccount,
  InsuranceClaim,
  InventoryMovement,
  PartsQuoteOffer,
  PartsQuoteRequest,
  VerifiedWorkshopListing,
} from '@/types/autored-extended';
import { formatUsd, normalizePlate } from '@/utils/whatsapp';

const STORAGE_KEY_PREFIX = 'autored_ecuador_state_v2';

type MainSection = 'ORDERS' | 'INVENTORY' | 'FLEETS' | 'BILLING' | 'NETWORK';
type NetworkTab = 'SUBORDERS' | 'RFQ' | 'DIRECTORY' | 'LIBRARY';

type ActiveRoute =
  | { type: 'SECTION'; section: MainSection }
  | { type: 'ORDER_DETAIL'; orderId: string }
  | { type: 'CLIENT_LINK'; orderId: string }
  | { type: 'PASSPORT_LINK'; orderId: string }
  | { type: 'PARTNER_GUEST_LINK'; orderId: string; subOrderId: string };

type OrderFilter = 'ALL' | 'ACTIVE' | 'AWAITING_APPROVAL' | 'BENCH_PARTS';

interface WorkshopSessionUser {
  id: string;
  email: string;
  fullName: string;
  role: WorkshopRole;
  organizationId: string | null;
}

interface ToastState {
  type: 'error' | 'success' | 'info';
  message: string;
}

const ROLE_LABELS: Record<WorkshopRole, string> = {
  WORKSHOP_OWNER: 'Dueño',
  WORKSHOP_ADVISOR: 'Asesor',
  WORKSHOP_TECHNICIAN: 'Técnico',
};

const BLANK_WORKSHOP_PROFILE: WorkshopProfile = {
  ...WORKSHOP_PRESETS.DIAGNOSTIC,
  id: '',
  tradeName: '',
  city: 'Quito',
  whatsappPhone: '',
  ruc: '',
};

const BLANK_FISCAL_SETTINGS: FiscalProfileSettings = {
  legalName: '',
  taxRegime: 'RIMPE_EMPRENDEDOR',
  sriEnabled: true,
  isPublicListed: true,
};

export function AutoRedApp() {
  const router = useRouter();
  const [sessionUser, setSessionUser] = useState<WorkshopSessionUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [dbOrgId, setDbOrgId] = useState<string | null>(null);
  const [profile, setProfile] = useState<WorkshopProfile>(BLANK_WORKSHOP_PROFILE);
  const [fiscalSettings, setFiscalSettings] =
    useState<FiscalProfileSettings>(BLANK_FISCAL_SETTINGS);

  const [orders, setOrders] = useState<WorkOrder[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItemWithWarehouse[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [billingDocs, setBillingDocs] = useState<BillingDocumentRecord[]>([]);
  const [fleets, setFleets] = useState<FleetAccount[]>([]);
  const [partsRfqs, setPartsRfqs] = useState<PartsQuoteRequest[]>([]);
  const [insuranceClaims, setInsuranceClaims] = useState<InsuranceClaim[]>([]);
  const [libraryDocs, setLibraryDocs] = useState<PrivateLibraryDoc[]>([]);
  const [directoryWorkshops, setDirectoryWorkshops] = useState<VerifiedWorkshopListing[]>([]);
  const hydratedRef = useRef(false);

  const [route, setRoute] = useState<ActiveRoute>({ type: 'SECTION', section: 'ORDERS' });
  const [networkTab, setNetworkTab] = useState<NetworkTab>('SUBORDERS');
  const [searchQuery, setSearchQuery] = useState('');
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('ALL');
  const [selectedStage, setSelectedStage] = useState<string>('ALL');
  const [showReception, setShowReception] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);

  const showToast = useCallback((type: ToastState['type'], message: string) => {
    setToast({ type, message });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 5000);
  }, []);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (isUnauthorizedError(err)) {
        showToast('error', 'Tu sesión expiró. Redirigiendo al inicio de sesión...');
        router.replace('/login');
        return;
      }
      showToast('error', getErrorMessage(err, fallbackMessage));
    },
    [router, showToast]
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Verificación de sesión + hidratación real desde PostgreSQL (todos los módulos en nube)
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      try {
        const meRes = await fetch('/api/auth/me', { cache: 'no-store' });
        const meData = (await meRes.json().catch(() => ({}))) as {
          authenticated?: boolean;
          user?: {
            id: string;
            email: string;
            fullName: string;
            role: WorkshopRole | 'GARAGE_OWNER';
            organizationId: string | null;
          } | null;
        };

        if (cancelled) return;

        if (!meRes.ok || !meData.authenticated || !meData.user) {
          router.replace('/login');
          return;
        }

        if (meData.user.role === 'GARAGE_OWNER') {
          router.replace('/garage');
          return;
        }

        const confirmedUser: WorkshopSessionUser = {
          id: meData.user.id,
          email: meData.user.email,
          fullName: meData.user.fullName,
          role: meData.user.role,
          organizationId: meData.user.organizationId,
        };

        setSessionUser(confirmedUser);
        if (confirmedUser.organizationId) {
          setDbOrgId(confirmedUser.organizationId);
        }

        const storageKey = `${STORAGE_KEY_PREFIX}_${confirmedUser.organizationId ?? confirmedUser.id}`;

        try {
          const isTech = confirmedUser.role === 'WORKSHOP_TECHNICIAN';
          const [
            orgRes,
            ordersRes,
            inventoryRes,
            rfqRes,
            billingRes,
            fleetsRes,
            claimsRes,
            libraryRes,
            directoryRes,
          ] = await Promise.all([
            fetchOrganizationProfileFromDb(),
            fetchOrdersFromDb(),
            fetchInventoryFromDb(),
            isTech ? Promise.resolve(null) : fetchRfqsFromDb(),
            isTech ? Promise.resolve(null) : fetchBillingDocsFromDb(),
            isTech ? Promise.resolve(null) : fetchFleetsFromDb(),
            isTech ? Promise.resolve(null) : fetchInsuranceClaimsFromDb(),
            fetchLibraryDocsFromDb(),
            fetchDirectoryWorkshopsFromDb().catch(() => []),
          ]);

          if (cancelled) return;

          if (orgRes?.profile) {
            setProfile(orgRes.profile);
          }
          if (orgRes?.fiscalSettings) {
            setFiscalSettings(orgRes.fiscalSettings);
          }

          const resolvedOrgId =
            orgRes?.organization?.id ||
            ordersRes.organizationId ||
            inventoryRes.organizationId ||
            rfqRes?.organizationId ||
            billingRes?.organizationId ||
            confirmedUser.organizationId ||
            null;

          if (resolvedOrgId) {
            setDbOrgId(resolvedOrgId);
          }
          if (Array.isArray(ordersRes.orders)) {
            setOrders(ordersRes.orders);
          }
          if (Array.isArray(inventoryRes.items)) {
            setInventoryItems(inventoryRes.items);
          }
          if (Array.isArray(inventoryRes.movements)) {
            setMovements(inventoryRes.movements);
          }
          if (rfqRes && Array.isArray(rfqRes.requests)) {
            setPartsRfqs(rfqRes.requests);
          }
          if (billingRes && Array.isArray(billingRes.documents)) {
            setBillingDocs(billingRes.documents);
          }
          if (fleetsRes && Array.isArray(fleetsRes.fleets)) {
            setFleets(fleetsRes.fleets);
          }
          if (claimsRes && Array.isArray(claimsRes.claims)) {
            setInsuranceClaims(claimsRes.claims);
          }
          if (libraryRes && Array.isArray(libraryRes.docs)) {
            setLibraryDocs(libraryRes.docs);
          }
          if (Array.isArray(directoryRes)) {
            setDirectoryWorkshops(directoryRes);
          }
        } catch (err) {
          if (cancelled) return;
          if (isUnauthorizedError(err)) {
            router.replace('/login');
            return;
          }
          // Respaldo offline desde caché del mismo taller si no hay conexión
          try {
            const raw = localStorage.getItem(storageKey);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed.profile) setProfile(parsed.profile);
              if (parsed.fiscalSettings) setFiscalSettings(parsed.fiscalSettings);
              if (Array.isArray(parsed.orders)) setOrders(parsed.orders);
              if (Array.isArray(parsed.inventoryItems)) setInventoryItems(parsed.inventoryItems);
              if (Array.isArray(parsed.movements)) setMovements(parsed.movements);
              if (Array.isArray(parsed.partsRfqs)) setPartsRfqs(parsed.partsRfqs);
              if (Array.isArray(parsed.billingDocs)) setBillingDocs(parsed.billingDocs);
              if (Array.isArray(parsed.fleets)) setFleets(parsed.fleets);
              if (Array.isArray(parsed.insuranceClaims)) setInsuranceClaims(parsed.insuranceClaims);
              if (Array.isArray(parsed.libraryDocs)) setLibraryDocs(parsed.libraryDocs);
              if (Array.isArray(parsed.directoryWorkshops)) {
                setDirectoryWorkshops(parsed.directoryWorkshops);
              }
            }
          } catch {
            // Mantener estado vacío
          }
          showToast(
            'error',
            'No se pudo conectar con la nube. Trabajando con copia local temporal.'
          );
        } finally {
          if (!cancelled) {
            hydratedRef.current = true;
            setAuthChecking(false);
          }
        }
      } catch {
        if (!cancelled) {
          router.replace('/login');
        }
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [router, showToast]);

  useEffect(() => {
    if (!hydratedRef.current || !sessionUser) return;
    try {
      const storageKey = `${STORAGE_KEY_PREFIX}_${sessionUser.organizationId ?? sessionUser.id}`;
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          profile,
          fiscalSettings,
          orders,
          inventoryItems,
          movements,
          billingDocs,
          fleets,
          partsRfqs,
          insuranceClaims,
          libraryDocs,
          directoryWorkshops,
        })
      );
    } catch {
      // Ignorar cuota localStorage
    }
  }, [
    sessionUser,
    profile,
    fiscalSettings,
    orders,
    inventoryItems,
    movements,
    billingDocs,
    fleets,
    partsRfqs,
    insuranceClaims,
    libraryDocs,
    directoryWorkshops,
  ]);

  const userRole: WorkshopRole = sessionUser?.role ?? 'WORKSHOP_TECHNICIAN';
  const isOwner = userRole === 'WORKSHOP_OWNER';
  const isTechnician = userRole === 'WORKSHOP_TECHNICIAN';

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/login');
      router.refresh();
    }
  };

  const handleApplyOrganizationProfile = async (
    nextProfile: WorkshopProfile,
    nextFiscal: FiscalProfileSettings
  ) => {
    if (!isOwner) return;
    if (offlineMode) {
      setProfile(nextProfile);
      setFiscalSettings(nextFiscal);
      setSelectedStage('ALL');
      showToast('info', 'Perfil actualizado en modo offline. Sincroniza cuando vuelva la señal.');
      return;
    }

    const updated = await updateOrganizationProfileInDb(nextProfile, nextFiscal);
    setProfile(updated.profile);
    setFiscalSettings(updated.fiscalSettings);
    setSelectedStage('ALL');
    showToast('success', 'Perfil del taller y datos SRI guardados en la nube.');

    // Refrescar directorio público por si activó o desactivó visibilidad
    void fetchDirectoryWorkshopsFromDb()
      .then((list) => setDirectoryWorkshops(list))
      .catch(() => {});
  };

  const pendingSyncCount = useMemo(() => orders.filter((o) => !o.synced).length, [orders]);

  const handleSyncOfflineQueue = async () => {
    setOfflineMode(false);
    const unsynced = orders.filter((o) => !o.synced);
    let failedCount = 0;

    for (const pendingOrder of unsynced) {
      try {
        if (!isValidUuid(pendingOrder.id)) {
          if (!isTechnician) {
            await createOrderInDb(pendingOrder, dbOrgId ?? undefined);
          }
        } else {
          await syncOrderDiffToDb(pendingOrder, pendingOrder);
        }
      } catch (err) {
        failedCount += 1;
        if (isUnauthorizedError(err)) {
          handleApiError(err, 'Sesión expirada.');
          return;
        }
      }
    }

    try {
      const [
        orgRes,
        ordersRes,
        inventoryRes,
        rfqRes,
        billingRes,
        fleetsRes,
        claimsRes,
        libraryRes,
        directoryRes,
      ] = await Promise.all([
        fetchOrganizationProfileFromDb(),
        fetchOrdersFromDb(dbOrgId ?? undefined),
        fetchInventoryFromDb(dbOrgId ?? undefined),
        isTechnician ? Promise.resolve(null) : fetchRfqsFromDb(dbOrgId ?? undefined),
        isTechnician ? Promise.resolve(null) : fetchBillingDocsFromDb(),
        isTechnician ? Promise.resolve(null) : fetchFleetsFromDb(),
        isTechnician ? Promise.resolve(null) : fetchInsuranceClaimsFromDb(),
        fetchLibraryDocsFromDb(),
        fetchDirectoryWorkshopsFromDb().catch(() => []),
      ]);
      if (orgRes?.profile) setProfile(orgRes.profile);
      if (orgRes?.fiscalSettings) setFiscalSettings(orgRes.fiscalSettings);
      setOrders(ordersRes.orders);
      setInventoryItems(inventoryRes.items);
      setMovements(inventoryRes.movements);
      if (rfqRes) setPartsRfqs(rfqRes.requests);
      if (billingRes) setBillingDocs(billingRes.documents);
      if (fleetsRes) setFleets(fleetsRes.fleets);
      if (claimsRes) setInsuranceClaims(claimsRes.claims);
      if (libraryRes) setLibraryDocs(libraryRes.docs);
      if (Array.isArray(directoryRes)) setDirectoryWorkshops(directoryRes);

      if (failedCount > 0) {
        showToast(
          'error',
          `Se sincronizó parcialmente (${failedCount} orden(es) no pudieron enviarse).`
        );
      } else {
        showToast('success', 'Datos sincronizados correctamente con la nube.');
      }
    } catch (err) {
      handleApiError(err, 'No se pudo completar la sincronización con la nube.');
    }
  };

  const handleCreateOrder = (newOrder: WorkOrder) => {
    if (isTechnician) return;
    const tempId = newOrder.id;
    const optimisticOrder: WorkOrder = {
      ...newOrder,
      organizationId: dbOrgId ?? newOrder.organizationId,
      synced: !offlineMode,
    };

    setOrders((prev) => [optimisticOrder, ...prev]);
    setRoute({ type: 'ORDER_DETAIL', orderId: tempId });

    if (offlineMode) {
      showToast('info', 'Orden guardada en cola offline. Presiona "Sincronizar" al volver la señal.');
      return;
    }

    void createOrderInDb(optimisticOrder, dbOrgId ?? undefined)
      .then((persisted) => {
        setOrders((prev) =>
          prev.map((o) => (o.id === tempId ? { ...persisted, synced: true } : o))
        );
        setRoute((currentRoute) =>
          currentRoute.type === 'ORDER_DETAIL' && currentRoute.orderId === tempId
            ? { type: 'ORDER_DETAIL', orderId: persisted.id }
            : currentRoute
        );
        showToast('success', `Orden ${persisted.orderNumber} guardada en la nube.`);
      })
      .catch((err) => {
        setOrders((prev) =>
          prev.map((o) => (o.id === tempId ? { ...o, synced: false } : o))
        );
        handleApiError(
          err,
          'No se pudo guardar la orden en la nube. Quedó marcada pendiente de sincronización.'
        );
      });
  };

  const handleUpdateOrder = (updated: WorkOrder) => {
    const previousOrder = orders.find((o) => o.id === updated.id);
    const withSync: WorkOrder = offlineMode ? { ...updated, synced: false } : updated;

    setOrders((prev) => prev.map((o) => (o.id === updated.id ? withSync : o)));

    if (offlineMode || !previousOrder || !isValidUuid(updated.id)) return;

    const deletedLines = previousOrder.commercialLines.length > updated.commercialLines.length;

    void syncOrderDiffToDb(previousOrder, updated)
      .then(async (persisted) => {
        if (persisted) {
          setOrders((prev) =>
            prev.map((o) => (o.id === persisted.id ? { ...persisted, synced: true } : o))
          );
        }
        if (deletedLines) {
          const invRes = await fetchInventoryFromDb(dbOrgId ?? undefined).catch(() => null);
          if (invRes) {
            setInventoryItems(invRes.items);
            setMovements(invRes.movements);
          }
        }
      })
      .catch((err) => {
        setOrders((prev) =>
          prev.map((o) => (o.id === updated.id ? { ...previousOrder, synced: false } : o))
        );
        handleApiError(err, 'No se pudo guardar el cambio en la orden.');
      });
  };

  /** Despachar un repuesto propio de bodega a una orden -> descuenta Kardex solo WORKSHOP_STOCK */
  const handleAddInventoryPartToOrder = (
    orderId: string,
    item: InventoryItemWithWarehouse
  ) => {
    if (isTechnician) return;
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder || item.stockOnHand <= 0) return;

    const nextStock = Number((item.stockOnHand - 1).toFixed(2));
    const nowIso = new Date().toISOString();
    const newLineId = `cl-inv-${Date.now()}`;

    setInventoryItems((prev) =>
      prev.map((inv) => (inv.id === item.id ? { ...inv, stockOnHand: nextStock } : inv))
    );

    setMovements((prev) => [
      {
        id: `mov-${Date.now()}`,
        inventoryItemId: item.id,
        itemName: item.name,
        sku: item.sku,
        movementType: 'WORK_ORDER_OUT',
        quantityDelta: -1,
        balanceAfter: nextStock,
        unitCost: item.averageCost,
        orderNumber: targetOrder.orderNumber,
        partOrigin: 'WORKSHOP_STOCK',
        notes: `Despacho directo desde ${item.warehouse} a orden ${targetOrder.orderNumber}`,
        createdAt: nowIso,
      },
      ...prev,
    ]);

    const nextOrder: WorkOrder = {
      ...targetOrder,
      synced: !offlineMode,
      commercialLines: [
        ...targetOrder.commercialLines,
        {
          id: newLineId,
          catalogCode: item.sku,
          lineType: 'PART',
          description: item.name,
          partOrigin: 'WORKSHOP_STOCK',
          warrantyMonths: item.defaultWarrantyMonths,
          quantity: 1,
          unitPrice: item.salePrice,
          approvalState: 'APPROVED',
          approvedAt: nowIso,
        },
      ],
      internalLedger: isOwner
        ? {
            ...targetOrder.internalLedger,
            partsActualCost: Number(
              (targetOrder.internalLedger.partsActualCost + item.averageCost).toFixed(2)
            ),
          }
        : targetOrder.internalLedger,
      updatedAt: nowIso,
    };

    setOrders((prev) => prev.map((o) => (o.id === targetOrder.id ? nextOrder : o)));

    if (offlineMode || !isValidUuid(targetOrder.id)) return;

    void syncOrderDiffToDb(targetOrder, nextOrder, {
      inventoryItemIdByLineId: { [newLineId]: item.id },
    })
      .then(async (persisted) => {
        if (persisted) {
          setOrders((prev) =>
            prev.map((o) => (o.id === persisted.id ? { ...persisted, synced: true } : o))
          );
        }
        const invRes = await fetchInventoryFromDb(dbOrgId ?? undefined);
        setInventoryItems(invRes.items);
        setMovements(invRes.movements);
      })
      .catch((err) => {
        setOrders((prev) =>
          prev.map((o) => (o.id === targetOrder.id ? { ...targetOrder, synced: false } : o))
        );
        handleApiError(err, 'No se pudo descontar el repuesto de bodega en el servidor.');
      });
  };

  /** Crear ítem nuevo en bodega y persistirlo en PostgreSQL */
  const handleAddInventoryItem = (item: InventoryItemWithWarehouse) => {
    if (isTechnician) return;
    const tempId = item.id;
    setInventoryItems((prev) => [item, ...prev]);

    if (offlineMode) return;

    void createInventoryItemInDb(item, dbOrgId ?? undefined)
      .then((persisted) => {
        setInventoryItems((prev) =>
          prev.map((inv) => (inv.id === tempId ? persisted : inv))
        );
        showToast('success', `Ítem ${persisted.sku} agregado al inventario.`);
      })
      .catch((err) => {
        setInventoryItems((prev) => prev.filter((inv) => inv.id !== tempId));
        handleApiError(err, 'No se pudo guardar el ítem en el inventario.');
      });
  };

  /** Registrar compra / ingreso a bodega con recálculo de costo promedio */
  const handleRegisterInventoryPurchase = (
    itemId: string,
    quantity: number,
    unitCost: number,
    notes: string
  ) => {
    if (isTechnician) return;
    const target = inventoryItems.find((i) => i.id === itemId);
    if (!target) return;

    const nextBalance = Number((target.stockOnHand + quantity).toFixed(2));
    const weightedAvg =
      nextBalance > 0
        ? Number(
            (
              (target.stockOnHand * target.averageCost + quantity * unitCost) /
              nextBalance
            ).toFixed(2)
          )
        : unitCost;

    setInventoryItems((prev) =>
      prev.map((i) =>
        i.id === itemId ? { ...i, stockOnHand: nextBalance, averageCost: weightedAvg } : i
      )
    );

    setMovements((prev) => [
      {
        id: `mov-${Date.now()}`,
        inventoryItemId: target.id,
        itemName: target.name,
        sku: target.sku,
        movementType: 'PURCHASE_IN',
        quantityDelta: quantity,
        balanceAfter: nextBalance,
        unitCost,
        notes,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);

    if (offlineMode || !isValidUuid(itemId)) return;

    void registerInventoryPurchaseInDb({
      organizationId: dbOrgId ?? undefined,
      itemId,
      quantity,
      unitCost,
      notes,
    })
      .then(async () => {
        const invRes = await fetchInventoryFromDb(dbOrgId ?? undefined);
        setInventoryItems(invRes.items);
        setMovements(invRes.movements);
        showToast('success', 'Ingreso a bodega registrado en Kardex.');
      })
      .catch((err) => {
        handleApiError(err, 'No se pudo registrar el ingreso en el servidor.');
      });
  };

  /** Crear solicitud RFQ y obtener su UUID real para enlace público /rfq/[uuid] */
  const handleCreateRfqRequest = (req: PartsQuoteRequest) => {
    if (isTechnician) return;
    const tempId = req.id;
    setPartsRfqs((prev) => [req, ...prev]);

    if (offlineMode) return;

    void createRfqInDb(req, dbOrgId ?? undefined)
      .then((persisted) => {
        if (!persisted) return;
        setPartsRfqs((prev) => prev.map((r) => (r.id === tempId ? persisted : r)));
        showToast('success', 'Solicitud de cotización creada y lista para enviar por WhatsApp.');
      })
      .catch((err) => {
        setPartsRfqs((prev) => prev.filter((r) => r.id !== tempId));
        handleApiError(err, 'No se pudo guardar la solicitud de cotización.');
      });
  };

  /** Registrar oferta manual de un almacén en PostgreSQL */
  const handleAddRfqOffer = (requestId: string, offer: PartsQuoteOffer) => {
    if (isTechnician) return;
    const tempOfferId = offer.id;
    setPartsRfqs((prev) =>
      prev.map((r) =>
        r.id === requestId ? { ...r, status: 'COMPARING', offers: [...r.offers, offer] } : r
      )
    );

    if (offlineMode || !isValidUuid(requestId)) return;

    void submitRfqOfferInDb(requestId, offer)
      .then((persistedOffer) => {
        if (!persistedOffer) return;
        setPartsRfqs((prev) =>
          prev.map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  status: 'COMPARING',
                  offers: r.offers.map((o) => (o.id === tempOfferId ? persistedOffer : o)),
                }
              : r
          )
        );
      })
      .catch((err) => {
        handleApiError(err, 'No se pudo guardar la oferta del almacén.');
      });
  };

  const handleRefreshRfqs = async () => {
    if (isTechnician) return;
    try {
      const rfqRes = await fetchRfqsFromDb(dbOrgId ?? undefined);
      setPartsRfqs(rfqRes.requests);
    } catch (err) {
      handleApiError(err, 'No se pudieron actualizar las cotizaciones.');
    }
  };

  /** Emitir comprobante/proforma/datos SRI y persistir en PostgreSQL (sin firma XML/.p12) */
  const handleEmitBillingDocument = (doc: BillingDocumentRecord) => {
    if (isTechnician) return;
    const tempId = doc.id;
    setBillingDocs((prev) => [doc, ...prev]);

    if (offlineMode || !isValidUuid(doc.workOrderId)) return;

    void createBillingDocInDb({
      workOrderId: doc.workOrderId,
      docType: doc.docType,
      taxRegime: doc.taxRegime,
      buyerName: doc.buyerName,
      buyerIdNumber: doc.buyerIdNumber,
    })
      .then((persisted) => {
        if (!persisted) return;
        setBillingDocs((prev) =>
          prev.map((item) => (item.id === tempId ? persisted : item))
        );
        showToast('success', `Comprobante ${persisted.sequenceNumber} guardado en la nube.`);
      })
      .catch((err) => {
        setBillingDocs((prev) => prev.filter((item) => item.id !== tempId));
        handleApiError(err, 'No se pudo emitir el comprobante en el servidor.');
      });
  };

  /** Adjudicar cotización de almacén externo -> agrega a orden como THIRD_PARTY_BOUGHT (no descuadra Kardex) */
  const handleAwardPartsOffer = (
    requestId: string,
    offer: PartsQuoteOffer,
    retailPriceToClient: number
  ) => {
    if (isTechnician) return;
    const rfq = partsRfqs.find((r) => r.id === requestId);
    if (!rfq) return;

    setPartsRfqs((prev) =>
      prev.map((r) =>
        r.id === requestId ? { ...r, status: 'AWARDED', awardedOfferId: offer.id } : r
      )
    );

    if (!offlineMode) {
      void awardRfqOfferInDb(requestId, offer.id, dbOrgId ?? undefined).catch((err) => {
        handleApiError(err, 'No se pudo registrar la adjudicación en el servidor.');
      });
    }

    const linkedOrder = orders.find((o) => o.id === rfq.workOrderId);
    if (!linkedOrder) return;

    handleUpdateOrder({
      ...linkedOrder,
      commercialLines: [
        ...linkedOrder.commercialLines,
        {
          id: `cl-rfq-${Date.now()}`,
          lineType: 'PART',
          description: `${rfq.partDescription} (${offer.brandOffered})`,
          partOrigin: 'THIRD_PARTY_BOUGHT',
          warrantyMonths: offer.warrantyMonths,
          quantity: rfq.quantity,
          unitPrice: retailPriceToClient,
          approvalState: 'PENDING',
        },
      ],
      internalLedger: isOwner
        ? {
            ...linkedOrder.internalLedger,
            partsActualCost: Number(
              (linkedOrder.internalLedger.partsActualCost + offer.unitCost * rfq.quantity).toFixed(
                2
              )
            ),
            supplierNotes: `${linkedOrder.internalLedger.supplierNotes ? `${linkedOrder.internalLedger.supplierNotes} | ` : ''}Adjudicado a ${offer.supplierName} (${formatUsd(offer.unitCost)} c/u)`.trim(),
          }
        : linkedOrder.internalLedger,
      updatedAt: new Date().toISOString(),
    });
  };

  /** Derivar suborden directamente desde el Directorio de Talleres Verificados */
  const handleDeriveFromDirectory = (
    orderId: string,
    partner: VerifiedWorkshopListing,
    componentDescription: string,
    technicalBrief: string,
    hideCustomerIdentity: boolean
  ) => {
    if (isTechnician) return;
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder) return;

    const newSub: SubWorkOrder = {
      id: `sub-${Date.now()}`,
      guestToken: `guest-${Math.random().toString(36).slice(2, 10)}`,
      partnerName: partner.tradeName,
      partnerWhatsapp: partner.whatsappPhone,
      hideCustomerIdentity,
      componentDescription,
      technicalBrief,
      originPhotos: targetOrder.technical.photos.slice(0, 1),
      partnerPhotos: [],
      partnerCost: null,
      status: 'SENT',
      createdAt: new Date().toISOString(),
    };

    handleUpdateOrder({
      ...targetOrder,
      subOrders: [...targetOrder.subOrders, newSub],
      updatedAt: new Date().toISOString(),
    });

    setRoute({ type: 'PARTNER_GUEST_LINK', orderId: targetOrder.id, subOrderId: newSub.id });
  };

  const handleClientDecision = (orderId: string, lineId: string, state: ApprovalState) => {
    const targetOrder = orders.find((o) => o.id === orderId);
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
        const anyApproved = nextLines.some((l) => l.approvalState === 'APPROVED');
        return {
          ...o,
          status:
            !anyPending && anyApproved && o.status === 'AWAITING_APPROVAL'
              ? 'IN_PROGRESS'
              : o.status,
          commercialLines: nextLines,
          updatedAt: new Date().toISOString(),
        };
      })
    );

    if (offlineMode || !targetOrder?.clientShareToken) return;

    void decideClientLineInDb(targetOrder.clientShareToken, lineId, state).catch((err) => {
      handleApiError(err, 'No se pudo guardar la decisión del cliente.');
    });
  };

  const handlePartnerSubOrderUpdate = (orderId: string, updatedSub: SubWorkOrder) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              subOrders: o.subOrders.map((s) => (s.id === updatedSub.id ? updatedSub : s)),
              updatedAt: new Date().toISOString(),
            }
          : o
      )
    );

    if (offlineMode || !updatedSub.guestToken) return;

    void submitPartnerSubOrderInDb(updatedSub.guestToken, updatedSub).catch((err) => {
      handleApiError(err, 'No se pudo guardar la actualización de la suborden.');
    });
  };

  /** Flotas corporativas en PostgreSQL */
  const handleAddFleet = (fleet: FleetAccount) => {
    if (isTechnician) return;
    const tempId = fleet.id;
    setFleets((prev) => [fleet, ...prev]);

    if (offlineMode) return;

    void createFleetInDb(fleet)
      .then((persisted) => {
        setFleets((prev) => prev.map((f) => (f.id === tempId ? persisted : f)));
        showToast('success', `Flota "${persisted.companyName}" guardada en la nube.`);
      })
      .catch((err) => {
        setFleets((prev) => prev.filter((f) => f.id !== tempId));
        handleApiError(err, 'No se pudo guardar la cuenta de flota.');
      });
  };

  const handleAddVehicleToFleet = (
    fleetId: string,
    vehicle: FleetAccount['vehicles'][number]
  ) => {
    if (isTechnician) return;
    const previousFleet = fleets.find((f) => f.id === fleetId);
    setFleets((prev) =>
      prev.map((f) =>
        f.id === fleetId ? { ...f, vehicles: [...f.vehicles, vehicle] } : f
      )
    );

    if (offlineMode || !isValidUuid(fleetId)) return;

    void addVehicleToFleetInDb(fleetId, vehicle)
      .then(async () => {
        const fresh = await fetchFleetsFromDb();
        setFleets(fresh.fleets);
        showToast('success', `Vehículo ${vehicle.plateDisplay} vinculado a la flota.`);
      })
      .catch((err) => {
        if (previousFleet) {
          setFleets((prev) => prev.map((f) => (f.id === fleetId ? previousFleet : f)));
        }
        handleApiError(err, 'No se pudo vincular el vehículo a la flota.');
      });
  };

  /** Siniestros y aseguradoras en PostgreSQL */
  const handleSaveInsuranceClaim = (claim: InsuranceClaim) => {
    if (isTechnician) return;
    const previousClaim = insuranceClaims.find((c) => c.workOrderId === claim.workOrderId);
    setInsuranceClaims((prev) => {
      const exists = prev.some((c) => c.workOrderId === claim.workOrderId);
      return exists
        ? prev.map((c) => (c.workOrderId === claim.workOrderId ? claim : c))
        : [claim, ...prev];
    });

    if (offlineMode || !isValidUuid(claim.workOrderId)) return;

    void saveInsuranceClaimInDb(claim)
      .then((persisted) => {
        if (!persisted) return;
        setInsuranceClaims((prev) =>
          prev.map((c) => (c.workOrderId === persisted.workOrderId ? persisted : c))
        );
        showToast('success', 'Expediente de siniestro guardado en la nube.');
      })
      .catch((err) => {
        setInsuranceClaims((prev) => {
          if (previousClaim) {
            return prev.map((c) =>
              c.workOrderId === claim.workOrderId ? previousClaim : c
            );
          }
          return prev.filter((c) => c.workOrderId !== claim.workOrderId);
        });
        handleApiError(err, 'No se pudo guardar el expediente de siniestro.');
      });
  };

  /** Biblioteca técnica privada en PostgreSQL */
  const handleAddLibraryDoc = (doc: PrivateLibraryDoc) => {
    const tempId = doc.id;
    setLibraryDocs((prev) => [doc, ...prev]);

    if (offlineMode) return;

    void createLibraryDocInDb(doc)
      .then((persisted) => {
        setLibraryDocs((prev) => prev.map((d) => (d.id === tempId ? persisted : d)));
        showToast('success', 'Ficha guardada en la biblioteca técnica del taller.');
      })
      .catch((err) => {
        setLibraryDocs((prev) => prev.filter((d) => d.id !== tempId));
        handleApiError(err, 'No se pudo guardar la ficha en la biblioteca.');
      });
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
      return (
        plateMatch ||
        order.orderNumber.toLowerCase().includes(cleanSearch) ||
        order.customer.fullName.toLowerCase().includes(cleanSearch) ||
        `${order.asset.brand} ${order.asset.model}`.toLowerCase().includes(cleanSearch)
      );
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
    const lowStock = inventoryItems.filter((i) => i.stockOnHand <= i.minStockAlert).length;
    return { activeOrders, approvedSum, paidSum, lowStock };
  }, [orders, inventoryItems]);

  if (authChecking || !sessionUser) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl px-6 py-5 text-center space-y-2">
          <div className="w-9 h-9 rounded-xl bg-slate-950 text-white font-bold text-sm flex items-center justify-center mx-auto">
            AR
          </div>
          <p className="text-sm font-semibold text-slate-800">
            Cargando tu espacio de AutoRed Talleres...
          </p>
        </div>
      </div>
    );
  }

  const activeOrder =
    route.type !== 'SECTION' ? orders.find((o) => o.id === route.orderId) : undefined;
  const activeSubOrder =
    route.type === 'PARTNER_GUEST_LINK' && activeOrder
      ? activeOrder.subOrders.find((s) => s.id === route.subOrderId)
      : undefined;

  const isExternalShareView =
    route.type === 'CLIENT_LINK' ||
    route.type === 'PASSPORT_LINK' ||
    route.type === 'PARTNER_GUEST_LINK';

  const navItems: Array<{
    id: MainSection;
    label: string;
    mobileLabel: string;
    icon: React.FC<{ className?: string }>;
    visible: boolean;
  }> = [
    { id: 'ORDERS', label: 'Órdenes', mobileLabel: 'Órdenes', icon: ClipboardList, visible: true },
    { id: 'INVENTORY', label: 'Inventario', mobileLabel: 'Stock', icon: Package, visible: true },
    {
      id: 'FLEETS',
      label: 'Flotas',
      mobileLabel: 'Flotas',
      icon: Building2,
      visible: !isTechnician,
    },
    {
      id: 'BILLING',
      label: 'Caja y SRI',
      mobileLabel: 'SRI',
      icon: Receipt,
      visible: !isTechnician,
    },
    { id: 'NETWORK', label: 'Red', mobileLabel: 'Red', icon: Network, visible: true },
  ];

  const visibleNavItems = navItems.filter((item) => item.visible);

  const networkTabs: Array<{ id: NetworkTab; label: string; visible: boolean }> = [
    { id: 'SUBORDERS', label: `Subórdenes (${allSubOrders.length})`, visible: !isTechnician },
    { id: 'RFQ', label: `Almacenes RFQ (${partsRfqs.length})`, visible: !isTechnician },
    { id: 'DIRECTORY', label: `Directorio (${directoryWorkshops.length})`, visible: true },
    { id: 'LIBRARY', label: 'Biblioteca Privada', visible: true },
  ];

  const visibleNetworkTabs = networkTabs.filter((t) => t.visible);
  const effectiveNetworkTab: NetworkTab = visibleNetworkTabs.some((t) => t.id === networkTab)
    ? networkTab
    : visibleNetworkTabs[0]?.id ?? 'LIBRARY';

  const currentSection: MainSection =
    route.type === 'SECTION' && visibleNavItems.some((item) => item.id === route.section)
      ? route.section
      : 'ORDERS';

  const displayTradeName = profile.tradeName || 'Mi Taller';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:max-w-md z-50"
        >
          <div
            className={`px-4 py-3 rounded-xl border shadow-lg flex items-start gap-2.5 text-xs font-semibold ${
              toast.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : toast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            ) : (
              <AlertCircle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  toast.type === 'error' ? 'text-red-700' : 'text-amber-700'
                }`}
              />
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

      {!isExternalShareView && (
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setRoute({ type: 'SECTION', section: 'ORDERS' })}
              className="font-display text-lg font-extrabold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
            >
              AutoRed
            </button>

            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              {visibleNavItems.map((item) => {
                const isActive = route.type === 'SECTION' && currentSection === item.id;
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
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden xl:flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs">
                <span className="font-semibold text-slate-900 max-w-[130px] truncate">
                  {sessionUser.fullName}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-semibold text-[10px]">
                  {ROLE_LABELS[sessionUser.role]}
                </span>
              </div>

              {isOwner && (
                <button
                  type="button"
                  onClick={() => setShowTeamModal(true)}
                  className="min-h-[40px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                  title="Gestionar equipo y roles del taller"
                >
                  <Users className="w-4 h-4 text-slate-700" />
                  <span className="hidden sm:inline">Equipo</span>
                </button>
              )}

              {!isTechnician && (
                <button
                  type="button"
                  onClick={() => setShowReception(true)}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span className="hidden sm:inline">Nueva recepción</span>
                  <span className="sm:hidden">Nueva</span>
                </button>
              )}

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
        </header>
      )}

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-12">
        {route.type === 'CLIENT_LINK' && activeOrder && !isTechnician && (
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
            historyEntries={[]}
            onBack={() => setRoute({ type: 'ORDER_DETAIL', orderId: activeOrder.id })}
          />
        )}

        {route.type === 'PARTNER_GUEST_LINK' && activeOrder && activeSubOrder && !isTechnician && (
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
            inventoryItems={inventoryItems}
            insuranceClaim={insuranceClaims.find((c) => c.workOrderId === activeOrder.id)}
            userRole={userRole}
            onBack={() => setRoute({ type: 'SECTION', section: 'ORDERS' })}
            onUpdateOrder={handleUpdateOrder}
            onAddInventoryPartToOrder={handleAddInventoryPartToOrder}
            onSaveInsuranceClaim={handleSaveInsuranceClaim}
            onOpenClientPreview={(orderId) => setRoute({ type: 'CLIENT_LINK', orderId })}
            onOpenPassportPreview={(orderId) => setRoute({ type: 'PASSPORT_LINK', orderId })}
            onOpenPartnerGuestPreview={(orderId, subOrderId) =>
              setRoute({ type: 'PARTNER_GUEST_LINK', orderId, subOrderId })
            }
          />
        )}

        {route.type === 'SECTION' && currentSection === 'ORDERS' && (
          <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">
                  {displayTradeName} · {profile.city || 'Ecuador'}
                  {profile.ruc ? ` · RUC ${profile.ruc}` : ''} ·{' '}
                  <strong className="text-slate-700">
                    {sessionUser.fullName} ({ROLE_LABELS[sessionUser.role]})
                  </strong>
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight mt-0.5">
                  {profile.profileLabel}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setShowOnboarding(true)}
                    className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Sliders className="w-4 h-4 text-blue-700" />
                    Perfil taller y SRI
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOfflineMode((v) => !v)}
                  className={`min-h-[42px] px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                    offlineMode
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <CloudOff className="w-4 h-4" />
                  {offlineMode ? 'Sin señal (offline)' : 'Modo sin señal'}
                </button>
                {pendingSyncCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleSyncOfflineQueue()}
                    className="min-h-[42px] px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Sincronizar ({pendingSyncCount})
                  </button>
                )}
              </div>
            </div>

            <div
              className={`grid grid-cols-2 ${
                isTechnician ? 'lg:grid-cols-2' : 'lg:grid-cols-4'
              } gap-3 sm:gap-4`}
            >
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Órdenes activas</p>
                <p className="text-2xl font-mono font-bold text-slate-950 tabular-nums mt-1">
                  {metrics.activeOrders}
                </p>
              </div>
              {!isTechnician && (
                <>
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
                </>
              )}
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="text-xs text-slate-500">Alertas stock mínimo</p>
                <p className="text-2xl font-mono font-bold text-amber-700 tabular-nums mt-1">
                  {metrics.lowStock}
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
                    className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 ${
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
                  className={`min-h-[38px] px-3.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${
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
                    className={`min-h-[38px] px-3.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${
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

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
              {filteredOrders.length === 0 ? (
                <div className="px-6 py-12 text-center space-y-3">
                  <p className="text-base font-bold text-slate-900">
                    {orders.length === 0
                      ? `Bienvenido a ${displayTradeName}`
                      : 'No hay órdenes que coincidan con tu búsqueda'}
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {orders.length === 0
                      ? 'Tu taller está limpio y conectado a la nube. Registra el primer vehículo o pieza en mesón para empezar a operar.'
                      : 'Prueba limpiando el buscador o cambiando el filtro de estado.'}
                  </p>
                  {orders.length === 0 && !isTechnician && (
                    <button
                      type="button"
                      onClick={() => setShowReception(true)}
                      className="min-h-[44px] px-5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 inline-flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" />
                      Crear primera recepción
                    </button>
                  )}
                </div>
              ) : (
                filteredOrders.map((order) => {
                  const total = order.commercialLines
                    .filter((l) => l.approvalState !== 'REJECTED')
                    .reduce((s, l) => s + l.quantity * l.unitPrice, 0);
                  const paid = order.payments.reduce((s, p) => s + p.amount, 0);
                  const hasClaim = insuranceClaims.some((c) => c.workOrderId === order.id);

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
                          <span>
                            {order.stageName ? order.stageName : ORDER_STATUS_LABELS[order.status]}
                          </span>
                          {!order.synced && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 font-semibold">Pendiente sync</span>
                            </>
                          )}
                          {hasClaim && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-blue-700 font-semibold">Aseguradora</span>
                            </>
                          )}
                        </div>
                        <p className="text-base font-bold text-slate-950 truncate">
                          {order.asset.assetType === 'STANDALONE_PART'
                            ? `${order.asset.componentCategory ?? 'Pieza'} — ${order.asset.model}`
                            : `${order.asset.brand} ${order.asset.model} ${order.asset.year ?? ''}`}
                        </p>
                        <p className="text-xs text-slate-600 truncate">
                          {order.customer.fullName} · Técnico: {order.assignedTechnician}
                        </p>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        {!isTechnician && (
                          <div className="text-left sm:text-right">
                            <p className="text-sm font-mono font-bold text-slate-950 tabular-nums">
                              {formatUsd(total)}
                            </p>
                            <p className="text-xs font-mono text-slate-500 tabular-nums">
                              Cobrado {formatUsd(paid)}
                            </p>
                          </div>
                        )}
                        <ChevronRight className="w-5 h-5 text-slate-400" />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {route.type === 'SECTION' && currentSection === 'INVENTORY' && (
          <InventoryView
            items={inventoryItems}
            movements={movements}
            onAddItem={handleAddInventoryItem}
            onRegisterPurchase={handleRegisterInventoryPurchase}
          />
        )}

        {route.type === 'SECTION' && currentSection === 'FLEETS' && !isTechnician && (
          <FleetsView
            fleets={fleets}
            orders={orders}
            workshopName={displayTradeName}
            onAddFleet={handleAddFleet}
            onAddVehicleToFleet={handleAddVehicleToFleet}
            onOpenOrder={(orderId) => setRoute({ type: 'ORDER_DETAIL', orderId })}
          />
        )}

        {route.type === 'SECTION' && currentSection === 'BILLING' && !isTechnician && (
          <AccountingBillingView
            profile={profile}
            orders={orders}
            documents={billingDocs}
            onEmitDocument={handleEmitBillingDocument}
          />
        )}

        {route.type === 'SECTION' && currentSection === 'NETWORK' && (
          <div className="space-y-6">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto self-start">
              {visibleNetworkTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setNetworkTab(t.id)}
                  className={`min-h-[42px] px-4 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 ${
                    effectiveNetworkTab === t.id
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {effectiveNetworkTab === 'SUBORDERS' && !isTechnician && (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {allSubOrders.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Aún no tienes subórdenes enviadas a talleres especialistas.
                  </div>
                ) : (
                  allSubOrders.map(({ order, sub }) => (
                    <div
                      key={sub.id}
                      className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <p className="text-xs text-slate-500">
                          <strong className="text-slate-900">{sub.partnerName}</strong> ·{' '}
                          <span className="font-mono">{order.orderNumber}</span> ·{' '}
                          {order.asset.plateDisplay ?? 'Pieza'} {order.asset.brand}{' '}
                          {order.asset.model}
                        </p>
                        <p className="text-base font-bold text-slate-950">
                          {sub.componentDescription}
                        </p>
                        <p className="text-xs text-slate-600">
                          {sub.hideCustomerIdentity ? 'Cliente oculto' : 'Cliente visible'} · Costo
                          inter-taller:{' '}
                          <strong className="font-mono">
                            {sub.partnerCost !== null ? formatUsd(sub.partnerCost) : 'Pendiente'}
                          </strong>
                        </p>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setRoute({
                              type: 'PARTNER_GUEST_LINK',
                              orderId: order.id,
                              subOrderId: sub.id,
                            })
                          }
                          className="min-h-[42px] px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Abrir Guest Link
                        </button>
                        <button
                          type="button"
                          onClick={() => setRoute({ type: 'ORDER_DETAIL', orderId: order.id })}
                          className="min-h-[42px] px-3.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800"
                        >
                          Ver orden
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {effectiveNetworkTab === 'RFQ' && !isTechnician && (
              <PartsRfqView
                orders={orders}
                requests={partsRfqs}
                workshopName={displayTradeName}
                onCreateRequest={handleCreateRfqRequest}
                onAddOffer={handleAddRfqOffer}
                onAwardOffer={handleAwardPartsOffer}
                onRefreshRequests={handleRefreshRfqs}
              />
            )}

            {effectiveNetworkTab === 'DIRECTORY' && (
              <VerifiedDirectoryView
                workshops={directoryWorkshops}
                orders={orders}
                onDeriveFromDirectory={handleDeriveFromDirectory}
              />
            )}

            {effectiveNetworkTab === 'LIBRARY' && (
              <PrivateLibraryView
                workshopName={displayTradeName}
                docs={libraryDocs}
                onAddDoc={handleAddLibraryDoc}
              />
            )}
          </div>
        )}
      </main>

      {!isExternalShareView && (
        <nav
          className={`md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 h-16 grid ${
            visibleNavItems.length === 3 ? 'grid-cols-3' : 'grid-cols-5'
          } items-center`}
        >
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = route.type === 'SECTION' && currentSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute({ type: 'SECTION', section: item.id })}
                className={`flex flex-col items-center justify-center h-full gap-0.5 ${
                  active ? 'text-blue-700 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px]">{item.mobileLabel}</span>
              </button>
            );
          })}
        </nav>
      )}

      {showReception && !isTechnician && (
        <QuickReceptionModal
          profile={profile}
          offlineMode={offlineMode}
          existingOrders={orders}
          onClose={() => setShowReception(false)}
          onCreateOrder={handleCreateOrder}
        />
      )}

      {showOnboarding && isOwner && (
        <OnboardingModal
          currentProfile={profile}
          fiscalSettings={fiscalSettings}
          onClose={() => setShowOnboarding(false)}
          onApplyProfile={handleApplyOrganizationProfile}
        />
      )}

      {isOwner && (
        <TeamRolesModal
          isOpen={showTeamModal}
          currentUserId={sessionUser.id}
          workshopName={displayTradeName}
          onClose={() => setShowTeamModal(false)}
        />
      )}
    </div>
  );
}