'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Check, Mic, MicOff, Sparkles } from 'lucide-react';

interface VoiceDiagnosisPanelProps {
  currentDiagnosis: string;
  currentDtcCodes: string[];
  onApplyDiagnosis: (diagnosisText: string, dtcCodes: string[]) => void;
}

interface ParsedVoiceOutput {
  dtcCodes: string[];
  detectedSystems: string[];
  severityHint: 'URGENTE' | 'PRONTO' | 'NORMAL';
}

const SYSTEM_KEYWORDS: Array<{ system: string; regex: RegExp }> = [
  { system: 'Frenos', regex: /\b(freno|frenos|pastilla|pastillas|disco|discos|zapata|caliper)\b/i },
  { system: 'Inyección / Motor', regex: /\b(inyector|inyectores|humo|motor|buj[ií]a|distribuci[oó]n|culata|aceite|turbo)\b/i },
  { system: 'Suspensión', regex: /\b(amortiguador|r[oó]tula|terminal|meseta|suspensi[oó]n|buje)\b/i },
  { system: 'Eléctrico / ECU', regex: /\b(bater[ií]a|alternador|ecu|sensor|escaneo|check engine|arranque)\b/i },
  { system: 'Transmisión', regex: /\b(embrague|caja|transmisi[oó]n|diferencial|card[aá]n)\b/i },
  { system: 'Aire Acondicionado', regex: /\b(aire acondicionado|compresor|gas|evaporador)\b/i },
];

function parseWorkshopVoiceText(text: string): ParsedVoiceOutput {
  const dtcMatches = text.toUpperCase().match(/\b[PBCU][0-9]{4}\b/g) ?? [];
  const dtcCodes = Array.from(new Set(dtcMatches));

  const detectedSystems = SYSTEM_KEYWORDS.filter((k) => k.regex.test(text)).map((k) => k.system);

  const urgentRegex = /\b(urgente|roto|fuga grave|cristalizado|trabado|sin freno|peligro|al 10%|bajo m[ií]nimo)\b/i;
  const soonRegex = /\b(pronto|desgaste medio|pr[oó]ximo cambio|preventivo|sugerido)\b/i;

  const severityHint = urgentRegex.test(text)
    ? 'URGENTE'
    : soonRegex.test(text)
      ? 'PRONTO'
      : 'NORMAL';

  return { dtcCodes, detectedSystems, severityHint };
}

const SAMPLE_DICTATION =
  'Escaneo muestra códigos P0202 y P0204 en inyectores diésel con humo negro en subida. Pastillas delanteras al 10% con disco cristalizado, cambio urgente.';

export const VoiceDiagnosisPanel: React.FC<VoiceDiagnosisPanelProps> = ({
  currentDiagnosis,
  currentDtcCodes,
  onApplyDiagnosis,
}) => {
  const [transcript, setTranscript] = useState(currentDiagnosis);
  const [listening, setListening] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const parsed = useMemo(() => parseWorkshopVoiceText(transcript), [transcript]);
  const mergedDtcCodes = useMemo(
    () => Array.from(new Set([...currentDtcCodes, ...parsed.dtcCodes])),
    [currentDtcCodes, parsed.dtcCodes]
  );

  const toggleRecording = () => {
    const SpeechRecognitionCtor =
      (window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      }).SpeechRecognition ||
      (window as unknown as {
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      }).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setStatusMsg(
        'Tu navegador no soporta dictado directo. Usa "Probar ejemplo de voz" o escribe el diagnóstico.'
      );
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'es-EC';
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onstart = () => {
      setListening(true);
      setStatusMsg('Grabando diagnóstico en español (Ecuador)... habla con naturalidad.');
    };
    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      const lastIdx = (event.results?.length ?? 1) - 1;
      const chunk = event.results?.[lastIdx]?.[0]?.transcript ?? '';
      if (chunk) {
        setTranscript((prev) => (prev ? `${prev.trim()} ${chunk.trim()}` : chunk.trim()));
      }
    };
    recognition.onerror = () => {
      setStatusMsg('No se pudo activar el micrófono. Verifica los permisos del navegador.');
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const handleApply = () => {
    onApplyDiagnosis(transcript.trim(), mergedDtcCodes);
    setApplied(true);
    window.setTimeout(() => setApplied(false), 2000);
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-slate-900">
            Dictado de Diagnóstico por Voz (manos ocupadas)
          </p>
          <p className="text-[11px] text-slate-500">
            Detecta automáticamente códigos OBD2 (ej. P0202) y sistemas afectados.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTranscript(SAMPLE_DICTATION)}
            className="min-h-[38px] px-3 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-700" />
            Probar ejemplo
          </button>
          <button
            type="button"
            onClick={toggleRecording}
            className={`min-h-[38px] px-3.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              listening
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-blue-700 text-white hover:bg-blue-800'
            }`}
          >
            {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            {listening ? 'Detener dictado' : 'Dictar diagnóstico'}
          </button>
        </div>
      </div>

      <textarea
        rows={3}
        value={transcript}
        onChange={(e) => setTranscript(e.target.value)}
        placeholder="Presiona 'Dictar diagnóstico' y describe fallas, códigos OBD2 y piezas desgastadas..."
        className="w-full p-3 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:border-blue-600"
      />

      {statusMsg && <p className="text-xs text-slate-600">{statusMsg}</p>}

      {/* Extracción estructurada en tiempo real */}
      {(parsed.dtcCodes.length > 0 || parsed.detectedSystems.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {parsed.dtcCodes.length > 0 && (
              <span>
                DTC detectados:{' '}
                <strong className="font-mono text-red-700">{parsed.dtcCodes.join(', ')}</strong>
              </span>
            )}
            {parsed.detectedSystems.length > 0 && (
              <>
                {parsed.dtcCodes.length > 0 && <span aria-hidden="true">·</span>}
                <span>
                  Sistemas: <strong className="text-slate-900">{parsed.detectedSystems.join(', ')}</strong>
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span
              className={
                parsed.severityHint === 'URGENTE'
                  ? 'text-red-700 font-semibold'
                  : parsed.severityHint === 'PRONTO'
                    ? 'text-amber-700 font-semibold'
                    : 'text-emerald-700 font-semibold'
              }
            >
              Prioridad: {parsed.severityHint}
            </span>
          </div>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleApply}
          className="min-h-[40px] px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 flex items-center gap-1.5"
        >
          {applied && <Check className="w-4 h-4 text-emerald-400" />}
          {applied ? 'Diagnóstico guardado en Capa Técnica' : 'Aplicar al diagnóstico de la orden'}
        </button>
      </div>
    </div>
  );
};

interface SpeechRecognitionEventLike {
  results?: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}