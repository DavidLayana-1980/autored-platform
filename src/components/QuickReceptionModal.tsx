'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, History, Loader2, Mic, MicOff, Plus, Wrench, X } from 'lucide-react';
import {
  AssetType,
  CommercialLineItem,
  CompressedPhoto,
  InspectionItem,
  TrafficLight,
  UsageUnit,
  WorkOrder,
  WorkshopProfile,
} from '@/types/autored';
import { compressWorkshopImage } from '@/utils/imageCompression';
import { formatPlateDisplay, formatUsd, normalizePlate } from '@/utils/whatsapp';

interface QuickReceptionModalProps {
  profile: WorkshopProfile;
  offlineMode: boolean;
  existingOrders: WorkOrder[];
  onClose: () => void;
  onCreateOrder: (order: WorkOrder) => void;
}

interface PlateLookupResponse {
  found: boolean;
  hasWorkshopHistory?: boolean;
  visitCount?: number;
  lastVisitAt?: string | null;
  lastUsageReading?: number | null;
  lastUsageUnit?: UsageUnit | null;
  asset?: {
    id: string;
    assetType: AssetType;
    plateNormalized: string | null;
    plateDisplay: string | null;
    vin: string | null;
    brand: string;
    model: string;
    year: number | null;
    passportToken: string;
  };
  customer?: {
    id: string;
    fullName: string;
    whatsappPhone: string;
  } | null;
}

interface PlateSuggestion {
  assetId: string;
  assetType: AssetType;
  brand: string;
  model: string;
  year?: number;
  vin?: string;
  passportToken: string;
  customer?: {
    fullName: string;
    whatsappPhone: string;
  };
  visitCount: number;
  lastUsageReading?: number;
  lastUsageUnit?: UsageUnit;
  hasWorkshopHistory: boolean;
}

const COMPONENT_CATEGORIES = [
  'Inyectores Diésel',
  'Culata / Cabezote',
  'Módulo ECU / Tablero',
  'Turboalimentador',
  'Caja Automática',
  'Alternador / Arranque',
];

const TRAFFIC_OPTIONS: Array<{ value: TrafficLight; label: string; activeClass: string }> = [
  { value: 'GREEN', label: 'Bien', activeClass: 'bg-emerald-600 text-white border-emerald-600' },
  { value: 'YELLOW', label: 'Pronto', activeClass: 'bg-amber-500 text-white border-amber-500' },
  { value: 'RED', label: 'Urgente', activeClass: 'bg-red-600 text-white border-red-600' },
];

function resolvePlateSuggestion(
  activeRemote: PlateLookupResponse | null,
  localMatchingOrders: WorkOrder[]
): PlateSuggestion | null {
  if (activeRemote?.asset) {
    return {
      assetId: activeRemote.asset.id,
      assetType: activeRemote.asset.assetType,
      brand: activeRemote.asset.brand,
      model: activeRemote.asset.model,
      year: activeRemote.asset.year ?? undefined,
      vin: activeRemote.asset.vin ?? undefined,
      passportToken: activeRemote.asset.passportToken,
      customer: activeRemote.customer
        ? {
            fullName: activeRemote.customer.fullName,
            whatsappPhone: activeRemote.customer.whatsappPhone,
          }
        : undefined,
      visitCount: activeRemote.visitCount ?? 0,
      lastUsageReading: activeRemote.lastUsageReading ?? undefined,
      lastUsageUnit: activeRemote.lastUsageUnit ?? undefined,
      hasWorkshopHistory: Boolean(activeRemote.hasWorkshopHistory),
    };
  }

  const matchedLocal = localMatchingOrders[0];
  if (matchedLocal) {
    return {
      assetId: matchedLocal.asset.id,
      assetType: matchedLocal.asset.assetType,
      brand: matchedLocal.asset.brand,
      model: matchedLocal.asset.model,
      year: matchedLocal.asset.year,
      vin: matchedLocal.asset.vin,
      passportToken: matchedLocal.asset.passportToken,
      customer: {
        fullName: matchedLocal.customer.fullName,
        whatsappPhone: matchedLocal.customer.whatsappPhone,
      },
      visitCount: localMatchingOrders.length,
      lastUsageReading: matchedLocal.usageReading,
      lastUsageUnit: matchedLocal.usageUnit,
      hasWorkshopHistory: true,
    };
  }

  return null;
}

