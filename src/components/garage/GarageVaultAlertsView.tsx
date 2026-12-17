/* eslint-disable @next/next/no-img-element */
'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Camera,
  CheckCircle2,
  Eye,
  FileText,
  Lock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  GarageAlert,
  GarageAlertType,
  GarageDocumentType,
  GarageVaultDocument,
  GarageVehicle,
} from '@/types/garage';
import { DOCUMENT_TYPE_LABELS, getDocumentExpiryStatus } from '@/utils/ecuadorRtv';
import { compressWorkshopImage } from '@/utils/imageCompression';
import { formatNumberEc } from '@/utils/whatsapp';

interface GarageVaultAlertsViewProps {
  vehicles: GarageVehicle[];
  selectedAssetId: string;
  documents: GarageVaultDocument[];
  alerts: GarageAlert[];
  onAddDocument: (doc: GarageVaultDocument) => void;
  onDeleteDocument: (docId: string) => void;
  onAddAlert: (alert: GarageAlert) => void;
  onToggleAlert: (alertId: string) => void;
  referenceDate: Date | null;
}

const ALERT_TYPE_LABELS: Record<GarageAlertType, string> = {
  RTV: 'RTV Ecuador',
  MATRICULA: 'Matriculación',
  INSURANCE: 'Seguro',
  MAINTENANCE: 'Mantenimiento',
};

function createVaultId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

const PLACEHOLDER_DOC_IMG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300" viewBox="0 0 480 300"><rect width="480" height="300" fill="#f8fafc"/><rect x="24" y="24" width="432" height="252" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/><text x="48" y="84" font-family="sans-serif" font-size="18" font-weight="bold" fill="#0f172a">Documento en Bóveda Privada</text><text x="48" y="118" font-family="sans-serif" font-size="13" fill="#64748b">Sin imagen adjunta — registro de vigencia</text></svg>'
  );

