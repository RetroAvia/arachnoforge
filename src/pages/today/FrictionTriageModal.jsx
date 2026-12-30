// =====================================================================
// ArachnoForge — src/pages/today/FrictionTriageModal.jsx (V60)
// Modale rapida "Sblocca Blocco" (Friction Triage):
//   Noia / Troppo difficile / Non so da dove iniziare / Sono stanco
// Integra K.A.R.E.N. Scompositore con fallback STEM locale offline.
// =====================================================================
import React, { useEffect, useState } from 'react';
import Modal from '../../components/Modal.jsx';
import { Icon } from '../../components/Icons.jsx';
import { FRICTION_LIST, FRICTION_REASONS, buildFrictionPrescription } from '../../utils/antiProcrastination.js';
import { decomposeSfidaWithKaren } from '../../utils/karenDecomposer.js';
import { BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST, BTN_SM } from '../../utils/designSystem.js';

export default function FrictionTriageModal({
  open,
  onClose,
  target,
  materia,
  sfida,
  hasScritto = true,
  onApplyPrescription,
  onSaveDecomposedSteps
}) {
  const [selectedReason, setSelectedReason] = useState(null);
  const [loadingSteps, setLoadingSteps] = useState(false);
  const [generated, setGenerated] = useState(null); // { steps, source, note }

  useEffect(() => {
    if (!open) {
      setSelectedReason(null);
      setLoadingSteps(false);
      setGenerated(null);
    }
  }, [open]);

  const prescription = selectedReason
    ? buildFrictionPrescription(selectedReason, { target, materia, sfida })
    : null;

  const handleRunDecompose = async () => {
    setLoadingSteps(true);
    const result = await decomposeSfidaWithKaren({ sfida: sfida || { nome: target?.sfidaNome || target?.materiaNome || 'Argomento' }, materia, haScritto: hasScritto });
    setGenerated(result);
    setLoadingSteps(false);
    if (materia?.id && sfida?.id && onSaveDecomposedSteps) {
      onSaveDecomposedSteps(materia.id, sfida.id, result.steps);
    }
  };

  const handleConfirmAction = () => {
    if (!prescription) return;
    if (prescription.actionType === 'DECOMPOSE' && !generated) {
      handleRunDecompose();
      return;
    }
    onApplyPrescription(prescription, generated?.steps?.[0] || null);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Sblocca Blocco" maxWidth="max-w-xl">
      <div className="space-y-5">
        <p className="text-sm text-slate-400 leading-relaxed">
          Cosa ti sta frenando adesso su <strong className="text-slate-100">{target?.sfidaNome || target?.materiaNome || 'questo blocco'}</strong>? Scegli il motivo reale: zero giudizi, solo la prossima mossa più semplice.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {FRICTION_LIST.map((item) => {
            const active = selectedReason === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedReason(item.id);
                  setGenerated(null);
                }}
                aria-pressed={active}
                className={`text-left rounded-xl border p-3.5 transition-colors space-y-1.5 ${
                  active
                    ? 'border-secondary bg-secondary/[0.08]'
                    : 'border-line bg-surface hover:border-line-strong hover:bg-panel-2'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                    <Icon name={item.icon} className={`w-4 h-4 ${item.tone}`} />
                    {item.label}
                  </span>
                  <span className="ds-badge ds-badge-slate shrink-0">{item.badge}</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{item.subtitle}</p>
              </button>
            );
          })}
        </div>

        {prescription && (
          <div className="ds-well p-4 space-y-3">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">{prescription.title}</p>
              <p className="text-xs text-slate-400 leading-relaxed">{prescription.description}</p>
            </div>

            {selectedReason === FRICTION_REASONS.HARD && generated && (
              <div className="space-y-2 pt-2 border-t border-line">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] uppercase tracking-[0.12em] text-secondary font-semibold">
                    Micro-step salvati sul capitolo
                  </p>
                  <span className="ds-badge ds-badge-cyan">
                    {generated.source === 'gemini' ? 'AI Gemini' : 'Template STEM'}
                  </span>
                </div>
                <ol className="space-y-1.5 text-xs text-slate-200">
                  {generated.steps.map((st, idx) => (
                    <li key={st.id} className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <strong className="text-slate-400 ds-num mr-1.5">{idx + 1}.</strong>
                        {st.label}
                      </span>
                      <span className="text-slate-400 ds-num shrink-0">{st.estMin}m</span>
                    </li>
                  ))}
                </ol>
                {generated.note && <p className="text-[11px] text-slate-500">{generated.note}</p>}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button type="button" onClick={onClose} className={`${BTN_GHOST} ${BTN_SM}`}>
                Chiudi
              </button>
              <button
                type="button"
                disabled={loadingSteps}
                onClick={handleConfirmAction}
                className={selectedReason === FRICTION_REASONS.HARD && generated ? BTN_PRIMARY : BTN_SECONDARY}
              >
                {loadingSteps ? (
                  <>
                    <Icon name="refresh" className="w-4 h-4 animate-spin" />
                    Scomposizione…
                  </>
                ) : selectedReason === FRICTION_REASONS.HARD && generated ? (
                  <>
                    <Icon name="rocket" className="w-4 h-4" />
                    Avvia Step 1 (5 min)
                  </>
                ) : (
                  <>
                    <Icon name="bolt" className="w-4 h-4" />
                    {prescription.actionLabel}
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
