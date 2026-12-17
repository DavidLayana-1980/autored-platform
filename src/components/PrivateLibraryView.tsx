'use client';

import React, { useState } from 'react';
import { BookOpen, Lock, Plus, Search } from 'lucide-react';
import { PrivateLibraryDoc } from '@/types/autored';

interface PrivateLibraryViewProps {
  workshopName: string;
  docs: PrivateLibraryDoc[];
  onAddDoc: (doc: PrivateLibraryDoc) => void;
}

export const PrivateLibraryView: React.FC<PrivateLibraryViewProps> = ({
  workshopName,
  docs,
  onAddDoc,
}) => {
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState('');
  const [vehicleTag, setVehicleTag] = useState('');
  const [category, setCategory] = useState<PrivateLibraryDoc['category']>('Pinout');
  const [notes, setNotes] = useState('');

  const filtered = docs.filter(
    (d) =>
      d.title.toLowerCase().includes(query.toLowerCase()) ||
      d.vehicleTag.toLowerCase().includes(query.toLowerCase()) ||
      d.notes.toLowerCase().includes(query.toLowerCase())
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !vehicleTag.trim()) return;
    onAddDoc({
      id: `lib-${Date.now()}`,
      title: title.trim(),
      vehicleTag: vehicleTag.trim(),
      category,
      notes: notes.trim(),
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    setTitle('');
    setVehicleTag('');
    setNotes('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Biblioteca Técnica Privada</h1>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              Espacio exclusivo de {workshopName} · Fuera del core público
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar modelo, motor o torque..."
              className="w-full min-h-[42px] pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No hay apuntes técnicos que coincidan con &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((doc) => (
              <div key={doc.id} className="p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-blue-800">{doc.vehicleTag}</span>
                  <span>
                    {doc.category} · {doc.updatedAt}
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-900">{doc.title}</p>
                <p className="text-xs text-slate-600 font-mono leading-relaxed">{doc.notes}</p>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="lg:col-span-5">
        <form
          onSubmit={handleCreate}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-700" />
            <h2 className="text-base font-bold text-slate-900">Guardar Ficha Técnica Propia</h2>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Modelo / Motor
            </label>
            <input
              type="text"
              value={vehicleTag}
              onChange={(e) => setVehicleTag(e.target.value)}
              placeholder="Ej. Chery Tiggo 4 1.5T / Hino 300"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Título</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Secuencia torque culata o pinout sensor CKP"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Categoría</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as PrivateLibraryDoc['category'])}
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="Pinout">Pinout</option>
              <option value="Torques">Torques</option>
              <option value="Diagrama Eléctrico">Diagrama Eléctrico</option>
              <option value="Procedimiento">Procedimiento</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Especificaciones / apuntes del taller
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Valores de torque, pines, resistencias o notas de desarme..."
              className="w-full p-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            className="w-full min-h-[46px] rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Guardar en biblioteca privada
          </button>
        </form>
      </div>
    </div>
  );
};