'use client';

import React, { useState } from 'react';
import { Check, Shield } from 'lucide-react';
import {
  InsuranceClaim,
  InsuranceClaimMode,
  InsuranceClaimStatus,
} from '@/types/autored-extended';
import { formatUsd } from '@/utils/whatsapp';

interface InsuranceClaimPanelProps {
  workOrderId: string;
  claim?: InsuranceClaim;
  onSaveClaim: (claim: InsuranceClaim) => void;
}

const ECUADOR_INSURERS = [
  'Seguros Equinoccial',
  'Chubb Seguros Ecuador',
  'Hispana de Seguros',
  'Sweaden Seguros',
  'AIG Metropolitana',
  'Aseguradora del Sur',
  'Latina Seguros',
  'Seguros Alianza',
  'QBE / Seguros Unidos',
];

const CLAIM_MODES: Array<{
  id: InsuranceClaimMode;
  label: string;
  hint: string;
}> = [
  {
    id: 'INSURER_NETWORK',
    label: 'Convenio aseguradora (red)',
    hint: 'Taller autorizado de la red: el perito aprueba el avalúo, la aseguradora paga directo y el cliente cubre el deducible.',
  },
  {
    id: 'TRUSTED_REIMBURSEMENT',
    label: 'Taller de confianza (reembolso)',
    hint: 'El dueño trae el vehículo a su taller habitual con proforma/informe técnico para aprobación o reembolso de su aseguradora.',
  },
  {
    id: 'PRIVATE_BELOW_DEDUCTIBLE',
    label: 'Particular / menor al deducible',
    hint: 'Ingreso por choque o siniestro asumido directamente por el propietario sin activar póliza.',
  },
];

const AFFECTED_AREAS_GROUPS: Array<{ title: string; items: string[] }> = [
  {
    title: 'Mecánica, suspensión, vidrios y eléctrico',
    items: [
      'Parabrisas / Vidrios',
      'Faros / Ópticos',
      'Tren delantero / Suspensión',
      'Dirección / Alineación',
      'Radiador / Enfriamiento',
      'Motor / Transmisión',
      'Sistema eléctrico / Sensores',
      'Airbags / Cinturones',
    ],
  },
  {
    title: 'Carrocería y Enderezada',
    items: [
      'Parachoques delantero',
      'Capó',
      'Guardafango delantero izq.',
      'Guardafango delantero der.',
      'Puerta delantera izq.',
      'Puerta delantera der.',
      'Puerta posterior izq.',
      'Puerta posterior der.',
      'Guardafango posterior izq.',
      'Guardafango posterior der.',
      'Parachoques posterior',
      'Techo / Compuerta / Chasis',
    ],
  },
];

const CLAIM_STATUSES: Array<{ id: InsuranceClaimStatus; label: string }> = [
  { id: 'REPORTED', label: 'Reportado' },
  { id: 'INSPECTION_PENDING', label: 'Pendiente perito' },
  { id: 'APPROVED_BY_INSURER', label: 'Avalúo aprobado' },
  { id: 'IN_REPAIR', label: 'En reparación' },
  { id: 'LIQUIDATED', label: 'Liquidado' },
];

