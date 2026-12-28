import React, { memo } from 'react';
import { Icon } from '../Icons.jsx';
import { FOCUS_QUALITY_META } from '../../utils/xpEngine.js';
import { RATING_ORDER, RATING_TONE } from './debriefHelpers.js';

const MENTAL_STATES = [
  { id: 'lucido', label: 'Lucido' },
  { id: 'stanco', label: 'Stanco' },
  { id: 'rimuginio', label: 'Rimuginio' },
  { id: 'sovraccarico', label: 'Sovraccarico' }
];

/**
 * Chiusura del Debriefing: stato mentale post-sessione, pensieri parcheggiati
 * e valutazione della concentrazione (1 / 2 / 3).
 */
function DebriefRatingSection({
  mentalState,
  setMentalState,
  parkedThoughts,
  onReleaseThoughts,
  isMultiTopicSession,
  multiMissingRecallIds,
  chiediRicordo,
  recall,
  bloccato,
  onPick
}) {
  return (
    <div>
      <p className="text-xs font-medium text-slate-400 mb-2">Stato mentale a fine sessione (opzionale · sync Vitruvian)</p>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {MENTAL_STATES.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setMentalState((prev) => (prev === s.id ? null : s.id))}
            className={`rounded-full border px-3 py-1 text-xs transition-colors ${
              mentalState === s.id
                ? 'border-secondary/60 bg-secondary/15 text-secondary font-medium'
                : 'border-line bg-surface text-slate-400 hover:text-slate-200'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
      {Array.isArray(parkedThoughts) && parkedThoughts.length > 0 && (
        <div className="mb-3 rounded-xl border border-amber-400/25 bg-amber-500/[0.06] px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="text-amber-200">
            Hai {parkedThoughts.length} {parkedThoughts.length === 1 ? 'pensiero parcheggiato' : 'pensieri parcheggiati'}.
          </span>
          {onReleaseThoughts && (
            <button
              type="button"
              onClick={() => onReleaseThoughts(parkedThoughts.map((t) => t.id))}
              className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
            >
              Lascia andare tutti
            </button>
          )}
        </div>
      )}
      <p className="text-sm font-semibold text-slate-100 mb-1">Com’è andata la concentrazione?</p>
      <p className="text-xs text-slate-500 mb-2.5">
        {isMultiTopicSession && multiMissingRecallIds.length > 0
          ? `Prima indica quanto ricordavi su ${multiMissingRecallIds.length === 1 ? '1 argomento' : `${multiMissingRecallIds.length} argomenti`} in ripasso.`
          : chiediRicordo && !recall
          ? 'Prima dimmi quanto ricordavi, qui sopra.'
          : 'Non cambia gli XP: è un dato per te e per K.A.R.E.N.'}
      </p>
      <div className="grid grid-cols-1 gap-2">
        {RATING_ORDER.map((quality, idx) => {
          const meta = FOCUS_QUALITY_META[quality];
          const tone = RATING_TONE[quality];
          return (
            <button
              key={quality}
              type="button"
              disabled={bloccato}
              onClick={() => onPick(quality)}
              style={{ animationDelay: `${idx * 50}ms` }}
              className="af-debrief-card group w-full flex items-center gap-3.5 rounded-xl border border-line bg-panel-2 px-4 py-3 text-left transition-colors hover:border-line-strong hover:bg-panel-3 disabled:opacity-40 disabled:pointer-events-none"
            >
              <span className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${tone.tile}`}>
                <Icon name={meta.icon} className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-slate-100">{meta.label}</span>
                <span className="block text-xs text-slate-400 mt-0.5">{meta.hint}</span>
              </span>
              <span className={`${tone.badge} shrink-0`}>{meta.badge}</span>
              <span className="hidden sm:inline-flex ds-kbd shrink-0">{idx + 1}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default memo(DebriefRatingSection);
