'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, UserCheck, UserPlus, UserX, Users, X } from 'lucide-react';

export type WorkshopRole = 'WORKSHOP_OWNER' | 'WORKSHOP_ADVISOR' | 'WORKSHOP_TECHNICIAN';

interface TeamMember {
  id: string;
  fullName: string;
  email: string;
  role: WorkshopRole;
  isActive: boolean;
  createdAt?: string;
}

interface TeamRolesModalProps {
  isOpen: boolean;
  currentUserId: string;
  workshopName: string;
  onClose: () => void;
}

const ROLE_LABELS: Record<WorkshopRole, string> = {
  WORKSHOP_OWNER: 'Dueño',
  WORKSHOP_ADVISOR: 'Asesor',
  WORKSHOP_TECHNICIAN: 'Técnico',
};

const ROLE_BADGE_CLASSES: Record<WorkshopRole, string> = {
  WORKSHOP_OWNER: 'bg-slate-900 text-white',
  WORKSHOP_ADVISOR: 'bg-blue-50 text-blue-800 border border-blue-200',
  WORKSHOP_TECHNICIAN: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
};

export const TeamRolesModal: React.FC<TeamRolesModalProps> = ({
  isOpen,
  currentUserId,
  workshopName,
  onClose,
}) => {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<WorkshopRole>('WORKSHOP_TECHNICIAN');

  const fetchMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/team', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as {
        members?: TeamMember[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo cargar el equipo del taller.');
      }
      setMembers(data.members ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al consultar equipo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const load = async () => {
      if (cancelled) return;
      await fetchMembers();
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, fetchMembers]);

  if (!isOpen) return null;

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/auth/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          role,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        member?: TeamMember;
        error?: string;
      };
      if (!res.ok || !data.member) {
        throw new Error(data.error || 'No se pudo registrar el integrante.');
      }
      setMembers((prev) => [data.member!, ...prev]);
      setFullName('');
      setEmail('');
      setPassword('');
      setRole('WORKSHOP_TECHNICIAN');
      setNotice(`Cuenta creada para ${data.member.fullName} (${ROLE_LABELS[data.member.role]}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear integrante.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateMember = async (
    memberId: string,
    payload: { role?: WorkshopRole; isActive?: boolean }
  ) => {
    setUpdatingId(memberId);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/auth/team', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, ...payload }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        member?: TeamMember;
        error?: string;
      };
      if (!res.ok || !data.member) {
        throw new Error(data.error || 'No se pudo actualizar el integrante.');
      }
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, ...data.member } : m))
      );
      setNotice(`Permisos actualizados para ${data.member.fullName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al actualizar integrante.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Equipo y roles del taller"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <Users className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-950">Equipo y Roles del Taller</h2>
              <p className="text-xs text-slate-500">{workshopName} · Control de acceso por capas</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
            aria-label="Cerrar gestión de equipo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
              <p className="font-bold text-slate-950 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-900" />
                Dueño
              </p>
              <p className="text-slate-600 mt-1">
                Acceso total: Capa 3 (márgenes y costos), facturación, equipo y configuración.
              </p>
            </div>
            <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/50">
              <p className="font-bold text-blue-950">Asesor</p>
              <p className="text-slate-600 mt-1">
                Recepción, presupuestos, cobros, inventario, subórdenes y RFQ. Sin ver Capa 3.
              </p>
            </div>
            <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50">
              <p className="font-bold text-emerald-950">Técnico</p>
              <p className="text-slate-600 mt-1">
                Solo Capa 1 técnica (checklist, diagnóstico, OBD2, fotos) y stock sin costos.
              </p>
            </div>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
              {error}
            </div>
          )}
          {notice && (
            <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              {notice}
            </div>
          )}

          <form
            onSubmit={handleCreateMember}
            className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <UserPlus className="w-4 h-4 text-blue-700" />
              Agregar integrante al taller
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Nombre completo *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ej. Luis Paredes"
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Correo electrónico *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tecnico@taller.ec"
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Contraseña inicial * (mín. 8)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Rol operativo *
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as WorkshopRole)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 bg-white text-sm font-medium"
                >
                  <option value="WORKSHOP_TECHNICIAN">Técnico (solo Capa 1)</option>
                  <option value="WORKSHOP_ADVISOR">Asesor (sin Capa 3)</option>
                  <option value="WORKSHOP_OWNER">Dueño (acceso total)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-4 rounded-lg bg-slate-950 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60 flex items-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {saving ? 'Creando cuenta...' : 'Crear integrante'}
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Integrantes registrados ({members.length})
            </h3>
            {loading ? (
              <p className="text-xs text-slate-500 py-4 text-center">Cargando equipo...</p>
            ) : members.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Aún no hay otros integrantes registrados.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {members.map((member) => {
                  const isSelf = member.id === currentUserId;
                  const isBusy = updatingId === member.id;
                  return (
                    <div
                      key={member.id}
                      className={`p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                        member.isActive ? 'bg-white' : 'bg-slate-50 opacity-75'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-slate-950 truncate">
                            {member.fullName}
                          </p>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${ROLE_BADGE_CLASSES[member.role]}`}
                          >
                            {ROLE_LABELS[member.role]}
                          </span>
                          {isSelf && (
                            <span className="text-[11px] font-semibold text-slate-500">(Tú)</span>
                          )}
                          {!member.isActive && (
                            <span className="text-[11px] font-semibold text-red-700">
                              Desactivado
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate">{member.email}</p>
                      </div>

                      {!isSelf && (
                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Cambiar rol de ${member.fullName}`}
                            value={member.role}
                            disabled={isBusy}
                            onChange={(e) =>
                              void handleUpdateMember(member.id, {
                                role: e.target.value as WorkshopRole,
                              })
                            }
                            className="min-h-[36px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                          >
                            <option value="WORKSHOP_TECHNICIAN">Técnico</option>
                            <option value="WORKSHOP_ADVISOR">Asesor</option>
                            <option value="WORKSHOP_OWNER">Dueño</option>
                          </select>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleUpdateMember(member.id, { isActive: !member.isActive })
                            }
                            className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border flex items-center gap-1 ${
                              member.isActive
                                ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {member.isActive ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                Desactivar
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                Reactivar
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};