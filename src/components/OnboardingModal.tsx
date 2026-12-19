'use client';

import React, { useState } from 'react';
import { Check, Sliders, X } from 'lucide-react';
import { WORKSHOP_PRESETS } from '@/data/presets';
import { WorkflowMode, WorkshopProfile } from '@/types/autored';
import { TaxRegime } from '@/types/autored-extended';

export interface FiscalProfileSettings {
  legalName: string;
  taxRegime: TaxRegime | 'INFORMAL';
  sriEnabled: boolean;
  isPublicListed: boolean;
}

interface OnboardingModalProps {
  currentProfile: WorkshopProfile;
  fiscalSettings: FiscalProfileSettings;
  onClose: () => void;
  onApplyProfile: (
    profile: WorkshopProfile,
    fiscal: FiscalProfileSettings
  ) => Promise<void> | void;
}

const MODE_CARDS: Array<{
  mode: WorkflowMode;
  title: string;
  examples: string;
  flowSummary: string;
}> = [
  {
    mode: 'DIAGNOSTIC',
    title: 'Mecánica General / Diésel / Eléctrica',
    examples: 'Livianos, camionetas, pesados, motos, pre-RTV',
    flowSummary: 'Recepción por placa → Semáforo → Presupuesto WhatsApp → Subórdenes',
  },
  {
    mode: 'EXPRESS',
    title: 'Lubricadora / Tecnicentro Express',
    examples: 'Aceites, filtros, llantas, frenos rápidos, lavadora, alarmas',
    flowSummary: 'Orden Express en 1 pantalla → Combo rápido → Cobro → Recordatorio',
  },
  {
    mode: 'BENCH_COMPONENT',
    title: 'Especialista / Piezas en Mesón',
    examples: 'Rectificadora, laboratorio diésel, turbos, cajas, ECUs',
    flowSummary: 'Recepción de piezas sueltas sin placa obligatoria + reportes a otros talleres',
  },
  {
    mode: 'STAGE_PIPELINE',
    title: 'Enderezada, Pintura y Siniestros',
    examples: 'Enderezada, pintura al horno, estética pesada, aseguradoras',
    flowSummary: 'Control por etapas: Avalúo → Desarme → Enderezada → Pintura → Armado',
  },
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  currentProfile,
  fiscalSettings,
  onClose,
  onApplyProfile,
}) => {
  const [selectedMode, setSelectedMode] = useState<WorkflowMode>(currentProfile.workflowMode);
  const [tradeName, setTradeName] = useState(currentProfile.tradeName);
  const [city, setCity] = useState(currentProfile.city);
  const [whatsappPhone, setWhatsappPhone] = useState(currentProfile.whatsappPhone);
  const [ruc, setRuc] = useState(currentProfile.ruc);
  const [capabilities, setCapabilities] = useState(currentProfile.capabilities);
  const [legalName, setLegalName] = useState(fiscalSettings.legalName);
  const [taxRegime, setTaxRegime] = useState<TaxRegime | 'INFORMAL'>(fiscalSettings.taxRegime);
  const [isPublicListed, setIsPublicListed] = useState(fiscalSettings.isPublicListed);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Al cambiar el modo operativo se conservan el nombre, ciudad, WhatsApp y RUC reales del taller
  const handleModeChange = (mode: WorkflowMode) => {
    const preset = WORKSHOP_PRESETS[mode];
    setSelectedMode(mode);
    setCapabilities(preset.capabilities);
  };

  const handleSave = async () => {
    const cleanTradeName = tradeName.trim();
    if (!cleanTradeName) {
      setErrorMsg('Ingresa el nombre comercial del taller.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    try {
      const base = WORKSHOP_PRESETS[selectedMode];
      await onApplyProfile(
        {
          ...base,
          id: currentProfile.id,
          tradeName: cleanTradeName,
          city: city.trim() || currentProfile.city || 'Quito',
          whatsappPhone: whatsappPhone.replace(/\D/g, '').slice(0, 20) || currentProfile.whatsappPhone,
          ruc: ruc.replace(/\D/g, '').slice(0, 13),
          capabilities,
        },
        {
          legalName: legalName.trim() || cleanTradeName,
          taxRegime,
          sriEnabled: taxRegime !== 'INFORMAL',
          isPublicListed,
        }
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo guardar el perfil del taller.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-2xl max-h-[92vh] rounded-t-2xl sm:rounded-2xl border border-slate-200 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-blue-700" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Perfil del Taller y Datos Fiscales SRI
              </h2>
              <p className="text-xs text-slate-500">
                Configura tu especialidad operativa y tus datos tributarios para Ecuador (se sincronizan en la nube).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar configuración"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-5 space-y-6">
          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
              {errorMsg}
            </div>
          )}

          <div>
            <p className="text-xs font-semibold text-slate-700 mb-2.5">
              01. Dinámica operativa del negocio
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {MODE_CARDS.map((card) => {
                const active = selectedMode === card.mode;
                return (
                  <button
                    key={card.mode}
                    type="button"
                    onClick={() => handleModeChange(card.mode)}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-blue-700 bg-blue-50/70'
                        : 'border-slate-200 bg-white hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">{card.title}</span>
                      {active && <Check className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{card.examples}</p>
                    <p className="text-[11px] text-slate-500 mt-2">{card.flowSummary}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-700">
              02. Identidad comercial y datos fiscales opcionales (SRI Ecuador)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nombre comercial *
                </label>
                <input
                  type="text"
                  value={tradeName}
                  onChange={(e) => setTradeName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ciudad</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  WhatsApp del taller
                </label>
                <input
                  type="tel"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="0991234567"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  RUC (opcional para facturación)
                </label>
                <input
                  type="text"
                  maxLength={13}
                  value={ruc}
                  onChange={(e) => setRuc(e.target.value)}
                  placeholder="1790000000001"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Razón social (opcional)
                </label>
                <input
                  type="text"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="Ej. Centro Automotriz A&M S.A.S."
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Modalidad tributaria SRI
              </label>
              <select
                value={taxRegime}
                onChange={(e) => setTaxRegime(e.target.value as TaxRegime | 'INFORMAL')}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="INFORMAL">Sin facturación electrónica (solo recibos y proformas)</option>
                <option value="RIMPE_NEGOCIO_POPULAR">RIMPE Negocio Popular (Nota de venta / IVA 0%)</option>
                <option value="RIMPE_EMPRENDEDOR">RIMPE Emprendedor (Factura electrónica / IVA 15%)</option>
                <option value="GENERAL">Régimen General (Factura electrónica / IVA 15%)</option>
              </select>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-700 mb-2">
              03. Bloques activables y presencia en red
            </p>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {(
                [
                  {
                    key: 'subOrders' as const,
                    label: 'Derivación y subórdenes con Guest Link',
                    desc: 'Envía trabajos a especialistas protegiendo cliente y margen.',
                  },
                  {
                    key: 'benchParts' as const,
                    label: 'Recepción de piezas sueltas en mesón',
                    desc: 'Órdenes de inyectores, culatas o ECUs sin placa obligatoria.',
                  },
                  {
                    key: 'stagePipeline' as const,
                    label: 'Tablero por etapas de taller',
                    desc: 'Avalúo, Desarme, Enderezada, Pintura, Armado y Entrega.',
                  },
                  {
                    key: 'privateLibrary' as const,
                    label: 'Biblioteca técnica privada del taller',
                    desc: 'Espacio privado para pinouts, torques y diagramas propios.',
                  },
                ]
              ).map((item) => {
                const enabled = capabilities[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      setCapabilities((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                    }
                    className="w-full px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-50"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
                    </div>
                    <span
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 flex items-center ${
                        enabled ? 'bg-blue-700 justify-end' : 'bg-slate-300 justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setIsPublicListed((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-50"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Publicar taller en Red Verificada AutoRed
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Permite recibir derivaciones de otros talleres y futuras citas desde AutoRed Garage.
                  </p>
                </div>
                <span
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 flex items-center ${
                    isPublicListed ? 'bg-blue-700 justify-end' : 'bg-slate-300 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                </span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="min-h-[44px] px-5 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-60"
          >
            {saving ? 'Guardando en la nube...' : 'Guardar configuración'}
          </button>
        </div>
      </div>
    </div>
  );
};