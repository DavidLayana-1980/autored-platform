'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Maximize2,
  MessageSquare,
  Package,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type { WorkshopRole } from '@/components/auth/TeamRolesModal';
import { InsuranceClaimPanel } from '@/components/InsuranceClaimPanel';
import { VoiceDiagnosisPanel } from '@/components/VoiceDiagnosisPanel';
import {
  ORDER_STATUS_LABELS,
  PART_ORIGIN_META,
  PAYMENT_METHOD_LABELS,
} from '@/data/presets';
import { InventoryItemWithWarehouse } from '@/data/seedExtended';
import {
  ApprovalState,
  CommercialLineItem,
  CompressedPhoto,
  PartOrigin,
  PaymentMethod,
  SubWorkOrder,
  TrafficLight,
  WorkOrder,
  WorkOrderStatus,
  WorkshopProfile,
} from '@/types/autored';
import { InsuranceClaim } from '@/types/autored-extended';
import { compressWorkshopImage } from '@/utils/imageCompression';
import {
  buildClientApprovalMessage,
  buildPartnerGuestLinkMessage,
  buildWhatsAppUrl,
  formatNumberEc,
  formatUsd,
} from '@/utils/whatsapp';

function createTempId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function createGuestToken(): string {
  return `guest-${Math.random().toString(36).slice(2, 10)}`;
}

interface WorkOrderDetailProps {
  order: WorkOrder;
  profile: WorkshopProfile;
  inventoryItems: InventoryItemWithWarehouse[];
  insuranceClaim?: InsuranceClaim;
  userRole?: WorkshopRole;
  onBack: () => void;
  onUpdateOrder: (updated: WorkOrder) => void;
  onAddInventoryPartToOrder: (orderId: string, item: InventoryItemWithWarehouse) => void;
  onSaveInsuranceClaim: (claim: InsuranceClaim) => void;
  onOpenClientPreview: (orderId: string) => void;
  onOpenPassportPreview: (orderId: string) => void;
  onOpenPartnerGuestPreview: (orderId: string, subOrderId: string) => void;
}

type DetailTab = 'TECHNICAL' | 'COMMERCIAL' | 'SUBORDERS' | 'INSURANCE' | 'INTERNAL';

const STATUS_SEQUENCE: WorkOrderStatus[] = [
  'RECEIVED',
  'INSPECTING',
  'AWAITING_APPROVAL',
  'IN_PROGRESS',
  'READY_FOR_PICKUP',
  'DELIVERED',
];

const TRAFFIC_OPTIONS: Array<{ value: TrafficLight; label: string; activeClass: string }> = [
  { value: 'GREEN', label: 'Bien', activeClass: 'bg-emerald-600 text-white border-emerald-600' },
  { value: 'YELLOW', label: 'Pronto', activeClass: 'bg-amber-500 text-white border-amber-500' },
  { value: 'RED', label: 'Urgente', activeClass: 'bg-red-600 text-white border-red-600' },
];

