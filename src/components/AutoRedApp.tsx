'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Building2,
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
import {
  INITIAL_BILLING_DOCS,
  INITIAL_FLEETS,
  INITIAL_INSURANCE_CLAIMS,
  INITIAL_INVENTORY,
  INITIAL_MOVEMENTS,
  INITIAL_PARTS_RFQS,
  InventoryItemWithWarehouse,
  VERIFIED_DIRECTORY_WORKSHOPS,
} from '@/data/seedExtended';
import {
  HISTORICAL_PASSPORT_ENTRIES,
  INITIAL_ORDERS,
  INITIAL_PRIVATE_LIBRARY,
} from '@/data/seedOrders';
import {
  awardRfqOfferInDb,
  createBillingDocInDb,
  createInventoryItemInDb,
  createOrderInDb,
  createRfqInDb,
  decideClientLineInDb,
  fetchBillingDocsFromDb,
  fetchInventoryFromDb,
  fetchOrdersFromDb,
  fetchRfqsFromDb,
  isValidUuid,
  registerInventoryPurchaseInDb,
  submitPartnerSubOrderInDb,
  submitRfqOfferInDb,
  syncOrderDiffToDb,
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

const ROLE_LABELS: Record<WorkshopRole, string> = {
  WORKSHOP_OWNER: 'Dueño',
  WORKSHOP_ADVISOR: 'Asesor',
  WORKSHOP_TECHNICIAN: 'Técnico',
};

export function AutoRedApp() {
  const router = useRouter();
  const [sessionUser, setSessionUser] = useState<WorkshopSessionUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [showTeamModal, setShowTeamModal] = useState(false);

  const [dbOrgId, setDbOrgId] = useState<string | null>(null);
  const [profile, setProfile] = useState<WorkshopProfile>(WORKSHOP_PRESETS.DIAGNOSTIC);
  const [fiscalSettings, setFiscalSettings] = useState<FiscalProfileSettings>({
    legalName: 'TecniAuto Pichincha S.A.S.',
    taxRegime: 'RIMPE_EMPRENDEDOR',
    sriEnabled: true,
    isPublicListed: true,
  });

  const [orders, setOrders] = useState<WorkOrder[]>(INITIAL_ORDERS);
  const [inventoryItems, setInventoryItems] =
    useState<InventoryItemWithWarehouse[]>(INITIAL_INVENTORY);
  const [movements, setMovements] = useState<InventoryMovement[]>(INITIAL_MOVEMENTS);
  const [billingDocs, setBillingDocs] = useState<BillingDocumentRecord[]>(INITIAL_BILLING_DOCS);
  const [fleets, setFleets] = useState<FleetAccount[]>(INITIAL_FLEETS);
  const [partsRfqs, setPartsRfqs] = useState<PartsQuoteRequest[]>(INITIAL_PARTS_RFQS);
  const [insuranceClaims, setInsuranceClaims] =
    useState<InsuranceClaim[]>(INITIAL_INSURANCE_CLAIMS);
  const [libraryDocs, setLibraryDocs] = useState<PrivateLibraryDoc[]>(INITIAL_PRIVATE_LIBRARY);
  const hydratedRef = useRef(false);

  const [route, setRoute] = useState<ActiveRoute>({ type: 'SECTION', section: 'ORDERS' });
  const [networkTab, setNetworkTab] = useState<NetworkTab>('SUBORDERS');
  const [searchQuery, setSearchQuery] = useState('');
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('ALL');
  const [selectedStage, setSelectedStage] = useState<string>('ALL');
  const [showReception, setShowReception] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);

  // Verificación de sesión + carga inicial desde PostgreSQL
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
          const raw = localStorage.getItem(storageKey);
          if (raw && !cancelled) {
            const parsed = JSON.parse(raw);
            if (parsed.profile) setProfile(parsed.profile);
            if (parsed.fiscalSettings) setFiscalSettings(parsed.fiscalSettings);
            if (Array.isArray(parsed.billingDocs)) setBillingDocs(parsed.billingDocs);
            if (parsed.fleets) setFleets(parsed.fleets);
            if (parsed.insuranceClaims) setInsuranceClaims(parsed.insuranceClaims);
            if (parsed.libraryDocs) setLibraryDocs(parsed.libraryDocs);
          }
        } catch {
          // Ignorar si no existe caché local válida
        }

        setAuthChecking(false);

        try {
          const isTech = confirmedUser.role === 'WORKSHOP_TECHNICIAN';
          const [ordersRes, inventoryRes, rfqRes, billingRes] = await Promise.all([
            fetchOrdersFromDb(),
            fetchInventoryFromDb(),
            isTech ? Promise.resolve(null) : fetchRfqsFromDb(),
            isTech ? Promise.resolve(null) : fetchBillingDocsFromDb(),
          ]);

          if (cancelled) return;

          const resolvedOrgId =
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
        } catch {
          try {
            const raw = localStorage.getItem(storageKey);
            if (raw && !cancelled) {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed.orders)) setOrders(parsed.orders);
              if (Array.isArray(parsed.inventoryItems)) setInventoryItems(parsed.inventoryItems);
              if (Array.isArray(parsed.movements)) setMovements(parsed.movements);
              if (Array.isArray(parsed.partsRfqs)) setPartsRfqs(parsed.partsRfqs);
              if (Array.isArray(parsed.billingDocs)) setBillingDocs(parsed.billingDocs);
            }
          } catch {
            // Mantener semillas iniciales
          }
        } finally {
          if (!cancelled) {
            hydratedRef.current = true;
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
  }, [router]);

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

  const pendingSyncCount = useMemo(() => orders.filter((o) => !o.synced).length, [orders]);

  const handleSyncOfflineQueue = async () => {
    setOfflineMode(false);
    const unsynced = orders.filter((o) => !o.synced);

    for (const pendingOrder of unsynced) {
      try {
        if (!isValidUuid(pendingOrder.id)) {
          if (!isTechnician) {
            await createOrderInDb(pendingOrder, dbOrgId ?? undefined);
          }
        } else {
          await syncOrderDiffToDb(pendingOrder, pendingOrder);
        }
      } catch {
        // Mantener pendiente si falla alguna orden puntual
      }
    }

    try {
      const [ordersRes, inventoryRes, rfqRes, billingRes] = await Promise.all([
        fetchOrdersFromDb(dbOrgId ?? undefined),
        fetchInventoryFromDb(dbOrgId ?? undefined),
        isTechnician ? Promise.resolve(null) : fetchRfqsFromDb(dbOrgId ?? undefined),
        isTechnician ? Promise.resolve(null) : fetchBillingDocsFromDb(),
      ]);
      setOrders(ordersRes.orders);
      setInventoryItems(inventoryRes.items);
      setMovements(inventoryRes.movements);
      if (rfqRes) {
        setPartsRfqs(rfqRes.requests);
      }
      if (billingRes) {
        setBillingDocs(billingRes.documents);
      }
    } catch {
      setOrders((prev) => prev.map((o) => ({ ...o, synced: true })));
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

    if (offlineMode) return;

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
      })
      .catch(() => {
        setOrders((prev) =>
          prev.map((o) => (o.id === tempId ? { ...o, synced: false } : o))
        );
      });
  };

  const handleUpdateOrder = (updated: WorkOrder) => {
    const previousOrder = orders.find((o) => o.id === updated.id);
    const withSync: WorkOrder = offlineMode ? { ...updated, synced: false } : updated;

    setOrders((prev) => prev.map((o) => (o.id === updated.id ? withSync : o)));

    if (offlineMode || !previousOrder || !isValidUuid(updated.id)) return;

    void syncOrderDiffToDb(previousOrder, updated)
      .then((persisted) => {
        if (persisted) {
          setOrders((prev) =>
            prev.map((o) => (o.id === persisted.id ? { ...persisted, synced: true } : o))
          );
        }
      })
      .catch(() => {
        setOrders((prev) =>
          prev.map((o) => (o.id === updated.id ? { ...o, synced: false } : o))
        );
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
      .catch(() => {
        setOrders((prev) =>
          prev.map((o) => (o.id === targetOrder.id ? { ...o, synced: false } : o))
        );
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
      })
      .catch(() => {
        // Mantener registro local si falla la red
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
      })
      .catch(() => {
        // Mantener estado optimista si falla la red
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
      })
      .catch(() => {
        // Mantener estado local si falla la red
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
      .catch(() => {
        // Mantener oferta local si falla la red
      });
  };

  const handleRefreshRfqs = async () => {
    if (isTechnician) return;
    try {
      const rfqRes = await fetchRfqsFromDb(dbOrgId ?? undefined);
      setPartsRfqs(rfqRes.requests);
    } catch {
      // Mantener lista actual si no hay conexión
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
      })
      .catch(() => {
        // Mantener comprobante local si falla la red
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
      void awardRfqOfferInDb(requestId, offer.id, dbOrgId ?? undefined).catch(() => {
        // Mantener adjudicación local si falla la red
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

    void decideClientLineInDb(targetOrder.clientShareToken, lineId, state).catch(() => {
      // Mantener decisión local si no hay conexión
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

    void submitPartnerSubOrderInDb(updatedSub.guestToken, updatedSub).catch(() => {
      // Mantener actualización local si no hay conexión
    });
  };

  const handleSaveInsuranceClaim = (claim: InsuranceClaim) => {
    setInsuranceClaims((prev) => {
      const exists = prev.some((c) => c.workOrderId === claim.workOrderId);
      return exists
        ? prev.map((c) => (c.workOrderId === claim.workOrderId ? claim : c))
        : [claim, ...prev];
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
            Verificando sesión de AutoRed Talleres...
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
    { id: 'DIRECTORY', label: 'Directorio Verificado', visible: true },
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

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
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
            historyEntries={HISTORICAL_PASSPORT_ENTRIES}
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
                  {profile.tradeName} · {profile.city} · RUC {profile.ruc} ·{' '}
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
              {filteredOrders.map((order) => {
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
              })}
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
            workshopName={profile.tradeName}
            onAddFleet={(fleet) => setFleets((prev) => [fleet, ...prev])}
            onAddVehicleToFleet={(fleetId, vehicle) =>
              setFleets((prev) =>
                prev.map((f) =>
                  f.id === fleetId ? { ...f, vehicles: [...f.vehicles, vehicle] } : f
                )
              )
            }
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
                {allSubOrders.map(({ order, sub }) => (
                  <div
                    key={sub.id}
                    className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500">
                        <strong className="text-slate-900">{sub.partnerName}</strong> ·{' '}
                        <span className="font-mono">{order.orderNumber}</span> ·{' '}
                        {order.asset.plateDisplay ?? 'Pieza'} {order.asset.brand} {order.asset.model}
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
                ))}
              </div>
            )}

            {effectiveNetworkTab === 'RFQ' && !isTechnician && (
              <PartsRfqView
                orders={orders}
                requests={partsRfqs}
                workshopName={profile.tradeName}
                onCreateRequest={handleCreateRfqRequest}
                onAddOffer={handleAddRfqOffer}
                onAwardOffer={handleAwardPartsOffer}
                onRefreshRequests={handleRefreshRfqs}
              />
            )}

            {effectiveNetworkTab === 'DIRECTORY' && (
              <VerifiedDirectoryView
                workshops={VERIFIED_DIRECTORY_WORKSHOPS}
                orders={orders}
                onDeriveFromDirectory={handleDeriveFromDirectory}
              />
            )}

            {effectiveNetworkTab === 'LIBRARY' && (
              <PrivateLibraryView
                workshopName={profile.tradeName}
                docs={libraryDocs}
                onAddDoc={(doc) => setLibraryDocs((prev) => [doc, ...prev])}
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
          onApplyProfile={(nextProfile, nextFiscal) => {
            setProfile(nextProfile);
            setFiscalSettings(nextFiscal);
            setSelectedStage('ALL');
          }}
        />
      )}

      {isOwner && (
        <TeamRolesModal
          isOpen={showTeamModal}
          currentUserId={sessionUser.id}
          workshopName={profile.tradeName}
          onClose={() => setShowTeamModal(false)}
        />
      )}
    </div>
  );
}