import React, { useEffect, useMemo, useState } from 'react';
import Modal from './Modal.jsx';
import { Icon } from './Icons.jsx';
import { useArachnoForge } from '../context/ArachnoForgeContext.jsx';
import { buildAiEnrichPrompt, nodeMissingEnrichFields, parseAiEnrichResponse } from '../utils/aiEnrichNodes.js';
import { treeOrder } from '../utils/aiNotes.js';
import { callGeminiByok, getGeminiByokKey, getGeminiByokModel, hasGeminiByokKey } from '../services/geminiByokClient.js';
import { formatoMeta } from '../utils/appelli.js';
import { BADGE, BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, BTN_SM, LABEL } from '../utils/designSystem.js';

/**
 * V45 — Arricchimento argomenti esistenti con l'IA:
 * compila `eserciziMinimi`, `oreStimate`, `difficulty`, `obiettivo` e `pagineAppuntiPreviste`
 * su nodi già presenti nel Web-Matrix senza toccare avanzamento o appunti.
 */
export default function AiEnrichNodesModal({ open, onClose, materia }) {
  const { actions, pushToast } = useArachnoForge();
  const sfide = useMemo(() => (Array.isArray(materia?.sfide) ? materia.sfide.filter(Boolean) : []), [materia]);
  const albero = useMemo(() => treeOrder(sfide), [sfide]);
  const formato = useMemo(() => (materia ? formatoMeta(materia) : null), [materia]);
  const haScritto = formato ? !!formato.haScritto : true;

  const [tab, setTab] = useState('prompt'); // prompt | preview
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [onlyMissing, setOnlyMissing] = useState(true);
  const [rawJson, setRawJson] = useState('');
  const [checkedApply, setCheckedApply] = useState(() => new Set());
  const [byokConfigured, setByokConfigured] = useState(() => hasGeminiByokKey());
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiError, setGeminiError] = useState('');
  const [byokModelUsed, setByokModelUsed] = useState('');
  const wasOpenRef = React.useRef(false);
  const prevMateriaIdRef = React.useRef(null);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    const matId = materia?.id || null;
    if (wasOpenRef.current && prevMateriaIdRef.current === matId) return;
    wasOpenRef.current = true;
    prevMateriaIdRef.current = matId;

    setTab('prompt');
    setOnlyMissing(true);
    setRawJson('');
    setGeminiLoading(false);
    setGeminiError('');
    setByokConfigured(hasGeminiByokKey());
    setByokModelUsed('');
    const missingIds = albero
      .filter(({ sfida }) => nodeMissingEnrichFields(sfida, { haScritto }).length > 0)
      .slice(0, 25)
      .map(({ sfida }) => sfida.id);
    setSelectedIds(new Set(missingIds.length > 0 ? missingIds : albero.slice(0, 20).map(({ sfida }) => sfida.id)));
  }, [open, materia?.id, albero, haScritto]);

  const selectedSfide = useMemo(
    () => albero.filter(({ sfida }) => selectedIds.has(sfida.id)).map(({ sfida }) => sfida),
    [albero, selectedIds]
  );

  const prompt = useMemo(
    () => (selectedSfide.length > 0 ? buildAiEnrichPrompt({ materia, sfide: selectedSfide, onlyMissing, formato }) : ''),
    [materia, selectedSfide, onlyMissing, formato]
  );

  const parsed = useMemo(
    () => (rawJson.trim() ? parseAiEnrichResponse(rawJson, sfide, { onlyMissing }) : null),
    [rawJson, sfide, onlyMissing]
  );

  useEffect(() => {
    if (parsed?.valid) setCheckedApply(new Set(parsed.items.map((it) => it.sfidaId)));
    else setCheckedApply(new Set());
  }, [parsed]);

  const selectPreset = (kind) => {
    if (kind === 'none') {
      setSelectedIds(new Set());
      return;
    }
    if (kind === 'all') {
      setSelectedIds(new Set(albero.map(({ sfida }) => sfida.id)));
      return;
    }
    if (kind === 'no_ex') {
      setSelectedIds(new Set(albero.filter(({ sfida }) => !(Number(sfida.eserciziMinimi) > 0)).map(({ sfida }) => sfida.id)));
      return;
    }
    setSelectedIds(new Set(albero.filter(({ sfida }) => nodeMissingEnrichFields(sfida, { haScritto }).length > 0).map(({ sfida }) => sfida.id)));
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopyPrompt = async () => {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      pushToast('Prompt copiato: incollalo su Claude, ChatGPT o Gemini (anche col syllabus/dispense).', 'success');
      setTab('preview');
    } catch {
      pushToast('Copia automatica bloccata: copia il prompt dall’anteprima.', 'warning');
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
      const { text, model } = await callGeminiByok({ apiKey: key, prompt, model: getGeminiByokModel() });
      setRawJson(text);
      setByokModelUsed(model || '');
      setTab('preview');
      pushToast('Stima Gemini completata: controlla le proposte prima di applicare.', 'success');
    } catch (err) {
      setGeminiError(err?.message || 'Errore durante la chiamata a Gemini.');
    } finally {
      setGeminiLoading(false);
    }
  };

  const itemsToApply = useMemo(
    () => (parsed?.valid ? parsed.items.filter((it) => checkedApply.has(it.sfidaId)) : []),
    [parsed, checkedApply]
  );

  const handleApply = () => {
    if (!materia || itemsToApply.length === 0) return;
    actions.applyAiEnrichNodes(materia.id, itemsToApply);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={`Arricchisci argomenti con l’IA${materia ? ` · ${materia.nome}` : ''}`} maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="ds-segmented w-full !grid grid-cols-2 gap-1" role="tablist" aria-label="Fasi arricchimento IA">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'prompt'}
            aria-pressed={tab === 'prompt'}
            onClick={() => setTab('prompt')}
            className="justify-center"
          >
            1. Scegli nodi & Prompt
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'preview'}
            aria-pressed={tab === 'preview'}
            onClick={() => setTab('preview')}
            className="justify-center"
          >
            2. Anteprima & Applica
            {parsed?.valid && parsed.items.length > 0 && (
              <span className={`${BADGE.cyan} !text-[10px] !py-0 !px-1.5`}>{parsed.items.length}</span>
            )}
          </button>
        </div>

        {tab === 'prompt' ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-300 leading-relaxed">
              Hai già importato gli argomenti ma mancano gli <span className="text-white font-medium">esercizi minimi</span> o gli{' '}
              <span className="text-white font-medium">obiettivi</span>? Seleziona i nodi e lascia che l’IA li stimi senza toccare ore svolte, stato o appunti.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => selectPreset('no_ex')} className={`${BTN_GHOST} ${BTN_SM}`}>
                  Senza esercizi
                </button>
                <button type="button" onClick={() => selectPreset('missing')} className={`${BTN_GHOST} ${BTN_SM}`}>
                  Campi mancanti
                </button>
                <button type="button" onClick={() => selectPreset('all')} className={`${BTN_GHOST} ${BTN_SM}`}>
                  Tutti ({albero.length})
                </button>
                <button type="button" onClick={() => selectPreset('none')} className="ds-btn ds-btn-quiet ds-btn-sm">
                  Nessuno
                </button>
              </div>
              <span className="text-xs text-slate-400 ds-num">{selectedIds.size} selezionati</span>
            </div>

            <div className="max-h-56 overflow-y-auto af-scroll rounded-xl border border-line bg-surface/60 divide-y divide-line">
              {albero.map(({ sfida, depth }) => {
                const checked = selectedIds.has(sfida.id);
                const missing = nodeMissingEnrichFields(sfida, { haScritto });
                const hasEx = Number(sfida.eserciziMinimi) > 0;
                return (
                  <label
                    key={sfida.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-white/[0.03]"
                    style={{ paddingLeft: `${0.75 + Math.min(depth, 3) * 0.85}rem` }}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input type="checkbox" checked={checked} onChange={() => toggleSelect(sfida.id)} className="rounded border-line bg-surface" />
                      <span className="text-slate-200 truncate">{sfida.nome}</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0 text-[11px] ds-num">
                      {hasEx ? (
                        <span className={BADGE.cyan}>{sfida.eserciziMinimi} es.</span>
                      ) : haScritto ? (
                        <span className={BADGE.amber}>no es.</span>
                      ) : null}
                      {missing.includes('obiettivo') && <span className="text-slate-500">no ob.</span>}
                    </span>
                  </label>
                );
              })}
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-line bg-surface/50 px-3.5 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyMissing}
                onChange={(e) => setOnlyMissing(e.target.checked)}
                className="mt-0.5 rounded border-line bg-surface"
              />
              <span className="text-xs text-slate-300 leading-relaxed">
                <strong className="text-white font-medium">Compila solo i campi mancanti</strong> — non sovrascrive esercizi minimi, obiettivi o ore che hai già impostato tu.
              </span>
            </label>

            {geminiError && (
              <p role="alert" className="text-xs text-primary rounded-xl border border-primary/35 bg-primary/[0.07] px-3.5 py-2.5">
                {geminiError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {byokConfigured && (
                <button type="button" onClick={handleAnalyzeByok} disabled={!prompt || geminiLoading} className={BTN_PRIMARY}>
                  <Icon name={geminiLoading ? 'refresh' : 'sparkles'} className={`w-4 h-4 ${geminiLoading ? 'animate-spin' : ''}`} />
                  {geminiLoading ? 'Stima Gemini in corso…' : 'Stima ora con Gemini (BYOK)'}
                </button>
              )}
              <button type="button" onClick={handleCopyPrompt} disabled={!prompt} className={byokConfigured ? BTN_SECONDARY : BTN_PRIMARY}>
                <Icon name="copy" className="w-4 h-4" />
                Copia prompt
              </button>
              <button type="button" onClick={() => setTab('preview')} className={BTN_GHOST}>
                Ho già la risposta JSON
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="af-enrich-json" className={`${LABEL} !mb-0`}>Risposta JSON dell’IA</label>
                {byokModelUsed && <span className={`${BADGE.blue} !text-[10px] !py-0 !px-1.5 ds-num`}>{byokModelUsed}</span>}
              </div>
              <textarea
                id="af-enrich-json"
                rows={6}
                spellCheck={false}
                value={rawJson}
                onChange={(e) => {
                  setRawJson(e.target.value);
                  setByokModelUsed('');
                }}
                placeholder='Incolla qui il blocco JSON {"updates": [...]} restituito dall’IA'
                className="ds-input font-mono !text-xs resize-y min-h-[8rem]"
              />
            </div>

            {parsed && !parsed.valid && (
              <p role="alert" className="text-xs text-primary rounded-xl border border-primary/35 bg-primary/[0.07] px-3.5 py-2.5">
                {parsed.error}
              </p>
            )}

            {parsed && parsed.valid && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="ds-eyebrow">Modifiche pronte ({itemsToApply.length}/{parsed.items.length})</span>
                  {parsed.skippedCount > 0 && (
                    <span className="text-[11px] text-slate-500">{parsed.skippedCount} voci già complete o non abbinate</span>
                  )}
                </div>

                {parsed.items.length === 0 ? (
                  <p className="text-xs text-slate-400 ds-well p-3">
                    Nessun campo da aggiornare (con “solo campi mancanti” attivo, i valori già presenti vengono protetti).
                  </p>
                ) : (
                  <ul className="max-h-60 overflow-y-auto af-scroll space-y-2 pr-0.5">
                    {parsed.items.map((it) => {
                      const on = checkedApply.has(it.sfidaId);
                      return (
                        <li
                          key={it.sfidaId}
                          className={`rounded-xl border p-3 transition-colors ${
                            on ? 'border-secondary/40 bg-panel-2/60' : 'border-line bg-surface/60 opacity-60'
                          }`}
                        >
                          <label className="flex items-start gap-2.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() =>
                                setCheckedApply((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(it.sfidaId)) next.delete(it.sfidaId);
                                  else next.add(it.sfidaId);
                                  return next;
                                })
                              }
                              className="mt-1 rounded border-line bg-surface"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="text-sm font-medium text-white truncate">{it.nome}</p>
                              <ul className="space-y-0.5 text-xs">
                                {it.changes.map((c) => (
                                  <li key={c.field} className="text-slate-400 flex items-center gap-1.5 flex-wrap ds-num">
                                    <span className="text-slate-500">{c.label}:</span>
                                    <span className="text-slate-500 line-through">{String(c.before)}</span>
                                    <span aria-hidden="true">→</span>
                                    <span className="text-emerald-300 font-semibold">{String(c.after)}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
              <button type="button" onClick={onClose} className={BTN_GHOST}>Annulla</button>
              <button type="button" onClick={handleApply} disabled={itemsToApply.length === 0} className={BTN_PRIMARY}>
                <Icon name="check" className="w-4 h-4" />
                Applica {itemsToApply.length > 0 ? `(${itemsToApply.length})` : ''}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
