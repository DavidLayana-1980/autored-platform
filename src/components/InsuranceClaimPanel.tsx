'use client';

import React, { useState } from 'react';
import { Check, Shield } from 'lucide-react';
import { InsuranceClaim, InsuranceClaimStatus } from '@/types/autored-extended';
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
];

const BODY_PANELS = [
  'Parachoques delantero',
  'Capó',
  'Guardafango delantero izq.',
  'Guardafango delantero der.',
  'Puerta delantera izq.',
  'Puerta delantera der.',
  'Puerta posterior izq.',
  'Puerta posterior der.',
  'Guardafango posterior izquierdo',
  'Guardafango posterior derecho',
  'Parachoques posterior',
  'Techo / Compuerta',
];

const CLAIM_STATUSES: Array<{ id: InsuranceClaimStatus; label: string }> = [
  { id: 'REPORTED', label: 'Reportado' },
  { id: 'INSPECTION_PENDING', label: 'Pendiente perito' },
  { id: 'APPROVED_BY_INSURER', label: 'Avalúo aprobado' },
  { id: 'IN_REPAIR', label: 'En reparación' },
  { id: 'LIQUIDATED', label: 'Liquidado' },
];

export const InsuranceClaimPanel: React.FC<InsuranceClaimPanelProps> = ({
  workOrderId,
  claim,
  onSaveClaim,
}) => {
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

  const budgetNum = Math.max(0, Number(approvedBudget) || 0);
  const deductibleNum = Math.max(0, Number(deductibleAmount) || 0);
  const insurerPays = Math.max(0, Number((budgetNum - deductibleNum).toFixed(2)));

  const togglePanel = (panel: string) => {
    setAffectedPanels((prev) =>
      prev.includes(panel) ? prev.filter((p) => p !== panel) : [...prev, panel]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveClaim({
      id: claim?.id ?? `clm-${Date.now()}`,
      workOrderId,
      insurerName,
      policyNumber: policyNumber.trim() || 'Pendiente póliza',
      claimNumber: claimNumber.trim() || 'Pendiente # siniestro',
      adjusterName: adjusterName.trim() || 'Perito por asignar',
      adjusterPhone: adjusterPhone.replace(/[^0-9]/g, ''),
      status,
      approvedBudget: budgetNum,
      deductibleAmount: deductibleNum,
      insurerPaysAmount: insurerPays,
      affectedPanels,
      notes: notes.trim(),
      updatedAt: new Date().toISOString(),
    });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Gestión de Siniestro y Aseguradora
            </h2>
            <p className="text-xs text-slate-500">
              Separa el cobro del deducible al cliente frente a la liquidación a la aseguradora.
            </p>
          </div>
        </div>
      </div>

      {/* Estado del siniestro */}
      <div className="flex flex-wrap gap-1.5">
        {CLAIM_STATUSES.map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => setStatus(st.id)}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
              status === st.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
            }`}
          >
            {st.label}
          </button>
        ))}
      </div>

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
            Perito / Ajustador asignado
          </label>
          <input
            type="text"
            value={adjusterName}
            onChange={(e) => setAdjusterName(e.target.value)}
            placeholder="Nombre del perito"
            className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            WhatsApp del perito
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
            Avalúo aprobado (USD)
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
          <span className="text-xs text-slate-500">Factura a {insurerName}</span>
          <span className="text-xl font-mono font-bold text-emerald-700 tabular-nums mt-0.5">
            {formatUsd(insurerPays)}
          </span>
        </div>
      </div>

      {/* Selector táctil de paneles afectados */}
      <div>
        <p className="text-xs font-semibold text-slate-700 mb-2">
          Paneles y piezas afectadas ({affectedPanels.length} seleccionados)
        </p>
        <div className="flex flex-wrap gap-1.5">
          {BODY_PANELS.map((panel) => {
            const active = affectedPanels.includes(panel);
            return (
              <button
                key={panel}
                type="button"
                onClick={() => togglePanel(panel)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  active
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                {panel}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Observaciones del peritaje / orden de reparación
        </label>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Ej. Aprobada sustitución de clip de bumper y difuminado..."
          className="w-full p-3 rounded-lg border border-slate-300 text-sm"
        />
      </div>

      <div className="flex items-center justify-end gap-3">
        {saved && (
          <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
            <Check className="w-4 h-4" />
            Siniestro actualizado
          </span>
        )}
        <button
          type="submit"
          className="min-h-[44px] px-5 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
        >
          Guardar expediente de aseguradora
        </button>
      </div>
    </form>
  );
};