interface BuildOrderParams {
  profile: WorkshopProfile;
  offlineMode: boolean;
  existingOrderCount: number;
  assetType: AssetType;
  plate: string;
  normalizedPlate: string;
  vin: string;
  brand: string;
  model: string;
  year: string;
  componentCategory: string;
  componentSerial: string;
  usageReading: string;
  customerName: string;
  customerPhone: string;
  complaint: string;
  selectedCatalogCodes: string[];
  checklist: InspectionItem[];
  photos: CompressedPhoto[];
  plateSuggestion: PlateSuggestion | null;
}

function buildQuickWorkOrder(params: BuildOrderParams): WorkOrder {
  const {
    profile,
    offlineMode,
    existingOrderCount,
    assetType,
    plate,
    normalizedPlate,
    vin,
    brand,
    model,
    year,
    componentCategory,
    componentSerial,
    usageReading,
    customerName,
    customerPhone,
    complaint,
    selectedCatalogCodes,
    checklist,
    photos,
    plateSuggestion,
  } = params;

  const ts = Date.now();
  const now = new Date(ts).toISOString();
  const orderNumPrefix =
    profile.workflowMode === 'BENCH_COMPONENT'
      ? 'MS'
      : profile.workflowMode === 'STAGE_PIPELINE'
        ? 'LP'
        : 'OT';
  const orderSeq = 1046 + existingOrderCount;

  const commercialLines: CommercialLineItem[] = selectedCatalogCodes
    .map((code) => profile.quickCatalog.find((c) => c.code === code))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .map((item, idx) => ({
      id: `cl-new-${ts}-${idx}`,
      catalogCode: item.code,
      lineType: item.lineType,
      description: item.label,
      partOrigin:
        item.lineType === 'PART' ? item.defaultPartOrigin ?? 'WORKSHOP_STOCK' : undefined,
      warrantyMonths: item.defaultWarrantyMonths,
      quantity: 1,
      unitPrice: item.defaultPrice,
      approvalState: profile.workflowMode === 'EXPRESS' ? 'APPROVED' : 'PENDING',
      approvedAt: profile.workflowMode === 'EXPRESS' ? now : undefined,
    }));

  const partsActualCost = selectedCatalogCodes
    .map((code) => profile.quickCatalog.find((c) => c.code === code))
    .reduce((sum, item) => sum + (item?.defaultCost ?? 0), 0);

  return {
    id: `wo-${ts}`,
    orderNumber: `${orderNumPrefix}-2026-${orderSeq}`,
    organizationId: profile.id,
    workflowMode: profile.workflowMode,
    status: profile.workflowMode === 'EXPRESS' ? 'IN_PROGRESS' : 'RECEIVED',
    stageName: profile.pipelineStages?.[0],
    asset:
      assetType === 'STANDALONE_PART'
        ? {
            id: `asset-part-${ts}`,
            assetType: 'STANDALONE_PART',
            brand: brand.trim() || 'Componente',
            model: model.trim() || componentCategory,
            componentCategory,
            componentSerial: componentSerial.trim() || undefined,
            passportToken: `pass-${ts}`,
          }
        : {
            id: plateSuggestion?.assetId ?? `asset-${normalizedPlate || ts}`,
            assetType,
            plateNormalized: normalizedPlate || undefined,
            plateDisplay: formatPlateDisplay(plate) || 'SIN-PLACA',
            vin: vin.trim().toUpperCase() || undefined,
            brand: brand.trim() || 'Chevrolet',
            model: model.trim() || 'Modelo por confirmar',
            year: year ? Number(year) : undefined,
            passportToken: plateSuggestion?.passportToken ?? `pass-${normalizedPlate || ts}`,
          },
    customer: {
      id: `cust-${ts}`,
      fullName: customerName.trim() || 'Cliente de mostrador',
      whatsappPhone: customerPhone.replace(/[^0-9]/g, '') || '593990000000',
    },
    usageReading: usageReading ? Number(usageReading) : undefined,
    usageUnit: assetType === 'STANDALONE_PART' ? 'NONE' : profile.usageUnit,
    assignedTechnician: 'Por asignar',
    clientShareToken: `cli-${ts}`,
    billingDocType: profile.workflowMode === 'EXPRESS' ? 'INTERNAL_RECEIPT' : 'PROFORMA',
    synced: !offlineMode,
    createdAt: now,
    updatedAt: now,
    technical: {
      customerComplaint: complaint.trim() || 'Ingreso para revisión general.',
      technicalDiagnosis: '',
      dtcCodes: [],
      photos,
      inspectionItems: checklist,
      shareInPassport: true,
    },
    commercialLines,
    payments: [],
    subOrders: [],
    internalLedger: {
      partsActualCost,
      privateNotes: '',
      supplierNotes: '',
    },
  };
}

