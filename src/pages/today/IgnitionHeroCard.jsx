// =====================================================================
// ArachnoForge — src/pages/today/IgnitionHeroCard.jsx (V60)
// Hero Card ultra-pulita della nuova Home "Oggi":
//  - 1 azione primaria a zero attrito ("Avvio 5 Minuti")
//  - Puntatore chirurgico UNI leggero (risorsa + nextStepHint / micro-step)
//  - Trigger rapido "Sblocca Blocco" (Friction Triage) e "Rituale Sera"
//  - Mini barra progresso oggi + pillola Momentum senza sensi di colpa
// =====================================================================
import React, { useState, useEffect } from 'react';
import { Icon } from '../../components/Icons.jsx';
import { formatHoursMinutes } from '../../utils/dateUtils.js';
import { minutiLabel } from '../../utils/format.js';
import { BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST, BTN_SM, INPUT_SM } from '../../utils/designSystem.js';

export default function IgnitionHeroCard({
  target,
  streak,
  plan,
  todayMinutes = 0,
  onStartIgnition,
  onStartFull,
  onOpenTriage,
  onOpenShutdown,
  onSavePointer,
  onToggleDetails,
  detailsOpen = false
}) {
  const [editingPointer, setEditingPointer] = useState(false);
  const [draftResource, setDraftResource] = useState('');
  const [draftHint, setDraftHint] = useState('');

  useEffect(() => {
    setDraftResource(target?.resourceRef || '');
    setDraftHint(target?.nextStepHint || '');
    setEditingPointer(false);
  }, [target?.materiaId, target?.sfidaId, target?.resourceRef, target?.nextStepHint]);

  const targetH = Number(plan?.targetHours) || 0;
  const doneH = Number(plan?.doneHours) || 0;
  const pct = targetH > 0 ? Math.min(100, Math.round((doneH / targetH) * 100)) : 0;
  const fullMin = target?.suggestedFullMin || 25;

  const canEditPointer = !!(target?.materiaId && target?.sfidaId && onSavePointer);
  const handleSave = (e) => {
    e.preventDefault();
    if (!canEditPointer) return;
    onSavePointer(target.materiaId, target.sfidaId, {
      resourceRef: draftResource.trim(),
      nextStepHint: draftHint.trim()
    });
    setEditingPointer(false);
  };

  const momentumBadge = streak?.validaOggi
    ? { label: `Ritmo pieno · ${streak.streak} gg`, cls: 'ds-badge ds-badge-green' }
    : streak?.ignitionSavedToday
      ? { label: 'Momentum salvo (5m+)', cls: 'ds-badge ds-badge-cyan' }
      : { label: '5 min salvano il ritmo', cls: 'ds-badge ds-badge-slate' };

  return (
    <section
      className="ds-card !p-5 sm:!p-6 space-y-5 relative overflow-hidden"
      aria-label="Avvio rapido di oggi"
    >
      {/* Header riga badge + Momentum */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="ds-eyebrow text-secondary">
            {target ? target.badge : 'Pronto a partire'}
          </span>
          {target?.source === 'EVENING_SHUTDOWN' && (
            <span className="ds-badge ds-badge-violet">
              <Icon name="moon" className="w-3 h-3" />
              Piano serale
            </span>
          )}
        </div>
        <span className={momentumBadge.cls}>
          <Icon name="flame" className="w-3 h-3" />
          {momentumBadge.label}
        </span>
      </div>

      {/* Titolo principale */}
      {target ? (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
            {target.materiaNome}
          </p>
          <h2 className="text-[22px] sm:text-[26px] font-bold text-white tracking-tight leading-snug break-words">
            {target.sfidaNome || target.materiaNome}
          </h2>
          {target.openMicroStepsCount > 0 && (
            <p className="text-xs text-slate-400 ds-num">
              {target.totalMicroStepsCount - target.openMicroStepsCount}/{target.totalMicroStepsCount} micro-step completati
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Nessuna materia attiva nel piano
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Puoi comunque avviare 5 minuti di Focus libero oppure aggiungere la tua prima materia dalla sezione Materie.
          </p>
        </div>
      )}

      {/* Puntatore chirurgico */}
      {target && !editingPointer && (
        <div className="ds-well px-4 py-3 flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400 font-semibold flex items-center gap-1.5">
              <Icon name="compass" className="w-3.5 h-3.5 text-secondary" />
              Prossima azione esatta
            </p>
            <p className="text-sm font-medium text-slate-100 leading-relaxed break-words">
              {target.actionLabel}
            </p>
            {(target.resourceRef || target.nextStepHint) && (
              <p className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {target.resourceRef && (
                  <span className="inline-flex items-center gap-1">
                    <Icon name="book" className="w-3 h-3 text-slate-500" />
                    {target.resourceRef}
                  </span>
                )}
                {target.nextStepHint && target.nextStepHint !== target.actionLabel && (
                  <span className="ds-num">{target.nextStepHint}</span>
                )}
              </p>
            )}
          </div>
          {canEditPointer && (
            <button
              type="button"
              onClick={() => setEditingPointer(true)}
              className="ds-btn ds-btn-ghost ds-btn-sm shrink-0"
              aria-label="Modifica puntatore risorsa"
            >
              <Icon name="edit" className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {editingPointer && canEditPointer && (
        <form onSubmit={handleSave} className="ds-well p-3.5 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              maxLength={160}
              value={draftResource}
              onChange={(e) => setDraftResource(e.target.value)}
              placeholder="Risorsa (es. GoodNotes Cap. 4 / PDF)"
              className={INPUT_SM}
              aria-label="Nome risorsa"
            />
            <input
              type="text"
              maxLength={200}
              value={draftHint}
              onChange={(e) => setDraftHint(e.target.value)}
              placeholder="Dove riparti (es. pp. 84–92 · es. 3.4)"
              className={INPUT_SM}
              aria-label="Prossimo passo"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setEditingPointer(false)} className={`${BTN_GHOST} ${BTN_SM}`}>
              Annulla
            </button>
            <button type="submit" className={`${BTN_SECONDARY} ${BTN_SM}`}>
              Salva puntatore
            </button>
          </div>
        </form>
      )}

      {/* CTA Primarie & Secondarie */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onStartIgnition}
          className={`${BTN_PRIMARY} !min-h-[46px] !px-5`}
        >
          <Icon name="rocket" className="w-4 h-4" />
          Avvio 5 Minuti
        </button>

        <button
          type="button"
          onClick={onStartFull}
          className={`${BTN_SECONDARY} !min-h-[46px]`}
        >
          <Icon name="play" className="w-4 h-4" />
          Blocco pieno ({fullMin}m)
        </button>

        <button
          type="button"
          onClick={onOpenTriage}
          className={`${BTN_GHOST} !min-h-[46px]`}
        >
          <Icon name="bolt" className="w-4 h-4 text-accent" />
          Sblocca Blocco
        </button>

        <button
          type="button"
          onClick={onOpenShutdown}
          className={`${BTN_GHOST} !min-h-[46px] sm:ml-auto`}
          title="Salva dove ripartirai domani in 30 secondi"
        >
          <Icon name="moon" className="w-4 h-4" />
          Rituale Sera
        </button>
      </div>

      {/* Avanzamento giornaliero discreto */}
      <div className="pt-3 border-t border-line space-y-2">
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="text-slate-400 ds-num">
            Oggi: <strong className="text-slate-100">{minutiLabel(todayMinutes)}</strong>
            {targetH > 0 ? ` di ${formatHoursMinutes(targetH)} previsti (${pct}%)` : ''}
          </span>
          {onToggleDetails && (
            <button
              type="button"
              onClick={onToggleDetails}
              className="text-xs font-medium text-secondary hover:underline inline-flex items-center gap-1"
            >
              {detailsOpen ? 'Nascondi dettagli' : 'Mostra piano e brief'}
              <Icon name={detailsOpen ? 'chevronUp' : 'chevronDown'} className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {targetH > 0 && (
          <div className="ds-progress !h-1.5" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <span className="bg-secondary" style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
    </section>
  );
}
