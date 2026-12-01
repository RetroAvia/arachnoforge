import React, { useEffect, useMemo, useState } from 'react';
import Modal from './Modal.jsx';
import { Icon } from './Icons.jsx';
import { useArachnoForge } from '../context/ArachnoForgeContext.jsx';
import { buildAcademicDossier, parseIntelligencePatch } from '../utils/dossierPatch.js';
import { callGeminiByok, getGeminiByokKey, getGeminiByokModel, hasGeminiByokKey } from '../services/geminiByokClient.js';
import { goTo, ROUTES } from '../hooks/useArachnoForgeRouter.js';
import { todayDateOnlyKey } from '../utils/dateUtils.js';
import { BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST, BTN_SM, BADGE, INPUT_SM, LABEL } from '../utils/designSystem.js';

function downloadDossierMd(text, dateKey) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `arachnoforge-dossier-${dateKey}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * V45 — K.A.R.E.N. Intelligence Bridge:
 *   Layer 1 (100% Free, Zero API): Esporta Dossier -> Incolla su Claude/ChatGPT/Gemini -> Incolla & Applica Patch.
 *   Layer 2 (BYOK opzionale): 1-click verso Gemini Flash Free Tier con la chiave locale dell'utente.
 */
export default function IntelligenceBridgeModal({ open, onClose }) {
  const { state, actions, derived, pushToast } = useArachnoForge();
  const todayKey = todayDateOnlyKey();
  const [step, setStep] = useState('export'); // export | patch
  const [goalNote, setGoalNote] = useState('');
  const [rawPatch, setRawPatch] = useState('');
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiError, setGeminiError] = useState('');
  const [byokConfigured, setByokConfigured] = useState(() => hasGeminiByokKey());
  const [byokModelUsed, setByokModelUsed] = useState('');

  useEffect(() => {
    if (!open) return;
    setStep('export');
    setRawPatch('');
    setSelectedIds(new Set());
    setGeminiLoading(false);
    setGeminiError('');
    setByokConfigured(hasGeminiByokKey());
    setByokModelUsed('');
  }, [open]);

  const dossier = useMemo(
    () => (open ? buildAcademicDossier(state, derived, { todayKey, goalNote }) : ''),
    [open, state, derived, todayKey, goalNote]
  );

  const parsed = useMemo(
    () => (rawPatch.trim() ? parseIntelligencePatch(rawPatch, state, { todayKey }) : null),
    [rawPatch, state, todayKey]
  );

  useEffect(() => {
    if (parsed && parsed.valid) {
      setSelectedIds(new Set(parsed.operations.map((o) => o.id)));
    } else {
      setSelectedIds(new Set());
    }
  }, [parsed]);

  const activeMaterieCount = useMemo(
    () => (Array.isArray(state.materie) ? state.materie : []).filter((m) => m && !m.examPassed).length,
    [state.materie]
  );

  const handleCopyDossier = async () => {
    try {
      await navigator.clipboard.writeText(dossier);
      pushToast('Dossier copiato negli appunti: incollalo su Claude, ChatGPT o Gemini.', 'success');
      setStep('patch');
    } catch {
      pushToast('Copia automatica bloccata dal browser: scarica il file .md qui sotto.', 'warning');
    }
  };

  const handleAnalyzeByok = async () => {
    const key = getGeminiByokKey();
    if (!key) {
      setGeminiError('Configura prima la tua chiave API Gemini in Karen OS Settings.');
      return;
    }
    setGeminiLoading(true);
    setGeminiError('');
    try {
      const { text, model } = await callGeminiByok({ apiKey: key, prompt: dossier, model: getGeminiByokModel() });
      setRawPatch(text);
      setByokModelUsed(model || '');
      setStep('patch');
      pushToast('Analisi Gemini completata: controlla le proposte prima di applicare.', 'success');
    } catch (err) {
      setGeminiError(err?.message || 'Errore durante la chiamata a Gemini.');
    } finally {
      setGeminiLoading(false);
    }
  };

  const toggleOp = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedOps = useMemo(
    () => (parsed?.valid ? parsed.operations.filter((o) => selectedIds.has(o.id)) : []),
    [parsed, selectedIds]
  );

  const handleApply = () => {
    if (selectedOps.length === 0) return;
    actions.applyIntelligencePatch(selectedOps, parsed?.summary || '');
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="K.A.R.E.N. Intelligence Bridge" maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="ds-segmented w-full !grid grid-cols-2 gap-1" role="tablist" aria-label="Fasi Intelligence Bridge">
          <button
            type="button"
            role="tab"
            aria-selected={step === 'export'}
            aria-pressed={step === 'export'}
            onClick={() => setStep('export')}
            className="justify-center"
          >
            <Icon name="upload" className="w-3.5 h-3.5" />
            1. Esporta / Analizza Dossier
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={step === 'patch'}
            aria-pressed={step === 'patch'}
            onClick={() => setStep('patch')}
            className="justify-center"
          >
            <Icon name="download" className="w-3.5 h-3.5" />
            2. Revisiona & Applica Patch
            {parsed?.valid && parsed.operations.length > 0 && (
              <span className={`${BADGE.cyan} !text-[10px] !py-0 !px-1.5`}>{parsed.operations.length}</span>
            )}
          </button>
        </div>

        {step === 'export' ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-300 leading-relaxed">
              Genera il Dossier Accademico completo (Zero dati personali, {activeMaterieCount} materie attive) da dare in pasto a{' '}
              <span className="text-white font-medium">Claude, ChatGPT o Gemini</span>, oppure avvia l’analisi diretta con la tua chiave Gemini gratuita (BYOK).
            </p>

            <div>
              <label htmlFor="af-bridge-goal" className={LABEL}>Richiesta o obiettivo specifico (facoltativo)</label>
              <input
                id="af-bridge-goal"
                type="text"
                value={goalNote}
                onChange={(e) => setGoalNote(e.target.value)}
                maxLength={240}
                placeholder="Es. Ho due esami vicini a luglio: dove ricalibrare ore o esercizi?"
                className={INPUT_SM}
              />
            </div>

            {geminiError && (
              <p role="alert" className="text-xs text-primary rounded-xl border border-primary/35 bg-primary/[0.07] px-3.5 py-2.5">
                {geminiError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {byokConfigured ? (
                <button type="button" onClick={handleAnalyzeByok} disabled={geminiLoading} className={BTN_PRIMARY}>
                  <Icon name={geminiLoading ? 'refresh' : 'sparkles'} className={`w-4 h-4 ${geminiLoading ? 'animate-spin' : ''}`} />
                  {geminiLoading ? 'Analisi Gemini in corso…' : 'Analizza ora con Gemini (BYOK)'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    goTo(ROUTES.CORE_CONFIG);
                  }}
                  className={`${BTN_GHOST} ${BTN_SM}`}
                >
                  <Icon name="chip" className="w-3.5 h-3.5 text-secondary" />
                  Configura chiave Gemini gratuita (BYOK)
                </button>
              )}
              <button type="button" onClick={handleCopyDossier} className={byokConfigured ? BTN_SECONDARY : BTN_PRIMARY}>
                <Icon name="copy" className="w-4 h-4" />
                Copia Dossier + Prompt
              </button>
              <button type="button" onClick={() => downloadDossierMd(dossier, todayKey)} className={BTN_GHOST}>
                <Icon name="download" className="w-4 h-4" />
                Scarica .md
              </button>
            </div>

            <details className="ds-well p-3">
              <summary className="text-xs font-medium text-slate-400 cursor-pointer select-none hover:text-slate-200">
                Anteprima Dossier generato ({dossier.length.toLocaleString('it-IT')} caratteri)
              </summary>
              <pre className="mt-2.5 max-h-56 overflow-y-auto af-scroll text-[11px] text-slate-400 font-mono whitespace-pre-wrap break-words leading-relaxed">
                {dossier}
              </pre>
            </details>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label htmlFor="af-bridge-patch" className={LABEL}>Risposta JSON dell’IA</label>
              <textarea
                id="af-bridge-patch"
                rows={6}
                spellCheck={false}
                value={rawPatch}
                onChange={(e) => {
                  setRawPatch(e.target.value);
                  setByokModelUsed('');
                }}
                placeholder='Incolla qui il blocco JSON restituito dall’IA ({"schema": "arachnoforge-patch-v1", "summary": "...", "operations": [...]})'
                className="ds-input font-mono !text-xs resize-y min-h-[8rem]"
              />
            </div>

            {parsed && !parsed.valid && (
              <p role="alert" className="text-xs text-primary rounded-xl border border-primary/35 bg-primary/[0.07] px-3.5 py-2.5">
                {parsed.error}
              </p>
            )}

            {parsed && parsed.valid && (
              <div className="space-y-3">
                {(parsed.summary || parsed.insights.length > 0) && (
                  <div className="ds-well p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="ds-eyebrow flex items-center gap-1.5 text-secondary">
                        <Icon name="sparkles" className="w-3.5 h-3.5" />
                        Diagnosi strategica
                      </p>
                      {byokModelUsed && (
                        <span className={`${BADGE.blue} !text-[10px] !py-0 !px-1.5 ds-num`}>
                          {byokModelUsed}
                          {byokModelUsed !== getGeminiByokModel() ? ' (fallback)' : ''}
                        </span>
                      )}
                    </div>
                    {parsed.summary && <p className="text-sm text-slate-200 leading-relaxed">{parsed.summary}</p>}
                    {parsed.insights.length > 0 && (
                      <ul className="list-disc pl-4 space-y-1 text-xs text-slate-400">
                        {parsed.insights.map((ins, i) => (
                          <li key={i}>{ins}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {parsed.rejected.length > 0 && (
                  <div className="rounded-xl border border-accent/35 bg-accent/[0.06] px-3.5 py-2.5 text-xs text-accent space-y-1">
                    <p className="font-semibold">Elementi bloccati per sicurezza ({parsed.rejected.length}):</p>
                    <ul className="list-disc pl-4 space-y-0.5 text-slate-300">
                      {parsed.rejected.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {parsed.operations.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">
                    Nessuna modifica concreta proposta (o valori già allineati allo stato corrente).
                  </p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto af-scroll pr-1">
                    {parsed.operations.map((op) => {
                      const checked = selectedIds.has(op.id);
                      return (
                        <label
                          key={op.id}
                          className={`block rounded-xl border p-3 cursor-pointer transition-colors ${
                            checked ? 'border-secondary/45 bg-secondary/[0.06]' : 'border-line bg-surface/60 opacity-65'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleOp(op.id)}
                              className="mt-1 accent-[rgb(var(--af-refuel-rgb))]"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-sm font-semibold text-white">{op.label}</span>
                                <span className="text-[11px] text-slate-400">{op.targetLabel}</span>
                              </div>
                              <div className="space-y-0.5">
                                {op.changes.map((c) => (
                                  <p key={c.field} className="text-xs text-slate-300 ds-num">
                                    <span className="text-slate-500">{c.label}:</span>{' '}
                                    <span className="line-through text-slate-500">{String(c.before)}</span> →{' '}
                                    <span className="font-semibold text-emerald-300">{String(c.after)}</span>
                                  </p>
                                ))}
                              </div>
                              {op.reason && <p className="text-[11px] text-slate-400 italic">{op.reason}</p>}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
              <span className="text-[11px] text-slate-500">
                Snapshot automatico pre-patch + Annulla disponibile dopo l’applicazione.
              </span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={onClose} className={BTN_GHOST}>Annulla</button>
                <button
                  type="button"
                  disabled={selectedOps.length === 0}
                  onClick={handleApply}
                  className={BTN_PRIMARY}
                >
                  <Icon name="check" className="w-4 h-4" />
                  Applica {selectedOps.length > 0 ? `${selectedOps.length} ` : ''}modifiche
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
