import React, { memo } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../Icons.jsx';
import ConfirmDialog from '../ConfirmDialog.jsx';
import { formatClock } from '../../utils/dateUtils.js';
import { BTN_SECONDARY, BTN_GHOST, BTN_DANGER } from '../../utils/designSystem.js';

/**
 * Overlay a schermo intero "Sensory Zero": solo il countdown e i controlli essenziali.
 */
function SensoryZeroOverlay({
  sensoryZeroRef,
  onClose,
  timer,
  TIMER_STATUS,
  displayedBlockMinutes,
  activeMateria,
  activeSfida,
  onInterrupt,
  confirmInterruptOpen,
  setConfirmInterruptOpen,
  confirmInterrupt,
  effectiveBloodPactPenalty,
  minutiSalvabili
}) {
  if (typeof document === 'undefined') return null;

  const ringColor =
    timer.status === TIMER_STATUS.FOCUS
      ? 'text-primary'
      : timer.status === TIMER_STATUS.BREAK
      ? 'text-secondary'
      : 'text-slate-500';

  return createPortal(
    <div ref={sensoryZeroRef} className="fixed inset-0 z-[60] px-4 bg-app flex flex-col items-center justify-center">
      <div className="absolute inset-0 bg-[radial-gradient(600px_360px_at_50%_45%,rgb(var(--af-attack-rgb)/0.06),transparent_70%)] pointer-events-none" />
      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 right-4 sm:top-6 sm:right-6 ds-icon-btn !w-11 !h-11"
        aria-label="Esci da Sensory Zero"
      >
        <Icon name="close" className="w-6 h-6" />
      </button>
      <p className="relative ds-eyebrow !text-sm mb-6">
        {timer.status === TIMER_STATUS.FOCUS
          ? 'Focus attivo'
          : timer.status === TIMER_STATUS.BREAK
          ? 'Pausa'
          : timer.status === TIMER_STATUS.PAUSED
          ? timer.blockMode === 'BREAK'
            ? 'Pausa sospesa'
            : 'In pausa'
          : 'Isolamento sensoriale'}
      </p>
      <p className={`relative text-[4rem] sm:text-[6rem] md:text-[8rem] leading-none font-mono font-semibold ds-num ${ringColor}`}>
        {timer.status === TIMER_STATUS.IDLE && !timer.awaitingDebrief
          ? formatClock(Math.round((Number(displayedBlockMinutes) || 25) * 60))
          : formatClock(timer.remainingSeconds)}
      </p>
      {activeMateria && timer.status !== TIMER_STATUS.IDLE && (
        <p className="relative text-sm text-slate-500 mt-5">
          {activeMateria.nome}
          {activeSfida ? ` · ${activeSfida.nome}` : ''}
        </p>
      )}
      <div className="relative mt-10 flex items-center gap-3">
        {timer.status === TIMER_STATUS.FOCUS && (
          <button type="button" onClick={timer.pause} className={BTN_GHOST}>
            <Icon name="pause" className="w-4 h-4" />
            Pausa
          </button>
        )}
        {timer.status === TIMER_STATUS.PAUSED && (
          <button type="button" onClick={timer.resume} className={BTN_SECONDARY}>
            <Icon name="play" className="w-4 h-4" />
            Riprendi
          </button>
        )}
        {timer.status === TIMER_STATUS.FOCUS && (
          <button type="button" onClick={onInterrupt} className={BTN_DANGER}>
            Interrompi (Blood Pact)
          </button>
        )}
      </div>
      <p className="relative mt-8 text-xs text-slate-600 flex items-center gap-1.5">
        <span className="ds-kbd">Spazio</span> pausa / riprendi · <span className="ds-kbd">Esc</span> esci
      </p>
      <ConfirmDialog
        open={confirmInterruptOpen}
        onClose={() => setConfirmInterruptOpen(false)}
        onConfirm={confirmInterrupt}
        title="Blood Pact"
        message={`Interrompere ora la sessione di Focus costa ${effectiveBloodPactPenalty} XP${
          minutiSalvabili > 0 ? ` e butta via ${minutiSalvabili} minuti già fatti — per tenerli usa "Termina e salva"` : ''
        }. Confermi il sacrificio?`}
        confirmLabel="Sacrifica XP"
      />
    </div>,
    document.body
  );
}

export default memo(SensoryZeroOverlay);
