import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../Icons.jsx';
import { formatClock } from '../../utils/dateUtils.js';
import { resolveEffectiveSources } from '../../utils/nodeGraph.js';
import { BTN_DANGER, BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, BTN_SM, INPUT_SM } from '../../utils/designSystem.js';

/**
 * V46 — Modalità Focus Zen full-screen (iPad sul leggio & Desktop).
 * Vista ultra-pulita durante una sessione attiva: cronometro leggibile da
 * lontano, argomento attivo e 3 comandi rapidi touch senza cambiare pagina:
 *  - +1 Esercizio corretto
 *  - +1 Pagina snellita (sul nodo o direttamente sul Boss padre!)
 *  - + Nota rapida da ricordare all'esame
 */
export default function FocusZenOverlay({
  open,
  onClose,
  remainingSeconds,
  totalSeconds,
  isPaused,
  isOverdrive,
  materia,
  sfida,
  minutiSalvabili,
  onPause,
  onResume,
  onFinishAndSave,
  onQuickExercise,
  onQuickPage,
  onAddReminder
}) {
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [pulseFeedback, setPulseFeedback] = useState('');
  const [wakeLockActive, setWakeLockActive] = useState(false);

  // V46.1 — Screen Wake Lock per tenere acceso lo schermo dell'iPad sul leggio.
  useEffect(() => {
    if (!open || isPaused) return undefined;
    if (typeof navigator === 'undefined' || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') {
      return undefined;
    }
    let sentinel = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          sentinel.release().catch(() => {});
          return;
        }
        setWakeLockActive(true);
        sentinel.addEventListener?.('release', () => {
          if (!cancelled) setWakeLockActive(false);
        });
      } catch {
        if (!cancelled) setWakeLockActive(false);
      }
    };

    acquire();

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !cancelled) acquire();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      setWakeLockActive(false);
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel) sentinel.release().catch(() => {});
    };
  }, [open, isPaused]);
  const showWakeBadge = open && !isPaused && wakeLockActive;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const effectiveSrc = useMemo(
    () => (sfida && materia ? resolveEffectiveSources(sfida, materia.sfide || []) : null),
    [sfida, materia]
  );

  const openFonte = useMemo(() => {
    if (!effectiveSrc?.fonti) return null;
    return effectiveSrc.fonti.find((f) => f && f.id && Math.max(0, Number(f.pagine) || 0) > Math.max(0, Number(f.pagineFatte) || 0)) || null;
  }, [effectiveSrc]);

  if (!open) return null;

  const pct = totalSeconds > 0 ? Math.min(100, Math.max(0, Math.round(((totalSeconds - remainingSeconds) / totalSeconds) * 100))) : 0;

  const flash = (msg) => {
    setPulseFeedback(msg);
    window.setTimeout(() => setPulseFeedback((cur) => (cur === msg ? '' : cur)), 2200);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Modalità Focus Zen"
      className="fixed inset-0 z-[70] bg-[rgb(var(--af-bg-rgb)/0.97)] backdrop-blur-md flex flex-col justify-between p-5 sm:p-8 lg:p-12 overflow-y-auto"
    >
      {/* Top bar */}
      <div className="flex items-center justify-between gap-3 max-w-4xl w-full mx-auto">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="inline-block w-2 h-2 rounded-full bg-primary animate-pulse" />
          <span className="uppercase tracking-[0.14em] font-semibold">
            Focus Zen{isOverdrive ? ' · Overdrive' : isPaused ? ' · In pausa' : ''}
          </span>
          {showWakeBadge && (
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
              Schermo attivo
            </span>
          )}
        </div>
        <button type="button" onClick={onClose} className={`${BTN_GHOST} ${BTN_SM}`}>
          <Icon name="minimize" className="w-4 h-4" />
          Esci da Zen (Esc)
        </button>
      </div>

      {/* Centro: materia, argomento, cronometro gigante, azioni primarie */}
      <div className="max-w-2xl w-full mx-auto my-auto py-8 flex flex-col items-center text-center space-y-6">
        {materia && (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-secondary">{materia.nome}</p>
            <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug max-w-xl">
              {sfida ? sfida.nome : 'Sessione libera sulla materia'}
            </h2>
            {effectiveSrc?.inherited && effectiveSrc?.owner && (
              <p className="text-xs text-slate-400">
                Fonti dal capitolo {effectiveSrc.owner.nome}:{' '}
                <strong className="text-slate-200 ds-num">
                  {effectiveSrc.fatte}/{effectiveSrc.totali} pag.
                </strong>
              </p>
            )}
          </div>
        )}

        <div className="w-full max-w-md space-y-3">
          <p className="text-7xl sm:text-8xl font-mono font-bold tracking-tight text-white ds-num leading-none">
            {formatClock(remainingSeconds)}
          </p>
          <div className="ds-progress !h-2">
            <span className={isOverdrive ? 'bg-accent' : 'bg-primary'} style={{ width: `${pct}%` }} />
          </div>
        </div>

        {/* Controlli principali touch-friendly (48px) */}
        <div className="flex flex-wrap items-center justify-center gap-3 w-full max-w-md">
          {isPaused ? (
            <button type="button" onClick={onResume} className={`${BTN_SECONDARY} !min-h-[48px] flex-1 min-w-[140px]`}>
              <Icon name="play" className="w-5 h-5" />
              Riprendi
            </button>
          ) : (
            <button type="button" onClick={onPause} className={`${BTN_GHOST} !min-h-[48px] flex-1 min-w-[140px]`}>
              <Icon name="pause" className="w-5 h-5" />
              Pausa
            </button>
          )}
          <button type="button" onClick={onFinishAndSave} className={`${BTN_PRIMARY} !min-h-[48px] flex-1 min-w-[170px]`}>
            <Icon name="check" className="w-5 h-5" />
            Termina ({minutiSalvabili}′)
          </button>
        </div>

        {/* Azioni rapide sul nodo senza uscire dal Focus */}
        {sfida && materia && (
          <div className="w-full max-w-xl pt-4 border-t border-line space-y-3">
            <p className="text-[11px] uppercase tracking-[0.14em] text-slate-500 font-semibold">
              Registrazione rapida dal leggio
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onQuickExercise();
                  flash('+1 esercizio registrato');
                }}
                className={`${BTN_GHOST} !min-h-[44px]`}
              >
                <Icon name="grid" className="w-4 h-4 text-cyan-300" />
                +1 Esercizio
              </button>
              {openFonte && (
                <button
                  type="button"
                  onClick={() => {
                    onQuickPage(effectiveSrc.owner.id, effectiveSrc.owner.fonti, openFonte.id);
                    flash('+1 pagina snellita');
                  }}
                  className={`${BTN_GHOST} !min-h-[44px]`}
                >
                  <Icon name="flask" className="w-4 h-4 text-accent" />
                  +1 Pagina snellita
                </button>
              )}
              <button
                type="button"
                aria-expanded={noteOpen}
                onClick={() => setNoteOpen((v) => !v)}
                className={`${BTN_GHOST} !min-h-[44px]`}
              >
                <Icon name="pin" className="w-4 h-4 text-accent" />
                + Nota d’esame
              </button>
            </div>

            {pulseFeedback && <p className="text-xs font-medium text-emerald-300">{pulseFeedback}</p>}

            {noteOpen && (
              <form
                className="flex items-center gap-2 max-w-md mx-auto pt-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!noteText.trim()) return;
                  onAddReminder(noteText.trim());
                  setNoteText('');
                  setNoteOpen(false);
                  flash('Nota d’esame salvata');
                }}
              >
                <input
                  type="text"
                  maxLength={240}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Cosa non devi dimenticare all’esame?"
                  autoFocus
                  className={INPUT_SM}
                />
                <button type="submit" disabled={!noteText.trim()} className={`${BTN_DANGER} !bg-primary !text-white !border-primary ${BTN_SM} shrink-0`}>
                  Salva
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Footer discreto */}
      <p className="text-center text-xs text-slate-500 max-w-4xl w-full mx-auto">
        Il timer continua anche se chiudi questa vista · premi <span className="ds-kbd">Esc</span> per tornare alla plancia
      </p>
    </div>,
    document.body
  );
}
