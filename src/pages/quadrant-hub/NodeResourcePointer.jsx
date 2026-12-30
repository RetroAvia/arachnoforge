// =====================================================================
// ArachnoForge — src/pages/quadrant-hub/NodeResourcePointer.jsx (V60)
// Bridge UNI leggero + Editor Micro-Step con K.A.R.E.N. Scompositore
// dentro NodeDetailPanel (zero viewer PDF pesanti, solo metadati puri).
// =====================================================================
import React, { useEffect, useState } from 'react';
import { Icon } from '../../components/Icons.jsx';
import { decomposeSfidaWithKaren } from '../../utils/karenDecomposer.js';
import { haProvaScritta } from '../../utils/appelli.js';
import { BTN_GHOST, BTN_SECONDARY, BTN_SM, INPUT_SM } from '../../utils/designSystem.js';

export default function NodeResourcePointer({
  node,
  materia,
  onUpdatePointer,
  onSetMicroSteps,
  onToggleMicroStep,
  onStartQuickFocus
}) {
  const [resourceRef, setResourceRef] = useState(node?.resourceRef || '');
  const [nextStepHint, setNextStepHint] = useState(node?.nextStepHint || '');
  const [pointerDirty, setPointerDirty] = useState(false);
  const [newStepLabel, setNewStepLabel] = useState('');
  const [decomposing, setDecomposing] = useState(false);
  const [decomposeNote, setDecomposeNote] = useState('');

  useEffect(() => {
    setResourceRef(node?.resourceRef || '');
    setNextStepHint(node?.nextStepHint || '');
    setPointerDirty(false);
    setNewStepLabel('');
    setDecomposeNote('');
  }, [node?.id, node?.resourceRef, node?.nextStepHint]);

  const microSteps = Array.isArray(node?.microSteps) ? node.microSteps : [];
  const doneCount = microSteps.filter((s) => s.done).length;

  const savePointer = (e) => {
    e.preventDefault();
    if (!onUpdatePointer) return;
    onUpdatePointer(materia.id, node.id, {
      resourceRef: resourceRef.trim(),
      nextStepHint: nextStepHint.trim()
    });
    setPointerDirty(false);
  };

  const addMicroStep = (e) => {
    e.preventDefault();
    const label = newStepLabel.trim();
    if (!label || !onSetMicroSteps) return;
    const step = {
      id: `ms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      label: label.slice(0, 140),
      estMin: 10,
      done: false
    };
    onSetMicroSteps(materia.id, node.id, [...microSteps, step]);
    setNewStepLabel('');
  };

  const removeMicroStep = (stepId) => {
    if (!onSetMicroSteps) return;
    onSetMicroSteps(materia.id, node.id, microSteps.filter((s) => s.id !== stepId));
  };

  const runKarenDecompose = async () => {
    if (!onSetMicroSteps) return;
    setDecomposing(true);
    setDecomposeNote('');
    const result = await decomposeSfidaWithKaren({
      sfida: node,
      materia,
      haScritto: haProvaScritta(materia)
    });
    onSetMicroSteps(materia.id, node.id, result.steps);
    setDecomposeNote(result.note || '');
    setDecomposing(false);
  };

  return (
    <div className="space-y-3">
      {/* Puntatore UNI leggero */}
      <form onSubmit={savePointer} className="ds-well px-3.5 py-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="ds-eyebrow flex items-center gap-1.5">
            <Icon name="compass" className="w-3.5 h-3.5 text-secondary" />
            Puntatore risorsa UNI
          </span>
          {onStartQuickFocus && !materia?.examPassed && (
            <button
              type="button"
              onClick={() => onStartQuickFocus(materia.id, node.id)}
              className={`${BTN_GHOST} ${BTN_SM} !text-[11px] !py-1 !px-2 text-secondary`}
            >
              <Icon name="rocket" className="w-3 h-3" />
              Avvia 5m
            </button>
          )}
        </div>

        <div className="space-y-2">
          <input
            type="text"
            maxLength={160}
            value={resourceRef}
            onChange={(e) => {
              setResourceRef(e.target.value);
              setPointerDirty(true);
            }}
            placeholder="File / risorsa (es. GoodNotes · Cap. 4 o Marcellini PDF)"
            className={INPUT_SM}
            aria-label="Risorsa di studio"
          />
          <input
            type="text"
            maxLength={200}
            value={nextStepHint}
            onChange={(e) => {
              setNextStepHint(e.target.value);
              setPointerDirty(true);
            }}
            placeholder="Prossimo passo (es. pp. 84–92 · es. 3.1–3.4)"
            className={INPUT_SM}
            aria-label="Prossimo passo"
          />
        </div>

        {pointerDirty && (
          <div className="flex justify-end">
            <button type="submit" className={`${BTN_SECONDARY} ${BTN_SM} !text-[11px]`}>
              <Icon name="check" className="w-3 h-3" />
              Salva puntatore
            </button>
          </div>
        )}
      </form>

      {/* Micro-step + K.A.R.E.N. Scompositore */}
      <div className="ds-well px-3.5 py-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="ds-eyebrow flex items-center gap-1.5">
              <Icon name="list" className="w-3.5 h-3.5 text-accent" />
              Micro-step
            </span>
            {microSteps.length > 0 && (
              <span className="text-[11px] text-slate-400 ds-num">
                {doneCount}/{microSteps.length}
              </span>
            )}
          </div>
          {onSetMicroSteps && (
            <button
              type="button"
              disabled={decomposing}
              onClick={runKarenDecompose}
              className={`${BTN_SECONDARY} ${BTN_SM} !text-[11px] !py-1 !px-2.5`}
            >
              <Icon name="sparkles" className={`w-3 h-3 ${decomposing ? 'animate-spin' : ''}`} />
              {decomposing ? 'Scomposizione…' : microSteps.length > 0 ? 'Rigenera con K.A.R.E.N.' : 'Scomponi con K.A.R.E.N.'}
            </button>
          )}
        </div>

        {decomposeNote && <p className="text-[11px] text-slate-400">{decomposeNote}</p>}

        {microSteps.length > 0 ? (
          <ul className="space-y-1">
            {microSteps.map((step) => (
              <li key={step.id} className="group flex items-start gap-2 rounded-lg px-1.5 py-1 hover:bg-panel-2 transition-colors">
                <button
                  type="button"
                  onClick={() => onToggleMicroStep?.(materia.id, node.id, step.id)}
                  className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                    step.done ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300' : 'border-line-strong hover:border-secondary'
                  }`}
                  aria-label={step.done ? `Riapri step ${step.label}` : `Completa step ${step.label}`}
                >
                  {step.done && <Icon name="check" className="w-3 h-3" />}
                </button>
                <span className={`flex-1 min-w-0 text-xs leading-snug ${step.done ? 'text-slate-500 line-through' : 'text-slate-200'}`}>
                  {step.label}
                </span>
                <span className="text-[10px] text-slate-500 ds-num shrink-0 mt-0.5">{step.estMin}m</span>
                {onSetMicroSteps && (
                  <button
                    type="button"
                    onClick={() => removeMicroStep(step.id)}
                    className="opacity-60 group-hover:opacity-100 text-slate-500 hover:text-primary shrink-0"
                    aria-label="Rimuovi micro-step"
                  >
                    <Icon name="close" className="w-3 h-3" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">
            Capitolo troppo grosso? Scomponilo in 4–6 step da 10–15 min per partire senza attrito.
          </p>
        )}

        {onSetMicroSteps && (
          <form onSubmit={addMicroStep} className="flex items-center gap-1.5 pt-1">
            <input
              type="text"
              maxLength={140}
              value={newStepLabel}
              onChange={(e) => setNewStepLabel(e.target.value)}
              placeholder="Aggiungi un micro-step…"
              className={`${INPUT_SM} !text-xs`}
              aria-label="Nuovo micro-step"
            />
            <button type="submit" disabled={!newStepLabel.trim()} className={`${BTN_GHOST} ${BTN_SM} shrink-0`}>
              <Icon name="plus" className="w-3.5 h-3.5" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
