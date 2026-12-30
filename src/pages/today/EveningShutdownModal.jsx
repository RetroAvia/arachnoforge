// =====================================================================
// ArachnoForge — src/pages/today/EveningShutdownModal.jsx (V60)
// Rituale di chiusura serale 30 secondi:
//   "Domani riparto da ___" → precarica automaticamente la card Ignition
//   del mattino successivo senza decisioni.
// =====================================================================
import React, { useEffect, useMemo, useState } from 'react';
import Modal from '../../components/Modal.jsx';
import Dropdown from '../../components/Dropdown.jsx';
import { Icon } from '../../components/Icons.jsx';
import { minutiLabel } from '../../utils/format.js';
import { BTN_PRIMARY, BTN_GHOST, INPUT, LABEL } from '../../utils/designSystem.js';

const MOOD_OPTIONS = [
  { v: 1, label: 'Scarico' },
  { v: 2, label: 'Basso' },
  { v: 3, label: 'Ok' },
  { v: 4, label: 'Buono' },
  { v: 5, label: 'Ottimo' }
];

export default function EveningShutdownModal({
  open,
  onClose,
  todayKey,
  todayMinutes = 0,
  streak,
  materie = [],
  existingShutdown = null,
  defaultTarget = null,
  onSave
}) {
  const [nextAction, setNextAction] = useState('');
  const [materiaId, setMateriaId] = useState('');
  const [sfidaId, setSfidaId] = useState('');
  const [mood, setMood] = useState(null);

  const activeMaterie = useMemo(() => (Array.isArray(materie) ? materie.filter((m) => m && !m.examPassed) : []), [materie]);

  useEffect(() => {
    if (!open) return;
    setNextAction(existingShutdown?.nextAction || defaultTarget?.nextStepHint || defaultTarget?.actionLabel || '');
    setMateriaId(existingShutdown?.materiaId || defaultTarget?.materiaId || activeMaterie[0]?.id || '');
    setSfidaId(existingShutdown?.sfidaId || defaultTarget?.sfidaId || '');
    setMood(existingShutdown?.mood || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const materiaOptions = useMemo(
    () => [{ value: '', label: 'Nessuna materia specifica' }, ...activeMaterie.map((m) => ({ value: m.id, label: m.nome }))],
    [activeMaterie]
  );

  const selectedMateria = useMemo(() => activeMaterie.find((m) => m.id === materiaId) || null, [activeMaterie, materiaId]);
  const sfidaOptions = useMemo(() => {
    const list = Array.isArray(selectedMateria?.sfide) ? selectedMateria.sfide.filter((s) => s && s.status !== 'COMPLETED') : [];
    return [{ value: '', label: 'Materia in generale' }, ...list.map((s) => ({ value: s.id, label: s.nome }))];
  }, [selectedMateria]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanAction = nextAction.trim();
    if (!cleanAction) return;
    onSave({
      dateKey: todayKey,
      nextAction: cleanAction,
      materiaId: materiaId || null,
      sfidaId: sfidaId || null,
      mood
    });
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Rituale di Chiusura (30s)" maxWidth="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="ds-well px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400">Studio registrato oggi</p>
            <p className="text-lg font-bold text-white ds-num">{minutiLabel(todayMinutes)}</p>
          </div>
          <span className={streak?.momentumProtected ? 'ds-badge ds-badge-green' : 'ds-badge ds-badge-slate'}>
            <Icon name="flame" className="w-3 h-3" />
            {streak?.validaOggi ? `Serie ${streak.streak} gg` : streak?.ignitionSavedToday ? 'Momentum salvo' : 'Giorno di pausa'}
          </span>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="shutdown-next-action" className={LABEL}>
            Domani riparto da…
          </label>
          <input
            id="shutdown-next-action"
            type="text"
            maxLength={240}
            value={nextAction}
            onChange={(e) => setNextAction(e.target.value)}
            placeholder="Es. Esercizio 3.4 Navier-Stokes su GoodNotes (pp. 84–86)"
            className={INPUT}
            autoFocus
          />
          <p className="text-[11px] text-slate-500">
            Scrivi una sola riga concreta: domani mattina la Home “Oggi” si aprirà esattamente su questo passo.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={LABEL}>Materia</label>
            <Dropdown
              value={materiaId}
              onChange={(val) => {
                setMateriaId(val);
                setSfidaId('');
              }}
              options={materiaOptions}
              ariaLabel="Materia per domani"
            />
          </div>
          <div>
            <label className={LABEL}>Argomento</label>
            <Dropdown
              value={sfidaId}
              onChange={setSfidaId}
              options={sfidaOptions}
              disabled={!selectedMateria}
              ariaLabel="Argomento per domani"
            />
          </div>
        </div>

        <div className="space-y-2">
          <p className={LABEL}>Come ti senti stasera? (opzionale)</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Energia serale">
            {MOOD_OPTIONS.map((opt) => (
              <button
                key={opt.v}
                type="button"
                role="radio"
                aria-checked={mood === opt.v}
                onClick={() => setMood(mood === opt.v ? null : opt.v)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  mood === opt.v
                    ? 'border-secondary bg-secondary/15 text-white'
                    : 'border-line bg-surface text-slate-400 hover:border-line-strong hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
          <button type="button" onClick={onClose} className={BTN_GHOST}>
            Annulla
          </button>
          <button type="submit" disabled={!nextAction.trim()} className={BTN_PRIMARY}>
            <Icon name="check" className="w-4 h-4" />
            Salva per domani
          </button>
        </div>
      </form>
    </Modal>
  );
}
