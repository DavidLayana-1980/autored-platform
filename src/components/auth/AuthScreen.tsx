'use client';

import React, { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Building2, Car, Lock, ShieldCheck, UserPlus, Wrench } from 'lucide-react';

type AuthMode = 'LOGIN' | 'REGISTER';
type AccountType = 'WORKSHOP' | 'GARAGE';

export const AuthScreen: React.FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get('next');
  const inviteParam = searchParams.get('invite');
  const invitedName = searchParams.get('name') ?? '';

  const [mode, setMode] = useState<AuthMode>(inviteParam ? 'REGISTER' : 'LOGIN');
  const [accountType, setAccountType] = useState<AccountType>(
    nextParam?.startsWith('/garage') ? 'GARAGE' : 'WORKSHOP'
  );

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [city, setCity] = useState('Quito');
  const [workshopName, setWorkshopName] = useState(invitedName);
  const [ruc, setRuc] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const endpoint = mode === 'LOGIN' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'LOGIN'
          ? { email, password }
          : {
              accountType,
              fullName,
              email,
              password,
              whatsappPhone,
              city,
              workshopName: accountType === 'WORKSHOP' ? workshopName : undefined,
              ruc: accountType === 'WORKSHOP' ? ruc : undefined,
              claimPilotWorkspace: false,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        user?: { role: string };
      };

      if (!res.ok || !data.user) {
        throw new Error(data.error || 'No se pudo completar el acceso.');
      }

      const defaultTarget = data.user.role === 'GARAGE_OWNER' ? '/garage' : '/';
      const safeNext =
        nextParam &&
        nextParam.startsWith('/') &&
        !nextParam.startsWith('//') &&
        !nextParam.startsWith('/\\')
          ? nextParam
          : defaultTarget;

      // Evita redirigir a un área de otro rol
      if (data.user.role === 'GARAGE_OWNER' && !safeNext.startsWith('/garage')) {
        router.push('/garage');
      } else if (data.user.role !== 'GARAGE_OWNER' && safeNext.startsWith('/garage')) {
        router.push('/');
      } else {
        router.push(safeNext);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de autenticación.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 space-y-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-blue-700 font-bold text-sm">
            <ShieldCheck className="w-5 h-5" />
            <span>AutoRed Ecuador</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-950 tracking-tight">
            {mode === 'LOGIN' ? 'Iniciar sesión' : 'Crear tu cuenta'}
          </h1>
          <p className="text-xs text-slate-600">
            {inviteParam === 'supplier'
              ? 'Activa gratis tu perfil de almacén para recibir cotizaciones ordenadas.'
              : inviteParam === 'specialist'
                ? 'Activa gratis tu perfil de taller especialista para recibir derivaciones.'
                : 'Acceso seguro con separación estricta entre talleres (B2B) y propietarios (B2C).'}
          </p>
        </div>

        {/* Selector Login / Registro */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('LOGIN');
              setError(null);
            }}
            className={`min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
              mode === 'LOGIN' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            Entrar
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('REGISTER');
              setError(null);
            }}
            className={`min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
              mode === 'REGISTER' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            Crear cuenta
          </button>
        </div>

        {mode === 'REGISTER' && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAccountType('WORKSHOP')}
              className={`p-3 rounded-xl border text-left transition-colors ${
                accountType === 'WORKSHOP'
                  ? 'border-blue-700 bg-blue-50/60 text-slate-950'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Wrench className="w-4 h-4 text-blue-700 mb-1" />
              <p className="text-xs font-bold">AutoRed Talleres</p>
              <p className="text-[11px] text-slate-500">Dueño de taller / B2B</p>
            </button>
            <button
              type="button"
              onClick={() => setAccountType('GARAGE')}
              className={`p-3 rounded-xl border text-left transition-colors ${
                accountType === 'GARAGE'
                  ? 'border-blue-700 bg-blue-50/60 text-slate-950'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Car className="w-4 h-4 text-blue-700 mb-1" />
              <p className="text-xs font-bold">AutoRed Garage</p>
              <p className="text-[11px] text-slate-500">Dueño de vehículo / B2C</p>
            </button>
          </div>
        )}

        {error && (
          <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'REGISTER' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nombre completo *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej. Nombre y apellido"
                className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Correo electrónico *
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              maxLength={180}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="correo@ejemplo.ec"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Contraseña * {mode === 'REGISTER' && <span className="text-slate-400">(mín. 8)</span>}
            </label>
            <input
              type="password"
              required
              minLength={mode === 'REGISTER' ? 8 : 1}
              maxLength={128}
              autoComplete={mode === 'LOGIN' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          {mode === 'REGISTER' && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    WhatsApp
                  </label>
                  <input
                    type="tel"
                    maxLength={20}
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder="0991234567"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ciudad</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Quito"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              {accountType === 'WORKSHOP' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nombre del taller
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={workshopName}
                      onChange={(e) => setWorkshopName(e.target.value)}
                      placeholder="Ej. Nombre comercial de tu taller"
                      className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      RUC (opcional)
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
                </div>
              )}
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-xl bg-slate-950 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {accountType === 'WORKSHOP' && mode === 'REGISTER' ? (
              <Building2 className="w-4 h-4" />
            ) : (
              <Lock className="w-4 h-4" />
            )}
            {submitting
              ? 'Verificando...'
              : mode === 'LOGIN'
                ? 'Ingresar a AutoRed'
                : 'Crear cuenta y entrar'}
          </button>
        </form>
      </div>
    </div>
  );
};