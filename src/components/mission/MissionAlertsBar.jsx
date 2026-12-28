import React, { memo } from 'react';
import { Icon } from '../Icons.jsx';
import { goTo, ROUTES } from '../../hooks/useArachnoForgeRouter.js';
import { BTN_SECONDARY, BTN_GHOST, BTN_SM } from '../../utils/designSystem.js';

/**
 * Barra controlli rapidi di MissionControl: Giornata No, Exam Sprint Shield e promemoria fissati.
 */
export const MissionStatusStrip = memo(function MissionStatusStrip({
  recoveryDayActive,
  onToggleRecoveryDay,
  sprintShieldDays,
  nextExam,
  pinnedRemindersToday,
  remindersBarOpen,
  onToggleRemindersBar
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={recoveryDayActive}
          onClick={onToggleRecoveryDay}
          className={`ds-btn ds-btn-sm ${recoveryDayActive ? 'ds-btn-secondary' : 'ds-btn-ghost'}`}
          title="Riduce la capacità di oggi al 35% senza farti sentire in ritardo"
        >
          <Icon name="heart" className={`w-3.5 h-3.5 ${recoveryDayActive ? 'text-secondary' : 'text-slate-400'}`} />
          {recoveryDayActive ? 'Giornata No attiva (35%)' : 'Giornata No / Ricalibra'}
        </button>

        {sprintShieldDays !== null && nextExam && (
          <button
            type="button"
            onClick={() => goTo(ROUTES.QUADRANT_HUB)}
            className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs text-accent hover:bg-accent/15 transition-colors"
          >
            <Icon name="shield" className="w-3.5 h-3.5 shrink-0" />
            <span className="font-semibold">
              Exam Sprint Shield · {nextExam.nome} ({sprintShieldDays === 0 ? 'OGGI' : sprintShieldDays === 1 ? 'domani' : `−${sprintShieldDays}g`})
            </span>
          </button>
        )}

        {pinnedRemindersToday.length > 0 && (
          <button
            type="button"
            aria-expanded={remindersBarOpen}
            onClick={onToggleRemindersBar}
            className="ds-btn ds-btn-ghost ds-btn-sm ml-auto"
          >
            <Icon name="pin" className="w-3.5 h-3.5 text-accent" />
            Da ricordare oggi ({pinnedRemindersToday.length})
            <Icon name="chevronDown" className={`w-3.5 h-3.5 transition-transform ${remindersBarOpen ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>

      {remindersBarOpen && pinnedRemindersToday.length > 0 && (
        <div className="ds-well p-3.5 space-y-2">
          <p className="ds-eyebrow text-accent flex items-center gap-1.5">
            <Icon name="pin" className="w-3.5 h-3.5" />
            Promemoria fissati · {pinnedRemindersToday[0].materiaNome}
          </p>
          <ul className="space-y-1.5 text-xs text-slate-200">
            {pinnedRemindersToday.map((rem) => (
              <li key={rem.id} className="flex items-start gap-2">
                <span className="text-accent font-bold">·</span>
                <span>
                  <strong className="text-slate-100">{rem.sfidaNome}:</strong> {rem.text}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
});

/**
 * Banner di guardia notturna e richiamo esercizi sopra la NowCard (solo in idle).
 */
export const MissionIdleNudges = memo(function MissionIdleNudges({
  lateNightGuard,
  lateNightDismissed,
  onCloseDay,
  onDismissLateNight,
  practiceNudge,
  onStartPracticeNudge
}) {
  return (
    <>
      {lateNightGuard.active && !lateNightDismissed && (
        <div
          className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            lateNightGuard.severity === 'hard'
              ? 'border-primary/50 bg-primary/10'
              : 'border-accent/40 bg-accent/10'
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <p className={`text-xs font-semibold flex items-center gap-1.5 ${lateNightGuard.severity === 'hard' ? 'text-primary' : 'text-accent'}`}>
              <Icon name="moon" className="w-3.5 h-3.5 shrink-0" />
              {lateNightGuard.title}
            </p>
            <p className="text-xs text-slate-300 leading-relaxed">{lateNightGuard.message}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button type="button" onClick={onCloseDay} className={`${BTN_SECONDARY} ${BTN_SM}`}>
              Chiudi la giornata
            </button>
            <button type="button" onClick={onDismissLateNight} className={`${BTN_GHOST} ${BTN_SM}`}>
              Continua comunque
            </button>
          </div>
        </div>
      )}

      {practiceNudge && (
        <div className="rounded-xl border border-secondary/35 bg-secondary/[0.07] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-semibold text-secondary flex items-center gap-1.5">
              <Icon name="target" className="w-3.5 h-3.5 shrink-0" />
              Richiamo Esercizi · {practiceNudge.materiaNome}
            </p>
            <p className="text-xs text-slate-300 leading-relaxed">{practiceNudge.message}</p>
          </div>
          <button
            type="button"
            onClick={onStartPracticeNudge}
            className={`${BTN_SECONDARY} ${BTN_SM} shrink-0`}
          >
            <Icon name="play" className="w-3 h-3" />
            Avvia 30m Esercizi
          </button>
        </div>
      )}
    </>
  );
});