export const QuickReceptionModal: React.FC<QuickReceptionModalProps> = ({
  profile,
  offlineMode,
  existingOrders,
  onClose,
  onCreateOrder,
}) => {
  const isBenchDefault = profile.workflowMode === 'BENCH_COMPONENT';
  const [assetType, setAssetType] = useState<AssetType>(
    isBenchDefault ? 'STANDALONE_PART' : profile.defaultAssetType
  );
  const [plate, setPlate] = useState('');
  const [vin, setVin] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('2020');
  const [componentCategory, setComponentCategory] = useState(COMPONENT_CATEGORIES[0]);
  const [componentSerial, setComponentSerial] = useState('');
  const [usageReading, setUsageReading] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [complaint, setComplaint] = useState('');
  const [selectedCatalogCodes, setSelectedCatalogCodes] = useState<string[]>(
    profile.workflowMode === 'EXPRESS' ? [profile.quickCatalog[0]?.code ?? ''] : []
  );
  const [checklist, setChecklist] = useState<InspectionItem[]>(() =>
    profile.checklistTemplate.map((item, idx) => ({
      id: `new-chk-${idx}`,
      code: item.code,
      label: item.label,
      systemGroup: item.systemGroup,
      condition: 'GREEN',
    }))
  );
  const [photos, setPhotos] = useState<CompressedPhoto[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);
  const [remoteLookup, setRemoteLookup] = useState<{
    plate: string;
    data: PlateLookupResponse;
  } | null>(null);
  const [searchingPlate, setSearchingPlate] = useState<string | null>(null);
  const [autoFilledPlate, setAutoFilledPlate] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const normalizedPlate = normalizePlate(plate);

  useEffect(() => {
    if (offlineMode || assetType === 'STANDALONE_PART' || normalizedPlate.length < 6) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchingPlate(normalizedPlate);
      try {
        const res = await fetch(
          `/api/assets/lookup?plate=${encodeURIComponent(normalizedPlate)}`,
          {
            cache: 'no-store',
            signal: controller.signal,
          }
        );
        if (!res.ok) return;
        const data = (await res.json()) as PlateLookupResponse;
        if (!controller.signal.aborted) {
          setRemoteLookup({ plate: normalizedPlate, data });
        }
      } catch {
        // Ignora abortos o desconexiones temporales
      } finally {
        if (!controller.signal.aborted) {
          setSearchingPlate((prev) => (prev === normalizedPlate ? null : prev));
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [assetType, normalizedPlate, offlineMode]);

  const localMatchingOrders =
    assetType !== 'STANDALONE_PART' && normalizedPlate.length >= 6
      ? existingOrders.filter((o) => o.asset.plateNormalized === normalizedPlate)
      : [];

  const activeRemote =
    remoteLookup && remoteLookup.plate === normalizedPlate && remoteLookup.data.found
      ? remoteLookup.data
      : null;

  const isSearchingCurrentPlate =
    !offlineMode &&
    assetType !== 'STANDALONE_PART' &&
    normalizedPlate.length >= 6 &&
    searchingPlate === normalizedPlate;

  const plateSuggestion = resolvePlateSuggestion(activeRemote, localMatchingOrders);

  const parsedUsage = usageReading.trim() ? Number(usageReading) : NaN;
  const isLowerThanPreviousUsage =
    Boolean(plateSuggestion?.hasWorkshopHistory) &&
    typeof plateSuggestion?.lastUsageReading === 'number' &&
    Number.isFinite(parsedUsage) &&
    parsedUsage > 0 &&
    parsedUsage < plateSuggestion.lastUsageReading;

  const handleAutoFillFromPlate = () => {
    if (!plateSuggestion) return;
    if (plateSuggestion.assetType !== 'STANDALONE_PART') {
      setAssetType(plateSuggestion.assetType);
    }
    setBrand(plateSuggestion.brand);
    setModel(plateSuggestion.model);
    if (plateSuggestion.year) setYear(String(plateSuggestion.year));
    if (plateSuggestion.vin) setVin(plateSuggestion.vin);
    if (plateSuggestion.customer) {
      setCustomerName(plateSuggestion.customer.fullName);
      setCustomerPhone(plateSuggestion.customer.whatsappPhone);
    }
    setAutoFilledPlate(normalizedPlate);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressWorkshopImage(
        file,
        assetType === 'STANDALONE_PART' ? 'Ingreso pieza en mesón' : 'Evidencia de recepción'
      );
      setPhotos((prev) => [...prev, compressed]);
    } finally {
      setCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleVoiceDictation = () => {
    const SpeechRecognitionCtor =
      (window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      }).SpeechRecognition ||
      (window as unknown as {
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      }).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setVoiceMessage('Dictado no disponible en este navegador. Puedes escribir una nota corta.');
      return;
    }

    if (listening) {
      setListening(false);
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'es-EC';
    recognition.interimResults = false;
    recognition.onstart = () => {
      setListening(true);
      setVoiceMessage('Escuchando nota de voz...');
    };
    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setComplaint((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
      setVoiceMessage(null);
    };
    recognition.onerror = () => {
      setVoiceMessage('No se pudo capturar audio. Verifica permisos de micrófono.');
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  };

  const toggleCatalogItem = (code: string) => {
    setSelectedCatalogCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const setCheckCondition = (id: string, condition: TrafficLight) => {
    setChecklist((prev) => prev.map((item) => (item.id === id ? { ...item, condition } : item)));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const newOrder = buildQuickWorkOrder({
      profile,
      offlineMode,
      existingOrderCount: existingOrders.length,
      assetType,
      plate,
      normalizedPlate,
      vin,
      brand,
      model,
      year,
      componentCategory,
      componentSerial,
      usageReading,
      customerName,
      customerPhone,
      complaint,
      selectedCatalogCodes,
      checklist,
      photos,
      plateSuggestion,
    });
    onCreateOrder(newOrder);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-3xl max-h-[92vh] rounded-t-2xl sm:rounded-2xl border border-slate-200 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {profile.workflowMode === 'EXPRESS'
                ? 'Ingreso Express'
                : profile.workflowMode === 'BENCH_COMPONENT'
                  ? 'Ingreso de Pieza en Mesón'
                  : 'Recepción Rápida'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {profile.tradeName} · {profile.profileLabel}
              {offlineMode ? ' · Guardado local sin señal' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar recepción"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-5 space-y-6">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Tipo de ingreso
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'VEHICLE_LIGHT', label: 'Vehículo liviano' },
                  { id: 'VEHICLE_HEAVY', label: 'Diésel / Pesado' },
                  { id: 'MOTORCYCLE', label: 'Motocicleta' },
                  { id: 'STANDALONE_PART', label: 'Pieza en mesón' },
                ] as Array<{ id: AssetType; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAssetType(opt.id)}
                  className={`min-h-[44px] px-3 py-2 rounded-lg border text-sm font-medium transition-colors whitespace-nowrap ${
                    assetType === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {assetType === 'STANDALONE_PART' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tipo de componente (sin placa obligatoria)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {COMPONENT_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setComponentCategory(cat)}
                      className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        componentCategory === cat
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Marca / Referencia de vehículo origen
                  </label>
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="Ej. 4 Inyectores Denso — D-Max 2.5"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Serial / Marca de pieza (opcional)
                  </label>
                  <input
                    type="text"
                    value={componentSerial}
                    onChange={(e) => setComponentSerial(e.target.value)}
                    placeholder="Ej. BOSCH-0445120"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Placa (búsqueda principal)
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={plate}
                      onChange={(e) => {
                        setPlate(e.target.value.toUpperCase());
                        setAutoFilledPlate(null);
                      }}
                      placeholder="PBA-4821"
                      className="w-full min-h-[48px] px-3 pr-9 rounded-lg border-2 border-slate-300 text-base font-mono font-semibold uppercase tracking-wider focus:outline-none focus:border-blue-600"
                      required
                    />
                    {isSearchingCurrentPlate && (
                      <Loader2 className="w-4 h-4 text-blue-600 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {profile.usageUnit === 'ENGINE_HOURS' ? 'Horómetro (hrs)' : 'Kilometraje actual'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={usageReading}
                    onChange={(e) => setUsageReading(e.target.value)}
                    placeholder={
                      plateSuggestion?.lastUsageReading
                        ? `Último: ${plateSuggestion.lastUsageReading.toLocaleString('es-EC')}`
                        : '118450'
                    }
                    className="w-full min-h-[48px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600"
                  />
                  {isLowerThanPreviousUsage && plateSuggestion?.lastUsageReading && (
                    <p className="text-[11px] font-medium text-amber-700 mt-1">
                      Menor al último registro en tu taller (
                      {plateSuggestion.lastUsageReading.toLocaleString('es-EC')}{' '}
                      {plateSuggestion.lastUsageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}).
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    VIN / Chasis (enriquecimiento opcional)
                  </label>
                  <input
                    type="text"
                    value={vin}
                    onChange={(e) => setVin(e.target.value.toUpperCase())}
                    placeholder="Opcional al recibir"
                    className="w-full min-h-[48px] px-3 rounded-lg border border-slate-300 text-sm font-mono uppercase focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {plateSuggestion && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
                  <div className="flex items-start gap-2">
                    <History className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <div>
                      <p>
                        {plateSuggestion.hasWorkshopHistory
                          ? 'Placa reconocida en tu taller: '
                          : 'Vehículo registrado en AutoRed: '}
                        <strong>
                          {plateSuggestion.brand} {plateSuggestion.model}
                          {plateSuggestion.year ? ` (${plateSuggestion.year})` : ''}
                        </strong>
                        {plateSuggestion.customer ? ` · ${plateSuggestion.customer.fullName}` : ''}
                      </p>
                      <p className="text-[11px] text-blue-800/80 mt-0.5">
                        {plateSuggestion.hasWorkshopHistory
                          ? `${plateSuggestion.visitCount} ${plateSuggestion.visitCount === 1 ? 'visita previa' : 'visitas previas'}${
                              plateSuggestion.lastUsageReading
                                ? ` · Último registro: ${plateSuggestion.lastUsageReading.toLocaleString('es-EC')} ${plateSuggestion.lastUsageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}`
                                : ''
                            }`
                          : 'Sin visitas previas en tu taller. Se precarga solo la ficha técnica del vehículo.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoFillFromPlate}
                    className="min-h-[36px] px-3 py-1.5 rounded-md bg-blue-700 text-white font-semibold hover:bg-blue-800 whitespace-nowrap flex items-center gap-1.5"
                  >
                    {autoFilledPlate === normalizedPlate ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Datos cargados
                      </>
                    ) : (
                      'Autocompletar datos'
                    )}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Marca</label>
                  <input
                    type="text"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Chevrolet, Chery, Kia, Toyota..."
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Modelo</label>
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="D-Max 2.5, Aveo, Tiggo 4..."
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Año</label>
                  <input
                    type="number"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    placeholder="2021"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {assetType === 'STANDALONE_PART'
                  ? 'Taller o cliente que entrega la pieza'
                  : 'Nombre del cliente'}
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Ej. Nombre del cliente"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                WhatsApp (para aprobación y pasaporte)
              </label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="099 123 4567"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:border-blue-600"
                required
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Motivo de ingreso / nota rápida (teclado mínimo o voz)
              </label>
              <button
                type="button"
                onClick={handleVoiceDictation}
                className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  listening
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {listening ? 'Detener voz' : 'Dictar por voz'}
              </button>
            </div>
            <textarea
              rows={2}
              value={complaint}
              onChange={(e) => setComplaint(e.target.value)}
              placeholder="Ej. Ruido metálico en rueda derecha al frenar y testigo check engine encendido..."
              className="w-full p-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
            />
            {voiceMessage && <p className="text-xs text-slate-500 mt-1">{voiceMessage}</p>}
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-700">
                Servicios rápidos ({profile.profileLabel})
              </label>
              <span className="text-xs text-slate-500">1 toque para precargar</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {profile.quickCatalog.map((item) => {
                const selected = selectedCatalogCodes.includes(item.code);
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => toggleCatalogItem(item.code)}
                    className={`min-h-[48px] px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors ${
                      selected
                        ? 'bg-blue-50 border-blue-600 text-blue-950'
                        : 'bg-white border-slate-200 text-slate-800 hover:border-slate-400'
                    }`}
                  >
                    <span className="text-xs font-medium leading-snug">{item.label}</span>
                    <span className="text-xs font-mono font-semibold tabular-nums shrink-0 flex items-center gap-1">
                      {formatUsd(item.defaultPrice)}
                      {selected ? (
                        <Check className="w-4 h-4 text-blue-700" />
                      ) : (
                        <Plus className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div>
                <p className="text-xs font-semibold text-slate-700">
                  Evidencia fotográfica (compresión automática en navegador)
                </p>
                <p className="text-xs text-slate-500">
                  Reduce fotos de 4–8 MB a ~180 KB antes de guardar o sincronizar.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={compressing}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                {compressing ? 'Comprimiendo...' : 'Tomar / subir foto'}
              </button>
            </div>
            {photos.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50"
                  >
                    <img
                      src={photo.url}
                      alt={photo.caption}
                      referrerPolicy="no-referrer"
                      className="w-full h-24 object-cover"
                    />
                    <div className="px-2.5 py-1.5 text-[11px] text-slate-600 font-mono tabular-nums">
                      {photo.originalKb ? `${photo.originalKb} KB → ` : ''}
                      <strong className="text-emerald-700">{photo.compressedKb} KB</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {profile.workflowMode !== 'EXPRESS' && (
            <div className="pt-2 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-700 mb-2">
                Inspección rápida de recepción (semáforo)
              </p>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {checklist.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 bg-white"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">{item.label}</p>
                      <p className="text-xs text-slate-500">{item.systemGroup}</p>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 shrink-0">
                      {TRAFFIC_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setCheckCondition(item.id, opt.value)}
                          className={`min-h-[40px] px-3 py-1 rounded-md border text-xs font-semibold transition-colors whitespace-nowrap ${
                            item.condition === opt.value
                              ? opt.activeClass
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[48px] px-6 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 flex items-center justify-center gap-2"
            >
              <Wrench className="w-4 h-4" />
              {offlineMode ? 'Guardar en cola offline' : 'Crear orden de trabajo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface SpeechRecognitionEventLike {
  results?: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
}