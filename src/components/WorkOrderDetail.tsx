'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Lock,
  MessageSquare,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  ORDER_STATUS_LABELS,
  PART_ORIGIN_META,
  PAYMENT_METHOD_LABELS,
} from '@/data/presets';
import {
  CommercialLineItem,
  PartOrigin,
  PaymentMethod,
  SubWorkOrder,
  TrafficLight,
  WorkOrder,
  WorkOrderStatus,
  WorkshopProfile,
} from '@/types/autored';
import { compressWorkshopImage } from '@/utils/imageCompression';
import {
  buildClientApprovalMessage,
  buildPartnerGuestLinkMessage,
  formatUsd,
} from '@/utils/whatsapp';

interface WorkOrderDetailProps {
  order: WorkOrder;
  profile: WorkshopProfile;
  onBack: () => void;
  onUpdateOrder: (updated: WorkOrder) => void;
  onOpenClientPreview: (orderId: string) => void;
  onOpenPassportPreview: (orderId: string) => void;
  onOpenPartnerGuestPreview: (orderId: string, subOrderId: string) => void;
}

type DetailTab = 'TECHNICAL' | 'COMMERCIAL' | 'SUBORDERS' | 'INTERNAL';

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
  onBack,
  onUpdateOrder,
  onOpenClientPreview,
  onOpenPassportPreview,
  onOpenPartnerGuestPreview,
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>('TECHNICAL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [newLineDesc, setNewLineDesc] = useState('');
  const [newLineType, setNewLineType] = useState<'LABOR' | 'PART' | 'SUBCONTRACT_RESALE'>('PART');
  const [newPartOrigin, setNewPartOrigin] = useState<PartOrigin>('WORKSHOP_STOCK');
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
          photos: [...order.technical.photos, compressed],
        },
      });
    } finally {
      setCompressing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleAddQuickCatalog = (code: string) => {
    const found = profile.quickCatalog.find((c) => c.code === code);
    if (!found) return;
    const newItem: CommercialLineItem = {
      id: `cl-${Date.now()}`,
      catalogCode: found.code,
      lineType: found.lineType,
      description: found.label,
      partOrigin: found.lineType === 'PART' ? found.defaultPartOrigin ?? 'WORKSHOP_STOCK' : undefined,
      warrantyMonths: found.defaultWarrantyMonths,
      quantity: 1,
      unitPrice: found.defaultPrice,
      approvalState: 'PENDING',
    };
    onUpdateOrder({
      ...order,
      commercialLines: [...order.commercialLines, newItem],
      internalLedger: {
        ...order.internalLedger,
        partsActualCost: order.internalLedger.partsActualCost + found.defaultCost,
      },
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddCustomLine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLineDesc.trim()) return;
    const isCustomerPart = newLineType === 'PART' && newPartOrigin === 'CUSTOMER_SUPPLIED';
    const item: CommercialLineItem = {
      id: `cl-${Date.now()}`,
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

  const handleDeleteLine = (lineId: string) => {
    onUpdateOrder({
      ...order,
      commercialLines: order.commercialLines.filter((l) => l.id !== lineId),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRegisterPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(payAmount);
    if (!numeric || numeric <= 0) return;
    onUpdateOrder({
      ...order,
      payments: [
        ...order.payments,
        {
          id: `pay-${Date.now()}`,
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
    if (!partnerName.trim() || !subComponent.trim()) return;
    const newSub: SubWorkOrder = {
      id: `sub-${Date.now()}`,
      guestToken: `guest-${Math.random().toString(36).slice(2, 10)}`,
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
    { id: 'COMMERCIAL', label: 'Presupuesto y Caja', visible: true },
    {
      id: 'SUBORDERS',
      label: `Subórdenes (${order.subOrders.length})`,
      visible: profile.capabilities.subOrders || order.subOrders.length > 0,
    },
    { id: 'INTERNAL', label: 'Interno Taller', visible: true },
  ];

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
                ? ` · ${order.usageReading.toLocaleString('es-EC')} ${order.usageUnit === 'ENGINE_HOURS' ? 'hrs' : 'km'}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenClientPreview(order.id)}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 flex items-center gap-2 whitespace-nowrap"
          >
            <MessageSquare className="w-4 h-4" />
            Enlace Cliente (WhatsApp)
          </button>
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

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-600">
            {order.workflowMode === 'STAGE_PIPELINE' && profile.pipelineStages
              ? 'Etapa actual de carrocería y pintura'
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
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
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
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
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

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
        {tabs
          .filter((t) => t.visible)
          .map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 flex-1 sm:flex-none ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
      </div>

      {activeTab === 'TECHNICAL' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Registro Técnico (Capa 1)</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Visible en el Pasaporte Vehicular del propietario · Cero datos de precios o costos.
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
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Diagnóstico técnico y códigos DTC
                </label>
                <textarea
                  rows={3}
                  value={order.technical.technicalDiagnosis}
                  onChange={(e) =>
                    onUpdateOrder({
                      ...order,
                      technical: { ...order.technical, technicalDiagnosis: e.target.value },
                    })
                  }
                  placeholder="Describe hallazgos técnicos, medidas o códigos OBD2..."
                  className="w-full p-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Inspección Semáforo</h3>
                <span className="text-xs text-slate-500">
                  {order.technical.inspectionItems.filter((i) => i.condition === 'RED').length} urgentes ·{' '}
                  {order.technical.inspectionItems.filter((i) => i.condition === 'YELLOW').length} pronto
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {order.technical.inspectionItems.map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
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
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Fotos de Evidencia</h3>
                  <p className="text-xs text-slate-500">Comprimidas automáticamente en navegador</p>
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
                  className="min-h-[42px] px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Camera className="w-4 h-4" />
                  {compressing ? 'Comprimiendo...' : 'Agregar foto'}
                </button>
              </div>

              {order.technical.photos.length === 0 ? (
                <div className="border border-dashed border-slate-300 rounded-lg p-6 text-center text-sm text-slate-500">
                  Aún no hay fotos de respaldo en esta orden. Sube una foto para probar la compresión local.
                </div>
              ) : (
                <div className="space-y-3">
                  {order.technical.photos.map((photo) => (
                    <div key={photo.id} className="border border-slate-200 rounded-lg overflow-hidden">
                      <img
                        src={photo.url}
                        alt={photo.caption}
                        referrerPolicy="no-referrer"
                        className="w-full h-44 object-cover bg-slate-100"
                      />
                      <div className="px-3 py-2 bg-slate-50 flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-800 font-medium truncate">{photo.caption}</span>
                        <span className="font-mono text-slate-500 tabular-nums shrink-0">
                          {photo.originalKb ? `${photo.originalKb}KB → ` : ''}
                          {photo.compressedKb}KB
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'COMMERCIAL' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Presupuesto al Cliente (Capa 2A)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Muestra origen del repuesto y garantía · Nunca expone tarifas de subcontratación.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    copyText(buildClientApprovalMessage(order, profile.tradeName), 'wa-client')
                  }
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedId === 'wa-client' ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  {copiedId === 'wa-client' ? 'Mensaje WhatsApp copiado' : 'Copiar texto WhatsApp'}
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {order.commercialLines.map((line) => (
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
                            : 'Sin garantía sobre pieza'}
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
                              : 'Pendiente aprobación'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="text-sm font-mono font-bold text-slate-900 tabular-nums">
                        {formatUsd(line.quantity * line.unitPrice)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteLine(line.id)}
                        aria-label="Eliminar ítem"
                        className="min-h-[40px] min-w-[40px] rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 space-y-3">
                <p className="text-xs font-semibold text-slate-700">Agregar en 1 toque desde catálogo</p>
                <div className="flex flex-wrap gap-2">
                  {profile.quickCatalog.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => handleAddQuickCatalog(item.code)}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 hover:border-blue-600 flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5 text-blue-700" />
                      <span>{item.label}</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {formatUsd(item.defaultPrice)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={handleAddCustomLine}
                className="px-5 py-4 border-t border-slate-200 space-y-3"
              >
                <p className="text-xs font-semibold text-slate-700">
                  Agregar ítem manual o repuesto traído por el cliente
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    value={newLineDesc}
                    onChange={(e) => setNewLineDesc(e.target.value)}
                    placeholder="Descripción del trabajo o repuesto..."
                    className="sm:col-span-5 min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-blue-600"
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
                    <span className="text-xs text-slate-600">Origen del repuesto:</span>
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
                        className={`min-h-[36px] px-3 py-1 rounded-md border text-xs font-semibold transition-colors ${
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
                    {newPartOrigin !== 'CUSTOMER_SUPPLIED' && (
                      <label className="flex items-center gap-1.5 text-xs text-slate-600 ml-auto">
                        Garantía (meses):
                        <input
                          type="number"
                          min={0}
                          max={36}
                          value={newLineWarranty}
                          onChange={(e) => setNewLineWarranty(e.target.value)}
                          className="w-16 min-h-[34px] px-2 rounded border border-slate-300 font-mono text-xs tabular-nums"
                        />
                      </label>
                    )}
                  </div>
                )}
              </form>
            </div>
          </div>

          <div className="lg:col-span-4 space-y-4">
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
                  <span>Abonado / Pagado</span>
                  <span className="font-mono tabular-nums">-{formatUsd(totalPaid)}</span>
                </div>
                <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
                  <span>Saldo pendiente</span>
                  <span className="font-mono tabular-nums">{formatUsd(balanceDue)}</span>
                </div>
              </div>

              {order.payments.length > 0 && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <p className="text-xs font-semibold text-slate-600">Pagos registrados</p>
                  {order.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-slate-800">{PAYMENT_METHOD_LABELS[p.method]}</p>
                        {p.referenceCode && <p className="text-slate-500">{p.referenceCode}</p>}
                      </div>
                      <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                        {formatUsd(p.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleRegisterPayment} className="pt-3 border-t border-slate-200 space-y-2.5">
                <p className="text-xs font-semibold text-slate-700">Registrar abono o pago</p>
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

              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">Documento comercial</span>
                  <span className="text-slate-500">SRI desacoplado</span>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  Imprimir Recibo / Proforma PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'SUBORDERS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            {order.subOrders.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                <Wrench className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-900">Sin derivaciones activas</p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Deriva trabajos a rectificadoras, laboratorios diésel o electrónicos mediante Guest Link sin que tengan cuenta en AutoRed.
                </p>
              </div>
            ) : (
              order.subOrders.map((sub) => (
                <div key={sub.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-900">{sub.partnerName}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {sub.status === 'READY'
                            ? 'Listo para retiro'
                            : sub.status === 'IN_PROGRESS'
                              ? 'En proceso'
                              : sub.status === 'SETTLED'
                                ? 'Liquidado'
                                : 'Enviado por Guest Link'}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 mt-1">
                        {sub.componentDescription}
                      </h3>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-slate-500">Costo inter-taller (oculto al cliente)</p>
                      <p className="text-lg font-mono font-bold text-slate-900 tabular-nums">
                        {sub.partnerCost !== null ? formatUsd(sub.partnerCost) : 'Por cotizar'}
                      </p>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    {sub.technicalBrief}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    {sub.hideCustomerIdentity ? (
                      <span className="flex items-center gap-1.5 text-blue-800 font-medium">
                        <EyeOff className="w-3.5 h-3.5" />
                        Identidad del cliente final oculta para {sub.partnerName}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1.5 text-slate-600">
                        <Eye className="w-3.5 h-3.5" />
                        Datos del cliente visibles al especialista
                      </span>
                    )}
                  </div>

                  {sub.partnerReport && (
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-950">
                      <p className="font-semibold mb-0.5">Reporte recibido del especialista:</p>
                      <p>{sub.partnerReport}</p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => onOpenPartnerGuestPreview(order.id, sub.id)}
                      className="min-h-[42px] px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Abrir Vista Taller B (Guest Link)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          buildPartnerGuestLinkMessage(order, sub, profile.tradeName),
                          `sub-${sub.id}`
                        )
                      }
                      className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {copiedId === `sub-${sub.id}` ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedId === `sub-${sub.id}` ? 'Copiado para WhatsApp' : 'Copiar WhatsApp Taller B'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="lg:col-span-5">
            <form
              onSubmit={handleCreateSubOrder}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div>
                <h3 className="text-base font-bold text-slate-900">Nueva Derivación (Guest Link)</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  El especialista recibe un enlace directo por WhatsApp sin crear cuenta.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Especialista / Taller B
                </label>
                <input
                  type="text"
                  value={partnerName}
                  onChange={(e) => setPartnerName(e.target.value)}
                  placeholder="Ej. Rectificadora Quitumbe / Eléctrico Morales"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  WhatsApp del especialista
                </label>
                <input
                  type="tel"
                  value={partnerPhone}
                  onChange={(e) => setPartnerPhone(e.target.value)}
                  placeholder="099 887 6655"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pieza o trabajo derivado
                </label>
                <input
                  type="text"
                  value={subComponent}
                  onChange={(e) => setSubComponent(e.target.value)}
                  placeholder="Ej. Cepillado y prueba hidrostática de culata"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Instrucción técnica
                </label>
                <textarea
                  rows={3}
                  value={subBrief}
                  onChange={(e) => setSubBrief(e.target.value)}
                  placeholder="Detalle técnico, tolerancias o falla reportada..."
                  className="w-full p-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideCustomer}
                  onChange={(e) => setHideCustomer(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-blue-700"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  <strong>Proteger identidad del cliente final:</strong> ocultar nombre y WhatsApp del dueño para evitar puenteo comercial.
                </span>
              </label>
              <button
                type="submit"
                className="w-full min-h-[46px] rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                Generar Suborden y Guest Link
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'INTERNAL' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-slate-900">
              <Lock className="w-4 h-4 text-slate-600" />
              <h3 className="text-base font-bold">Márgenes Internos (Capa 3)</h3>
            </div>
            <p className="text-xs text-slate-500">
              Aislado por Row-Level Security al taller propietario. Nunca se expone al cliente ni a especialistas externos.
            </p>
            <div className="space-y-2.5 text-sm pt-2">
              <div className="flex justify-between text-slate-700">
                <span>Venta aprobada al cliente</span>
                <span className="font-mono font-semibold tabular-nums">{formatUsd(approvedTotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Costo real de repuestos</span>
                <span className="font-mono tabular-nums">
                  -{formatUsd(order.internalLedger.partsActualCost)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Costos inter-taller (subórdenes)</span>
                <span className="font-mono tabular-nums">-{formatUsd(totalSubOrderCosts)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-emerald-700 pt-2 border-t border-slate-200">
                <span>Margen bruto estimado</span>
                <span className="font-mono tabular-nums">{formatUsd(estimatedMargin)}</span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ajustar costo real de repuestos (USD)
              </label>
              <input
                type="number"
                step="0.01"
                value={order.internalLedger.partsActualCost}
                onChange={(e) =>
                  onUpdateOrder({
                    ...order,
                    internalLedger: {
                      ...order.internalLedger,
                      partsActualCost: Math.max(0, Number(e.target.value) || 0),
                    },
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-slate-600" />
              <h3 className="text-base font-bold text-slate-900">Notas Privadas y Proveedores</h3>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Notas internas del equipo
              </label>
              <textarea
                rows={3}
                value={order.internalLedger.privateNotes}
                onChange={(e) =>
                  onUpdateOrder({
                    ...order,
                    internalLedger: { ...order.internalLedger, privateNotes: e.target.value },
                  })
                }
                placeholder="Observaciones internas de margen, tiempos o acuerdos..."
                className="w-full p-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Referencias de compra / almacén de repuestos
              </label>
              <textarea
                rows={2}
                value={order.internalLedger.supplierNotes}
                onChange={(e) =>
                  onUpdateOrder({
                    ...order,
                    internalLedger: { ...order.internalLedger, supplierNotes: e.target.value },
                  })
                }
                placeholder="Ej. Comprado en Av. 10 de Agosto, factura #001-234..."
                className="w-full p-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};