function createClaimId(): string {
  return `clm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export const InsuranceClaimPanel: React.FC<InsuranceClaimPanelProps> = ({
  workOrderId,
  claim,
  onSaveClaim,
}) => {
  const [claimMode, setClaimMode] = useState<InsuranceClaimMode>(
    claim?.claimMode ?? 'INSURER_NETWORK'
  );
  const [insurerName, setInsurerName] = useState(claim?.insurerName ?? ECUADOR_INSURERS[0]);
  const [policyNumber, setPolicyNumber] = useState(claim?.policyNumber ?? '');
  const [claimNumber, setClaimNumber] = useState(claim?.claimNumber ?? '');
  const [adjusterName, setAdjusterName] = useState(claim?.adjusterName ?? '');
  const [adjusterPhone, setAdjusterPhone] = useState(claim?.adjusterPhone ?? '');
  const [status, setStatus] = useState<InsuranceClaimStatus>(claim?.status ?? 'REPORTED');
  const [approvedBudget, setApprovedBudget] = useState(
    claim ? String(claim.approvedBudget) : '0'
  );
  const [deductibleAmount, setDeductibleAmount] = useState(
    claim ? String(claim.deductibleAmount) : '0'
  );
  const [affectedPanels, setAffectedPanels] = useState<string[]>(claim?.affectedPanels ?? []);
  const [notes, setNotes] = useState(claim?.notes ?? '');
  const [saved, setSaved] = useState(false);

  const isInsuredFlow = claimMode !== 'PRIVATE_BELOW_DEDUCTIBLE';
  const budgetNum = Math.max(0, Number(approvedBudget) || 0);
  const deductibleNum = isInsuredFlow ? Math.max(0, Number(deductibleAmount) || 0) : budgetNum;
  const insurerPays = isInsuredFlow
    ? Math.max(0, Number((budgetNum - deductibleNum).toFixed(2)))
    : 0;

  const selectedModeMeta = CLAIM_MODES.find((m) => m.id === claimMode) ?? CLAIM_MODES[0];

  const toggleArea = (area: string) => {
    setAffectedPanels((prev) =>
      prev.includes(area) ? prev.filter((item) => item !== area) : [...prev, area]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveClaim({
      id: claim?.id ?? createClaimId(),
      workOrderId,
      claimMode,
      insurerName: isInsuredFlow ? insurerName : 'Particular (sin aseguradora)',
      policyNumber: isInsuredFlow ? policyNumber.trim() || 'Pendiente póliza' : 'N/A',
      claimNumber: isInsuredFlow ? claimNumber.trim() || 'Pendiente # siniestro' : 'Particular',
      adjusterName:
        claimMode === 'INSURER_NETWORK'
          ? adjusterName.trim() || 'Perito por asignar'
          : claimMode === 'TRUSTED_REIMBURSEMENT'
            ? adjusterName.trim() || 'Gestión por reembolso'
            : 'No aplica',
      adjusterPhone: isInsuredFlow ? adjusterPhone.replace(/[^0-9]/g, '') : '',
      status,
      approvedBudget: budgetNum,
      deductibleAmount: deductibleNum,
      insurerPaysAmount: insurerPays,
      affectedPanels,
      notes: notes.trim(),
      updatedAt: new Date().toISOString(),
    });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2400);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-blue-700" />
          <div>
            <h3 className="text-base font-bold text-slate-950">Siniestro y Aseguradora</h3>
            <p className="text-xs text-slate-500">
              Aplica a cualquier especialidad: mecánica, suspensión, vidrios, eléctrico o enderezada y pintura.
            </p>
          </div>
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as InsuranceClaimStatus)}
          className="min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
        >
          {CLAIM_STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              Estado: {s.label}
            </option>
          ))}
        </select>
      </div>

      {/* Modalidad independiente de ingreso por siniestro */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-700">Modalidad de atención del siniestro</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {CLAIM_MODES.map((mode) => {
            const active = claimMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setClaimMode(mode.id)}
                className={`min-h-[44px] px-3 py-2.5 rounded-lg border text-left text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-slate-500">{selectedModeMeta.hint}</p>
      </div>

      {isInsuredFlow && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Aseguradora</label>
              <select
                value={insurerName}
                onChange={(e) => setInsurerName(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {ECUADOR_INSURERS.map((ins) => (
                  <option key={ins} value={ins}>
                    {ins}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Número de póliza
              </label>
              <input
                type="text"
                value={policyNumber}
                onChange={(e) => setPolicyNumber(e.target.value)}
                placeholder="VEH-2026-88412"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Número de siniestro / reclamo
              </label>
              <input
                type="text"
                value={claimNumber}
                onChange={(e) => setClaimNumber(e.target.value)}
                placeholder="SIN-EC-90451"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {claimMode === 'INSURER_NETWORK'
                  ? 'Perito / Ajustador asignado'
                  : 'Contacto / Asesor de seguro (opcional)'}
              </label>
              <input
                type="text"
                value={adjusterName}
                onChange={(e) => setAdjusterName(e.target.value)}
                placeholder="Nombre del perito o bróker"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                WhatsApp del perito / bróker
              </label>
              <input
                type="tel"
                value={adjusterPhone}
                onChange={(e) => setAdjusterPhone(e.target.value)}
                placeholder="099..."
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
          </div>

          {/* Liquidación dividida: Cliente (deducible) vs Aseguradora */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {claimMode === 'INSURER_NETWORK'
                  ? 'Avalúo aprobado (USD)'
                  : 'Proforma presentada (USD)'}
              </label>
              <input
                type="number"
                step="0.01"
                value={approvedBudget}
                onChange={(e) => setApprovedBudget(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 bg-white text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Deducible (paga cliente)
              </label>
              <input
                type="number"
                step="0.01"
                value={deductibleAmount}
                onChange={(e) => setDeductibleAmount(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 bg-white text-sm font-mono tabular-nums"
              />
            </div>
            <div className="flex flex-col justify-center">
              <span className="text-xs text-slate-500">
                {claimMode === 'INSURER_NETWORK'
                  ? `Factura a ${insurerName}`
                  : `Reembolso estimado (${insurerName})`}
              </span>
              <span className="text-xl font-mono font-bold text-emerald-700 tabular-nums mt-0.5">
                {formatUsd(insurerPays)}
              </span>
            </div>
          </div>
        </>
      )}

      {/* Selector táctil de sistemas y piezas afectadas */}
      <div className="space-y-3">
        <p className="text-xs font-semibold text-slate-700">
          Sistemas y piezas afectadas por el siniestro ({affectedPanels.length} seleccionados)
        </p>
        {AFFECTED_AREAS_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {group.title}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {group.items.map((area) => {
                const active = affectedPanels.includes(area);
                return (
                  <button
                    key={area}
                    type="button"
                    onClick={() => toggleArea(area)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      active
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {area}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Observaciones del siniestro / peritaje / orden de reparación
        </label>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Ej. Daño en tren delantero izquierdo, parabrisas fisurado y soporte de radiador..."
          className="w-full p-3 rounded-lg border border-slate-300 text-sm"
        />
      </div>

      <div className="flex items-center justify-end gap-3">
        {saved && (
          <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
            <Check className="w-4 h-4" />
            Expediente de siniestro actualizado
          </span>
        )}
        <button
          type="submit"
          className="min-h-[44px] px-5 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
        >
          Guardar expediente de siniestro
        </button>
      </div>
    </form>
  );
};