export const WorkOrderDetail: React.FC<WorkOrderDetailProps> = ({
  order,
  profile,
  inventoryItems,
  insuranceClaim,
  userRole = 'WORKSHOP_OWNER',
  onBack,
  onUpdateOrder,
  onAddInventoryPartToOrder,
  onSaveInsuranceClaim,
  onOpenClientPreview,
  onOpenPassportPreview,
  onOpenPartnerGuestPreview,
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>('TECHNICAL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<CompressedPhoto | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [newLineDesc, setNewLineDesc] = useState('');
  const [newLineType, setNewLineType] = useState<'LABOR' | 'PART' | 'SUBCONTRACT_RESALE'>('PART');
  const [newPartOrigin, setNewPartOrigin] = useState<PartOrigin>('THIRD_PARTY_BOUGHT');
  const [newLinePrice, setNewLinePrice] = useState('');
  const [newLineWarranty, setNewLineWarranty] = useState('6');

  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('BANK_TRANSFER');
  const [payRef, setPayRef] = useState('');

  const [partnerName, setPartnerName] = useState('');
  const [partnerPhone, setPartnerPhone] = useState('');
  const [subComponent, setSubComponent] = useState('');
  const [subBrief, setSubBrief] = useState('');
  const [hideCustomer, setHideCustomer] = useState(true);

  const isOwner = userRole === 'WORKSHOP_OWNER';
  const isTechnician = userRole === 'WORKSHOP_TECHNICIAN';

  const approvedTotal = order.commercialLines
    .filter((l) => l.approvalState === 'APPROVED')
    .reduce((acc, l) => acc + l.quantity * l.unitPrice, 0);
  const quotedTotal = order.commercialLines
    .filter((l) => l.approvalState !== 'REJECTED')
    .reduce((acc, l) => acc + l.quantity * l.unitPrice, 0);
  const totalPaid = order.payments.reduce((acc, p) => acc + p.amount, 0);
  const balanceDue = Math.max(0, approvedTotal - totalPaid);
  const totalSubOrderCosts = order.subOrders.reduce((acc, s) => acc + (s.partnerCost ?? 0), 0);
  const estimatedMargin = approvedTotal - order.internalLedger.partsActualCost - totalSubOrderCosts;

  const clientApprovalMessage = buildClientApprovalMessage(order, profile.tradeName);
  const clientWhatsAppHref = buildWhatsAppUrl(order.customer.whatsappPhone, clientApprovalMessage);

  const copyText = (text: string, id: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const handleStatusChange = (status: WorkOrderStatus) => {
    onUpdateOrder({ ...order, status, updatedAt: new Date().toISOString() });
  };

  const handleStageChange = (stageName: string) => {
    onUpdateOrder({ ...order, stageName, updatedAt: new Date().toISOString() });
  };

  const handleChecklistToggle = (itemId: string, condition: TrafficLight) => {
    onUpdateOrder({
      ...order,
      updatedAt: new Date().toISOString(),
      technical: {
        ...order.technical,
        inspectionItems: order.technical.inspectionItems.map((it) =>
          it.id === itemId ? { ...it, condition } : it
        ),
      },
    });
  };

  const handleSaveInspectionNote = (itemId: string) => {
    onUpdateOrder({
      ...order,
      updatedAt: new Date().toISOString(),
      technical: {
        ...order.technical,
        inspectionItems: order.technical.inspectionItems.map((it) =>
          it.id === itemId ? { ...it, note: noteDraft.trim() || undefined } : it
        ),
      },
    });
    setEditingNoteId(null);
    setNoteDraft('');
  };

  const handleAddPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressWorkshopImage(file, 'Evidencia técnica en taller');
      onUpdateOrder({
        ...order,
        updatedAt: new Date().toISOString(),
        technical: {
          ...order.technical,
          photos: [...order.technical.photos, { ...compressed, shareInPassport: true }],
        },
      });
    } finally {
      setCompressing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleTogglePhotoPassport = (photoId: string) => {
    onUpdateOrder({
      ...order,
      updatedAt: new Date().toISOString(),
      technical: {
        ...order.technical,
        photos: order.technical.photos.map((photo) =>
          photo.id === photoId
            ? { ...photo, shareInPassport: photo.shareInPassport === false }
            : photo
        ),
      },
    });
  };

  const handleDeletePhoto = (photoId: string) => {
    onUpdateOrder({
      ...order,
      updatedAt: new Date().toISOString(),
      technical: {
        ...order.technical,
        photos: order.technical.photos.filter((photo) => photo.id !== photoId),
      },
    });
  };

  const handleAddQuickCatalog = (code: string) => {
    if (isTechnician) return;
    const found = profile.quickCatalog.find((c) => c.code === code);
    if (!found) return;
    const newItem: CommercialLineItem = {
      id: createTempId('cl'),
      catalogCode: found.code,
      lineType: found.lineType,
      description: found.label,
      partOrigin:
        found.lineType === 'PART' ? found.defaultPartOrigin ?? 'WORKSHOP_STOCK' : undefined,
      warrantyMonths: found.defaultWarrantyMonths,
      quantity: 1,
      unitPrice: found.defaultPrice,
      approvalState: 'PENDING',
    };
    onUpdateOrder({
      ...order,
      commercialLines: [...order.commercialLines, newItem],
      internalLedger: isOwner
        ? {
            ...order.internalLedger,
            partsActualCost: order.internalLedger.partsActualCost + found.defaultCost,
          }
        : order.internalLedger,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddCustomLine = (e: React.FormEvent) => {
    e.preventDefault();
    if (isTechnician || !newLineDesc.trim()) return;
    const isCustomerPart = newLineType === 'PART' && newPartOrigin === 'CUSTOMER_SUPPLIED';
    const item: CommercialLineItem = {
      id: createTempId('cl'),
      lineType: newLineType,
      description: newLineDesc.trim(),
      partOrigin: newLineType === 'PART' ? newPartOrigin : undefined,
      warrantyMonths: isCustomerPart ? 0 : Math.max(0, Number(newLineWarranty) || 0),
      quantity: 1,
      unitPrice: isCustomerPart ? 0 : Math.max(0, Number(newLinePrice) || 0),
      approvalState: 'PENDING',
    };
    onUpdateOrder({
      ...order,
      commercialLines: [...order.commercialLines, item],
      updatedAt: new Date().toISOString(),
    });
    setNewLineDesc('');
    setNewLinePrice('');
  };

  const handleToggleLineApproval = (line: CommercialLineItem) => {
    if (isTechnician) return;
    const nextState: ApprovalState =
      line.approvalState === 'APPROVED' ? 'PENDING' : 'APPROVED';
    onUpdateOrder({
      ...order,
      commercialLines: order.commercialLines.map((l) =>
        l.id === line.id
          ? {
              ...l,
              approvalState: nextState,
              approvedAt: nextState === 'APPROVED' ? new Date().toISOString() : undefined,
            }
          : l
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDeleteLine = (line: CommercialLineItem) => {
    if (isTechnician) return;
    if (line.approvalState === 'APPROVED' && !isOwner) return;
    onUpdateOrder({
      ...order,
      commercialLines: order.commercialLines.filter((l) => l.id !== line.id),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRegisterPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (isTechnician) return;
    const numeric = Number(payAmount);
    if (!numeric || numeric <= 0) return;
    onUpdateOrder({
      ...order,
      payments: [
        ...order.payments,
        {
          id: createTempId('pay'),
          method: payMethod,
          amount: numeric,
          referenceCode: payRef.trim() || undefined,
          paidAt: new Date().toISOString(),
        },
      ],
      updatedAt: new Date().toISOString(),
    });
    setPayAmount('');
    setPayRef('');
  };

  const handleCreateSubOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (isTechnician || !partnerName.trim() || !subComponent.trim()) return;
    const newSub: SubWorkOrder = {
      id: createTempId('sub'),
      guestToken: createGuestToken(),
      partnerName: partnerName.trim(),
      partnerWhatsapp: partnerPhone.replace(/[^0-9]/g, '') || '593990000000',
      hideCustomerIdentity: hideCustomer,
      componentDescription: subComponent.trim(),
      technicalBrief: subBrief.trim() || 'Revisar componente y confirmar costo inter-taller.',
      originPhotos: order.technical.photos.slice(0, 1),
      partnerPhotos: [],
      partnerCost: null,
      status: 'SENT',
      createdAt: new Date().toISOString(),
    };
    onUpdateOrder({
      ...order,
      subOrders: [...order.subOrders, newSub],
      updatedAt: new Date().toISOString(),
    });
    setPartnerName('');
    setPartnerPhone('');
    setSubComponent('');
    setSubBrief('');
  };

  const tabs: Array<{ id: DetailTab; label: string; visible: boolean }> = [
    { id: 'TECHNICAL', label: 'Capa Técnica', visible: true },
    { id: 'COMMERCIAL', label: 'Presupuesto y Caja', visible: !isTechnician },
    {
      id: 'SUBORDERS',
      label: `Subórdenes (${order.subOrders.length})`,
      visible: !isTechnician && (profile.capabilities.subOrders || order.subOrders.length > 0),
    },
    {
      id: 'INSURANCE',
      label: insuranceClaim ? 'Siniestro (Activo)' : 'Siniestro / Seguro',
      visible: !isTechnician,
    },
    { id: 'INTERNAL', label: 'Interno Taller', visible: isOwner },
  ];

  const visibleTabs = tabs.filter((t) => t.visible);
  const effectiveTab: DetailTab = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : 'TECHNICAL';

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-50 shrink-0"
            aria-label="Volver al listado"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-800">{order.orderNumber}</span>
              <span aria-hidden="true">·</span>
              <span>{ORDER_STATUS_LABELS[order.status]}</span>
              {!order.synced && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 font-semibold">Pendiente sincronización</span>
                </>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
              {order.asset.assetType === 'STANDALONE_PART'
                ? `${order.asset.componentCategory ?? 'Pieza'} — ${order.asset.model}`
                : `${order.asset.plateDisplay} · ${order.asset.brand} ${order.asset.model} ${order.asset.year ?? ''}`}
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              {order.customer.fullName}
              {order.asset.vin ? ` · VIN ${order.asset.vin}` : ' · VIN pendiente'}
              {order.usageReading
                ? ` · ${formatNumberEc(order.usageReading)} ${order.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isTechnician && (
            <button
              type="button"
              onClick={() => onOpenClientPreview(order.id)}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 flex items-center gap-2 whitespace-nowrap"
            >
              <MessageSquare className="w-4 h-4" />
              Enlace Cliente
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenPassportPreview(order.id)}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-2 whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            Pasaporte Vehicular
          </button>
        </div>
      </div>

      {/* Estado o Etapas */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-600">
            {order.workflowMode === 'STAGE_PIPELINE' && profile.pipelineStages
              ? 'Etapa actual de enderezada y pintura'
              : 'Avance de la orden'}
          </span>
          <span className="text-xs text-slate-500">
            Técnico: <strong className="text-slate-800">{order.assignedTechnician}</strong>
          </span>
        </div>

        {order.workflowMode === 'STAGE_PIPELINE' && profile.pipelineStages ? (
          <div className="flex flex-wrap gap-1.5">
            {profile.pipelineStages.map((stage) => (
              <button
                key={stage}
                type="button"
                onClick={() => handleStageChange(stage)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${
                  order.stageName === stage
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                {stage}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {STATUS_SEQUENCE.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => handleStatusChange(st)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${
                  order.status === st
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                {ORDER_STATUS_LABELS[st]}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Pestañas de Capas */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
        {visibleTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 flex-1 sm:flex-none ${
              effectiveTab === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: CAPA TÉCNICA + VOZ + INSPECCIÓN PERSISTENTE + FOTOS */}
      {effectiveTab === 'TECHNICAL' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Registro Técnico (Capa 1)</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Visible en el Pasaporte Vehicular · Cero precios ni costos internos.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Motivo reportado al ingreso
                </label>
                <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  {order.technical.customerComplaint}
                </p>
              </div>

              <VoiceDiagnosisPanel
                currentDiagnosis={order.technical.technicalDiagnosis}
                currentDtcCodes={order.technical.dtcCodes}
                onApplyDiagnosis={(diagnosisText, dtcCodes) =>
                  onUpdateOrder({
                    ...order,
                    updatedAt: new Date().toISOString(),
                    technical: {
                      ...order.technical,
                      technicalDiagnosis: diagnosisText,
                      dtcCodes,
                    },
                  })
                }
              />

              {order.technical.dtcCodes.length > 0 && (
                <p className="text-xs text-slate-600">
                  Códigos OBD2 registrados:{' '}
                  <strong className="font-mono text-red-700">
                    {order.technical.dtcCodes.join(' · ')}
                  </strong>
                </p>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Inspección Semáforo</h3>
                  <p className="text-xs text-slate-500">
                    Se guarda automáticamente y aparece en el Pasaporte Técnico
                  </p>
                </div>
                <span className="text-xs text-slate-600 font-medium shrink-0">
                  {order.technical.inspectionItems.filter((i) => i.condition === 'RED').length}{' '}
                  urgentes ·{' '}
                  {order.technical.inspectionItems.filter((i) => i.condition === 'YELLOW').length}{' '}
                  pronto
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {order.technical.inspectionItems.map((item) => {
                  const isEditingNote = editingNoteId === item.id;
                  return (
                    <div key={item.id} className="px-5 py-3.5 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                          <p className="text-xs text-slate-500">
                            {item.systemGroup}
                            {item.note ? ` · ${item.note}` : ''}
                          </p>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 shrink-0">
                          {TRAFFIC_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => handleChecklistToggle(item.id, opt.value)}
                              className={`min-h-[40px] px-3 py-1 rounded-md border text-xs font-semibold whitespace-nowrap ${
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

                      {isEditingNote ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Detalle técnico (ej. pastillas al 20%, fuga leve)..."
                            className="flex-1 min-h-[38px] px-3 rounded-lg border border-slate-300 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveInspectionNote(item.id)}
                            className="min-h-[38px] px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                          >
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(null);
                              setNoteDraft('');
                            }}
                            className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs text-slate-600"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        (item.condition !== 'GREEN' || item.note) && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(item.id);
                              setNoteDraft(item.note ?? '');
                            }}
                            className="text-[11px] font-semibold text-blue-700 hover:underline"
                          >
                            {item.note ? 'Editar observación' : '+ Agregar observación técnica'}
                          </button>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Fotos de Evidencia</h3>
                  <p className="text-xs text-slate-500">
                    Toca una foto para ampliar o elegir si va al Pasaporte
                  </p>
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleAddPhoto}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={compressing}
                  className="min-h-[42px] px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                >
                  <Camera className="w-4 h-4" />
                  {compressing ? 'Comprimiendo...' : 'Agregar foto'}
                </button>
              </div>

              {order.technical.photos.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center text-sm text-slate-500">
                  Sin fotos todavía. Sube una imagen desde cámara o galería.
                </div>
              ) : (
                <div className="space-y-3">
                  {order.technical.photos.map((photo) => {
                    const visibleInPassport = photo.shareInPassport !== false;
                    return (
                      <div
                        key={photo.id}
                        className="border border-slate-200 rounded-lg overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setLightboxPhoto(photo)}
                          className="relative block w-full group text-left"
                          aria-label={`Ampliar ${photo.caption}`}
                        >
                          <img
                            src={photo.url}
                            alt={photo.caption}
                            referrerPolicy="no-referrer"
                            className="w-full h-44 object-cover bg-slate-100"
                          />
                          <span className="absolute top-2 right-2 px-2 py-1 rounded-md bg-slate-900/75 text-white text-[11px] font-medium flex items-center gap-1">
                            <Maximize2 className="w-3 h-3" />
                            Ampliar
                          </span>
                        </button>

                        <div className="px-3 py-2 bg-slate-50 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-800 font-medium truncate">
                              {photo.caption}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums shrink-0">
                              {photo.originalKb ? `${photo.originalKb}KB → ` : ''}
                              {photo.compressedKb}KB
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
                            <button
                              type="button"
                              onClick={() => handleTogglePhotoPassport(photo.id)}
                              className={`min-h-[34px] px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1.5 border ${
                                visibleInPassport
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : 'bg-slate-100 border-slate-300 text-slate-700'
                              }`}
                            >
                              {visibleInPassport ? (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  En Pasaporte
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  Solo taller
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePhoto(photo.id)}
                              aria-label="Eliminar foto"
                              className="min-h-[34px] px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-500 hover:text-red-700 hover:bg-red-50 flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Quitar
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PRESUPUESTO, STOCK KARDEX Y CAJA (OCULTO PARA TÉCNICO) */}
      {effectiveTab === 'COMMERCIAL' && !isTechnician && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Presupuesto al Cliente (Capa 2A)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Repuestos de bodega descuentan Kardex; terceros y cliente no descuadran stock.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={clientWhatsAppHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Enviar WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => copyText(clientApprovalMessage, 'wa-client')}
                    className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {copiedId === 'wa-client' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedId === 'wa-client' ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              </div>

              {order.commercialLines.length === 0 ? (
                <div className="px-5 py-8 text-center text-sm text-slate-500">
                  Aún no hay ítems en el presupuesto. Agrega desde bodega, catálogo rápido o el
                  formulario manual.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {order.commercialLines.map((line) => {
                    const canDelete = isOwner || line.approvalState !== 'APPROVED';
                    return (
                      <div
                        key={line.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-sm font-semibold text-slate-900">{line.description}</p>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span>
                              {line.lineType === 'LABOR'
                                ? 'Mano de obra'
                                : line.lineType === 'SUBCONTRACT_RESALE'
                                  ? 'Servicio especializado'
                                  : line.partOrigin
                                    ? PART_ORIGIN_META[line.partOrigin].label
                                    : 'Repuesto'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {line.warrantyMonths > 0
                                ? `Garantía ${line.warrantyMonths} meses`
                                : 'Sin garantía pieza'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                line.approvalState === 'APPROVED'
                                  ? 'text-emerald-700 font-semibold'
                                  : line.approvalState === 'REJECTED'
                                    ? 'text-red-700 font-semibold'
                                    : 'text-amber-700 font-semibold'
                              }
                            >
                              {line.approvalState === 'APPROVED'
                                ? 'Aprobado'
                                : line.approvalState === 'REJECTED'
                                  ? 'Rechazado'
                                  : 'Pendiente'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                          <span className="text-sm font-mono font-bold text-slate-900 tabular-nums mr-1">
                            {formatUsd(line.quantity * line.unitPrice)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleLineApproval(line)}
                            className={`min-h-[38px] px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 whitespace-nowrap ${
                              line.approvalState === 'APPROVED'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                            title={
                              line.approvalState === 'APPROVED'
                                ? 'Marcar como pendiente'
                                : 'Aprobar en mostrador'
                            }
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {line.approvalState === 'APPROVED' ? 'Aprobado' : 'Aprobar'}
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteLine(line)}
                              aria-label="Eliminar ítem"
                              title="Eliminar ítem"
                              className="min-h-[38px] min-w-[38px] rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Despachar repuesto desde bodega (Stock Taller -> Kardex) */}
              <div className="px-5 py-4 bg-blue-50/40 border-t border-slate-200 space-y-2.5">
                <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-blue-700" />
                  Despachar desde bodega propia (descuenta Kardex al instante)
                </p>
                {inventoryItems.filter((i) => i.stockOnHand > 0).length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Sin ítems con stock disponible en Bodega. Regístralos en la sección Inventario.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {inventoryItems
                      .filter((i) => i.stockOnHand > 0)
                      .map((inv) => (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => onAddInventoryPartToOrder(order.id, inv)}
                          className="min-h-[38px] px-3 py-1 rounded-lg bg-white border border-blue-200 text-xs font-medium text-slate-800 hover:border-blue-600 flex items-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5 text-blue-700" />
                          <span>{inv.name}</span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            ({inv.stockOnHand} {inv.unit}) · {formatUsd(inv.salePrice)}
                          </span>
                        </button>
                      ))}
                  </div>
                )}
              </div>

              {/* Catálogo rápido de servicios */}
              <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 space-y-2.5">
                <p className="text-xs font-semibold text-slate-700">Servicios rápidos del perfil</p>
                <div className="flex flex-wrap gap-2">
                  {profile.quickCatalog.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => handleAddQuickCatalog(item.code)}
                      className="min-h-[38px] px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 hover:border-slate-500 flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5 text-slate-600" />
                      <span>{item.label}</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {formatUsd(item.defaultPrice)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Ítem manual o repuesto traído por cliente */}
              <form
                onSubmit={handleAddCustomLine}
                className="px-5 py-4 border-t border-slate-200 space-y-3"
              >
                <p className="text-xs font-semibold text-slate-700">
                  Agregar ítem manual, repuesto externo o traído por el cliente
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    value={newLineDesc}
                    onChange={(e) => setNewLineDesc(e.target.value)}
                    placeholder="Descripción del trabajo o repuesto..."
                    className="sm:col-span-5 min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                  />
                  <select
                    value={newLineType}
                    onChange={(e) =>
                      setNewLineType(e.target.value as 'LABOR' | 'PART' | 'SUBCONTRACT_RESALE')
                    }
                    className="sm:col-span-3 min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="PART">Repuesto</option>
                    <option value="LABOR">Mano de obra</option>
                    <option value="SUBCONTRACT_RESALE">Servicio especializado</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newLinePrice}
                    onChange={(e) => setNewLinePrice(e.target.value)}
                    disabled={newLineType === 'PART' && newPartOrigin === 'CUSTOMER_SUPPLIED'}
                    placeholder="USD"
                    className="sm:col-span-2 min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums disabled:bg-slate-100"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 min-h-[44px] px-3 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap"
                  >
                    Agregar
                  </button>
                </div>

                {newLineType === 'PART' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-xs text-slate-600">Origen:</span>
                    {(
                      ['WORKSHOP_STOCK', 'THIRD_PARTY_BOUGHT', 'CUSTOMER_SUPPLIED'] as PartOrigin[]
                    ).map((origin) => (
                      <button
                        key={origin}
                        type="button"
                        onClick={() => {
                          setNewPartOrigin(origin);
                          if (origin === 'CUSTOMER_SUPPLIED') setNewLineWarranty('0');
                        }}
                        className={`min-h-[36px] px-3 py-1 rounded-md border text-xs font-semibold ${
                          newPartOrigin === origin
                            ? origin === 'CUSTOMER_SUPPLIED'
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-blue-700 text-white border-blue-700'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {PART_ORIGIN_META[origin].shortLabel}
                      </button>
                    ))}
                  </div>
                )}
              </form>
            </div>
          </div>

          <div className="lg:col-span-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-base font-bold text-slate-900">Caja y Cobros</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Total cotizado</span>
                  <span className="font-mono tabular-nums">{formatUsd(quotedTotal)}</span>
                </div>
                <div className="flex justify-between text-slate-900 font-semibold">
                  <span>Aprobado por cliente</span>
                  <span className="font-mono tabular-nums">{formatUsd(approvedTotal)}</span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Cobrado</span>
                  <span className="font-mono tabular-nums">-{formatUsd(totalPaid)}</span>
                </div>
                <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
                  <span>Saldo pendiente</span>
                  <span className="font-mono tabular-nums">{formatUsd(balanceDue)}</span>
                </div>
              </div>

              {order.payments.length > 0 && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  {order.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-slate-800">
                          {PAYMENT_METHOD_LABELS[p.method]}
                        </p>
                        {p.referenceCode && <p className="text-slate-500">{p.referenceCode}</p>}
                      </div>
                      <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                        {formatUsd(p.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={handleRegisterPayment}
                className="pt-3 border-t border-slate-200 space-y-2.5"
              >
                {balanceDue > 0 && (
                  <button
                    type="button"
                    onClick={() => setPayAmount(balanceDue.toFixed(2))}
                    className="w-full min-h-[36px] px-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold hover:bg-emerald-100"
                  >
                    Completar saldo exacto ({formatUsd(balanceDue)})
                  </button>
                )}

                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="Monto USD"
                    className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
                  />
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="# Comprobante"
                    className="min-h-[42px] px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
                >
                  Registrar pago
                </button>
              </form>

              <button
                type="button"
                onClick={() => window.print()}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                Imprimir Proforma / Recibo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SUBÓRDENES (OCULTO PARA TÉCNICO) */}
      {effectiveTab === 'SUBORDERS' && !isTechnician && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            {order.subOrders.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                <Wrench className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-900">Sin derivaciones activas</p>
                <p className="text-xs text-slate-500 mt-1">
                  Crea un Guest Link aquí o deriva directo desde el Directorio Verificado.
                </p>
              </div>
            ) : (
              order.subOrders.map((sub) => {
                const subMessage = buildPartnerGuestLinkMessage(order, sub, profile.tradeName);
                const subWhatsAppHref = buildWhatsAppUrl(sub.partnerWhatsapp, subMessage);
                return (
                  <div
                    key={sub.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500">
                          <strong className="text-slate-900">{sub.partnerName}</strong> ·{' '}
                          {sub.status === 'READY'
                            ? 'Listo para retiro'
                            : sub.status === 'SETTLED'
                              ? 'Liquidado'
                              : 'En proceso'}
                        </p>
                        <h3 className="text-base font-bold text-slate-900 mt-1">
                          {sub.componentDescription}
                        </h3>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-slate-500">Costo inter-taller (privado)</p>
                        <p className="text-lg font-mono font-bold text-slate-900 tabular-nums">
                          {sub.partnerCost !== null ? formatUsd(sub.partnerCost) : 'Por cotizar'}
                        </p>
                      </div>
                    </div>
                    <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      {sub.technicalBrief}
                    </p>
                    <div className="text-xs text-slate-600 flex items-center gap-1.5">
                      {sub.hideCustomerIdentity ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-blue-700" />
                          <span className="text-blue-800 font-medium">
                            Identidad del cliente final oculta
                          </span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Datos del cliente visibles al especialista</span>
                        </>
                      )}
                    </div>
                    {sub.partnerReport && (
                      <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-950">
                        <p className="font-semibold mb-0.5">Reporte del especialista:</p>
                        <p>{sub.partnerReport}</p>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                      <a
                        href={subWhatsAppHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[42px] px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 flex items-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Enviar WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => onOpenPartnerGuestPreview(order.id, sub.id)}
                        className="min-h-[42px] px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Vista Guest Link
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(subMessage, `sub-${sub.id}`)}
                        className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                      >
                        {copiedId === `sub-${sub.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedId === `sub-${sub.id}` ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleCreateSubOrder}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start"
          >
            <h3 className="text-base font-bold text-slate-900">Nueva Derivación (Guest Link)</h3>
            <input
              type="text"
              value={partnerName}
              onChange={(e) => setPartnerName(e.target.value)}
              placeholder="Especialista / Taller B"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              required
            />
            <input
              type="tel"
              value={partnerPhone}
              onChange={(e) => setPartnerPhone(e.target.value)}
              placeholder="WhatsApp especialista"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
            <input
              type="text"
              value={subComponent}
              onChange={(e) => setSubComponent(e.target.value)}
              placeholder="Pieza o trabajo derivado"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              required
            />
            <textarea
              rows={2}
              value={subBrief}
              onChange={(e) => setSubBrief(e.target.value)}
              placeholder="Instrucción técnica..."
              className="w-full p-3 rounded-lg border border-slate-300 text-sm"
            />
            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={hideCustomer}
                onChange={(e) => setHideCustomer(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-blue-700"
              />
              <span className="text-xs text-slate-700">
                <strong>Proteger cliente final:</strong> ocultar nombre y WhatsApp al especialista.
              </span>
            </label>
            <button
              type="submit"
              className="w-full min-h-[46px] rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4" />
              Generar Suborden
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: ASEGURADORA (OCULTO PARA TÉCNICO) */}
      {effectiveTab === 'INSURANCE' && !isTechnician && (
        <InsuranceClaimPanel
          workOrderId={order.id}
          claim={insuranceClaim}
          onSaveClaim={onSaveInsuranceClaim}
        />
      )}

      {/* TAB 5: CAPA 3 INTERNO (EXCLUSIVO DUEÑO DEL TALLER) */}
      {effectiveTab === 'INTERNAL' && isOwner && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-slate-600" />
              <h3 className="text-base font-bold text-slate-900">Márgenes Internos (Capa 3)</h3>
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-slate-700">
                <span>Venta aprobada</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatUsd(approvedTotal)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Costo real repuestos</span>
                <span className="font-mono tabular-nums">
                  -{formatUsd(order.internalLedger.partsActualCost)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Subórdenes inter-taller</span>
                <span className="font-mono tabular-nums">-{formatUsd(totalSubOrderCosts)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-emerald-700 pt-2 border-t border-slate-200">
                <span>Margen bruto estimado</span>
                <span className="font-mono tabular-nums">{formatUsd(estimatedMargin)}</span>
              </div>
            </div>
          </div>
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-slate-600" />
              <h3 className="text-base font-bold text-slate-900">Notas Privadas y Proveedores</h3>
            </div>
            <textarea
              rows={3}
              value={order.internalLedger.privateNotes}
              onChange={(e) =>
                onUpdateOrder({
                  ...order,
                  internalLedger: { ...order.internalLedger, privateNotes: e.target.value },
                })
              }
              placeholder="Notas internas del taller..."
              className="w-full p-3 rounded-lg border border-slate-300 text-sm"
            />
            <textarea
              rows={2}
              value={order.internalLedger.supplierNotes}
              onChange={(e) =>
                onUpdateOrder({
                  ...order,
                  internalLedger: { ...order.internalLedger, supplierNotes: e.target.value },
                })
              }
              placeholder="Referencias de compra / proveedores..."
              className="w-full p-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>
      )}

      {/* Lightbox de fotos en pantalla completa */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="max-w-3xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-slate-800">
              <p className="text-sm font-semibold text-white truncate">{lightboxPhoto.caption}</p>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                aria-label="Cerrar vista ampliada"
                className="min-h-[38px] min-w-[38px] rounded-lg bg-slate-800 text-white hover:bg-slate-700 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={lightboxPhoto.url}
              alt={lightboxPhoto.caption}
              referrerPolicy="no-referrer"
              className="w-full max-h-[75vh] object-contain bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};