export const GarageVaultAlertsView: React.FC<GarageVaultAlertsViewProps> = ({
  vehicles,
  selectedAssetId,
  documents,
  alerts,
  onAddDocument,
  onDeleteDocument,
  onAddAlert,
  onToggleAlert,
  referenceDate,
}) => {
  const activeVehicles = useMemo(() => vehicles.filter((v) => v.isActive), [vehicles]);
  const fileRef = useRef<HTMLInputElement>(null);

  const [previewDoc, setPreviewDoc] = useState<GarageVaultDocument | null>(null);

  // Nuevo documento
  const [docAssetId, setDocAssetId] = useState<string>(activeVehicles[0]?.assetId ?? '');
  const [docType, setDocType] = useState<GarageDocumentType>('MATRICULA');
  const [docTitle, setDocTitle] = useState('');
  const [docExpiresOn, setDocExpiresOn] = useState('');
  const [docFileUrl, setDocFileUrl] = useState<string>('');
  const [compressing, setCompressing] = useState(false);

  // Nueva alerta
  const [alertAssetId, setAlertAssetId] = useState<string>(activeVehicles[0]?.assetId ?? '');
  const [alertType, setAlertType] = useState<GarageAlertType>('MAINTENANCE');
  const [alertTitle, setAlertTitle] = useState('');
  const [alertDueDate, setAlertDueDate] = useState('');
  const [alertDueKm, setAlertDueKm] = useState('');

  const effectiveDocAssetId =
    selectedAssetId !== 'ALL' ? selectedAssetId : docAssetId || activeVehicles[0]?.assetId || '';
  const effectiveAlertAssetId =
    selectedAssetId !== 'ALL'
      ? selectedAssetId
      : alertAssetId || activeVehicles[0]?.assetId || '';

  const vehicleByAssetId = useMemo(() => {
    const map = new Map<string, GarageVehicle>();
    vehicles.forEach((v) => map.set(v.assetId, v));
    return map;
  }, [vehicles]);

  const filteredDocs = useMemo(
    () =>
      documents.filter((d) => selectedAssetId === 'ALL' || d.assetId === selectedAssetId),
    [documents, selectedAssetId]
  );

  const filteredAlerts = useMemo(
    () =>
      alerts
        .filter((a) => selectedAssetId === 'ALL' || a.assetId === selectedAssetId)
        .sort((a, b) => Number(a.isResolved) - Number(b.isResolved)),
    [alerts, selectedAssetId]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressWorkshopImage(file, docTitle || 'Documento bóveda', 1280, 0.78);
      setDocFileUrl(compressed.url);
    } finally {
      setCompressing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleCreateDoc = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveDocAssetId || !docTitle.trim()) return;

    onAddDocument({
      id: createVaultId('gdoc'),
      assetId: effectiveDocAssetId,
      docType,
      title: docTitle.trim(),
      fileUrl: docFileUrl || PLACEHOLDER_DOC_IMG,
      expiresOn: docExpiresOn || undefined,
      createdAt: new Date().toISOString(),
    });

    setDocTitle('');
    setDocExpiresOn('');
    setDocFileUrl('');
  };

  const handleCreateAlert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveAlertAssetId || !alertTitle.trim()) return;
    const parsedKm = alertDueKm.trim() ? Math.round(Number(alertDueKm)) : undefined;

    onAddAlert({
      id: createVaultId('galert'),
      assetId: effectiveAlertAssetId,
      alertType,
      title: alertTitle.trim(),
      dueDate: alertDueDate || undefined,
      dueKm: parsedKm && Number.isFinite(parsedKm) && parsedKm > 0 ? parsedKm : undefined,
      isResolved: false,
      createdAt: new Date().toISOString(),
    });

    setAlertTitle('');
    setAlertDueDate('');
    setAlertDueKm('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-950 tracking-tight">
          Bóveda de Documentos y Alertas
        </h1>
        <p className="text-sm text-slate-600 mt-1 flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          Tus matrículas, pólizas, licencias y recordatorios son estrictamente privados.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Columna izquierda: Bóveda de documentos */}
        <div className="lg:col-span-7 space-y-4">
          <form
            onSubmit={handleCreateDoc}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-blue-700" />
              <h2 className="text-base font-bold text-slate-950">Subir documento a la bóveda</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {selectedAssetId === 'ALL' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Vehículo</label>
                  <select
                    value={effectiveDocAssetId}
                    onChange={(e) => setDocAssetId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {activeVehicles.map((v) => (
                      <option key={v.assetId} value={v.assetId}>
                        {v.plateDisplay} · {v.nickname}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tipo de documento
                </label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as GarageDocumentType)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {(Object.keys(DOCUMENT_TYPE_LABELS) as GarageDocumentType[]).map((key) => (
                    <option key={key} value={key}>
                      {DOCUMENT_TYPE_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Título *</label>
                <input
                  type="text"
                  required
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Ej. Matrícula 2026, Póliza Chubb"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Fecha de vencimiento (opcional)
                </label>
                <input
                  type="date"
                  value={docExpiresOn}
                  onChange={(e) => setDocExpiresOn(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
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
                    : docFileUrl
                      ? 'Imagen lista (cambiar)'
                      : 'Tomar / subir foto'}
                </button>
              </div>

              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Guardar documento
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-950">Documentos guardados</h2>
              <span className="text-xs text-slate-500">{filteredDocs.length} archivos</span>
            </div>
            {filteredDocs.length === 0 ? (
              <p className="p-6 text-sm text-slate-500 text-center">
                No hay documentos guardados para este vehículo.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredDocs.map((doc) => {
                  const vehicle = vehicleByAssetId.get(doc.assetId);
                  const expiry = getDocumentExpiryStatus(doc.expiresOn, referenceDate);
                  const expiryColor =
                    expiry.status === 'VENCIDO'
                      ? 'text-red-700 font-semibold'
                      : expiry.status === 'PROXIMO'
                        ? 'text-amber-700 font-semibold'
                        : 'text-emerald-700';

                  return (
                    <div key={doc.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-slate-900">
                            {vehicle?.plateDisplay ?? 'Vehículo'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{DOCUMENT_TYPE_LABELS[doc.docType]}</span>
                          <span aria-hidden="true">·</span>
                          <span className={expiryColor}>{expiry.label}</span>
                        </div>
                        <p className="text-sm font-semibold text-slate-950 truncate">{doc.title}</p>
                        {doc.expiresOn && (
                          <p className="text-xs font-mono text-slate-500">Vence: {doc.expiresOn}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          className="min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Ver
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDocument(doc.id)}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50"
                          aria-label="Eliminar documento"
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

        {/* Columna derecha: Centro de Alertas */}
        <div className="lg:col-span-5 space-y-4">
          <form
            onSubmit={handleCreateAlert}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-amber-600" />
              <h2 className="text-base font-bold text-slate-950">Nuevo recordatorio</h2>
            </div>

            {selectedAssetId === 'ALL' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Vehículo</label>
                <select
                  value={effectiveAlertAssetId}
                  onChange={(e) => setAlertAssetId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {activeVehicles.map((v) => (
                    <option key={v.assetId} value={v.assetId}>
                      {v.plateDisplay} · {v.nickname}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo</label>
                <select
                  value={alertType}
                  onChange={(e) => setAlertType(e.target.value as GarageAlertType)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {(Object.keys(ALERT_TYPE_LABELS) as GarageAlertType[]).map((key) => (
                    <option key={key} value={key}>
                      {ALERT_TYPE_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Fecha límite
                </label>
                <input
                  type="date"
                  value={alertDueDate}
                  onChange={(e) => setAlertDueDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Recordatorio *
                </label>
                <input
                  type="text"
                  required
                  value={alertTitle}
                  onChange={(e) => setAlertTitle(e.target.value)}
                  placeholder="Ej. Cambio de banda de distribución"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Km objetivo
                </label>
                <input
                  type="number"
                  value={alertDueKm}
                  onChange={(e) => setAlertDueKm(e.target.value)}
                  placeholder="70000"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              Crear alerta
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-950">Alertas activas y resueltas</h2>
              <span className="text-xs text-slate-500">
                {filteredAlerts.filter((a) => !a.isResolved).length} pendientes
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {filteredAlerts.map((alert) => {
                const vehicle = vehicleByAssetId.get(alert.assetId);
                const expiry = getDocumentExpiryStatus(alert.dueDate, referenceDate);
                const kmDiff =
                  alert.dueKm && vehicle ? alert.dueKm - vehicle.currentUsageReading : null;

                return (
                  <div
                    key={alert.id}
                    className={`p-4 flex items-start justify-between gap-3 ${
                      alert.isResolved ? 'opacity-60 bg-slate-50/60' : ''
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-900">
                          {vehicle?.plateDisplay ?? 'Vehículo'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-700">
                          {ALERT_TYPE_LABELS[alert.alertType]}
                        </span>
                      </div>
                      <p
                        className={`text-sm font-semibold ${
                          alert.isResolved ? 'line-through text-slate-500' : 'text-slate-950'
                        }`}
                      >
                        {alert.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {alert.dueDate && (
                          <span
                            className={
                              !alert.isResolved &&
                              (expiry.status === 'VENCIDO' || expiry.status === 'PROXIMO')
                                ? 'text-amber-700 font-semibold flex items-center gap-1'
                                : ''
                            }
                          >
                            {!alert.isResolved && expiry.status === 'VENCIDO' && (
                              <AlertTriangle className="w-3.5 h-3.5 text-red-700" />
                            )}
                            Fecha: {alert.dueDate} ({expiry.label})
                          </span>
                        )}
                        {kmDiff !== null && (
                          <span className="font-mono">
                            {kmDiff <= 0
                             ? `Vencido por ${formatNumberEc(Math.abs(kmDiff))} km`
                             : `Faltan ${formatNumberEc(kmDiff)} km`}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleAlert(alert.id)}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold shrink-0 flex items-center gap-1 ${
                        alert.isResolved
                          ? 'border-slate-300 bg-white text-slate-600'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {alert.isResolved ? 'Reabrir' : 'Listo'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Modal visor de documento */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full overflow-hidden border border-slate-200 shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs text-slate-500">
                  {DOCUMENT_TYPE_LABELS[previewDoc.docType]}
                </p>
                <h3 className="text-base font-bold text-slate-950">{previewDoc.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-50">
              <img
                src={previewDoc.fileUrl}
                alt={previewDoc.title}
                className="w-full max-h-[65vh] object-contain rounded-lg border border-slate-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};