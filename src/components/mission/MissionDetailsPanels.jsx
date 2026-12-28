import React, { memo } from 'react';
import { Icon } from '../Icons.jsx';
import { CARD, BADGE } from '../../utils/designSystem.js';

/**
 * Pannelli collassabili di briefing K.A.R.E.N., riduzione carico e piano argomenti live.
 */
function MissionDetailsPanels({
  karenBriefingToday,
  karenDirectivesToday,
  karenBriefingFallback,
  karenScanning,
  karenError,
  staticBriefing,
  liveStudyFocus,
  planRefreshFeedback,
  planRefreshMessage,
  onRefreshStudyPlan
}) {
  return (
    <>
      <div className={`${CARD} flex items-start gap-3.5`}>
        <span className="ds-icon-tile text-secondary">
          <Icon name="radar" className="w-[18px] h-[18px]" />
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
            <p className="ds-eyebrow">{karenBriefingToday ? 'K.A.R.E.N. · Daily Briefing' : 'Daily Briefing'}</p>
            {karenBriefingToday && karenBriefingFallback && (
              <span className={BADGE.amber} title="Karen non era raggiungibile: direttive calcolate dall’app. Rigenera dalla Suit Telemetry.">
                Piano di ripiego
              </span>
            )}
            {karenDirectivesToday?.study_window?.label && (
              <span className={BADGE.blue}>
                <Icon name="clock" className="w-3 h-3" />
                Picco cognitivo: {karenDirectivesToday.study_window.label}
              </span>
            )}
          </div>
          {karenBriefingToday ? (
            <>
              <p className="text-[15px] text-slate-200 leading-relaxed">“{karenBriefingToday.briefing_text}”</p>
              {karenBriefingToday.tactical_advice && (
                <p className="text-sm text-secondary mt-2 leading-relaxed">{karenBriefingToday.tactical_advice}</p>
              )}
            </>
          ) : (
            <p className="text-[15px] text-slate-300 leading-relaxed italic">“{staticBriefing}”</p>
          )}
        </div>
      </div>

      {karenDirectivesToday?.mission_control?.load_adjustment_pct < 0 && (
        <div className="rounded-xl border border-accent/30 bg-accent/[0.06] px-4 py-3 flex items-start gap-3">
          <Icon name="bolt" className="w-4 h-4 text-accent mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-accent">
              Karen consiglia {karenDirectivesToday.mission_control.load_adjustment_pct}% di carico oggi
            </p>
            {karenDirectivesToday.mission_control.rationale && (
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">{karenDirectivesToday.mission_control.rationale}</p>
            )}
          </div>
        </div>
      )}

      {karenDirectivesToday?.study_focus && (liveStudyFocus.primary || liveStudyFocus.exhausted) && (
        <div className={`${CARD} flex items-start gap-3.5`}>
          <span className="ds-icon-tile text-secondary">
            <Icon name="target" className="w-[18px] h-[18px]" />
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
              <p className="ds-eyebrow">Piano argomenti di oggi</p>
              <button
                type="button"
                onClick={onRefreshStudyPlan}
                disabled={karenScanning}
                className="ds-btn ds-btn-quiet ds-btn-sm !px-2"
                title="Chiede a K.A.R.E.N. una nuova valutazione completa del piano di oggi"
              >
                <Icon name="refresh" className={`w-3.5 h-3.5 ${karenScanning ? 'animate-spin' : ''}`} />
                {karenScanning ? 'Aggiornamento…' : 'Aggiorna piano'}
              </button>
            </div>
            {planRefreshFeedback === 'success' && <p className="text-xs text-emerald-300 mb-1.5">Piano rivalutato da K.A.R.E.N.</p>}
            {planRefreshFeedback === 'fallback' && (
              <p className="text-xs text-accent mb-1.5">{planRefreshMessage || 'K.A.R.E.N. non ha risposto: piano di ripiego sulle materie di oggi. Riprova fra qualche minuto.'}</p>
            )}
            {planRefreshFeedback === 'error' && (
              <p className="text-xs text-primary mb-1.5">{karenError || 'Rigenerazione non riuscita — riprova.'}</p>
            )}
            {liveStudyFocus.primary ? (
              <>
                {liveStudyFocus.promoted && (
                  <p className="text-xs text-accent mb-1 flex items-center gap-1">
                    <Icon name="bolt" className="w-3 h-3" />
                    Argomento precedente completato: promossa la prossima opzione
                  </p>
                )}
                <p className="text-sm font-semibold text-white">
                  {liveStudyFocus.primary.argomento}
                  <span className="text-slate-500 font-normal"> — {liveStudyFocus.primary.materia}</span>
                </p>
                {liveStudyFocus.primary.rationale && (
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{liveStudyFocus.primary.rationale}</p>
                )}
                {liveStudyFocus.primary.metodo && (
                  <p className="text-sm text-secondary mt-2 leading-relaxed">{liveStudyFocus.primary.metodo}</p>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-300 leading-relaxed">
                Piano di oggi completato: nessun altro argomento o ripasso in sospeso fra quelli proposti. “Aggiorna piano” per una nuova valutazione.
              </p>
            )}
            {liveStudyFocus.otherOpenOptions.length > 0 && (
              <div className="mt-3 pt-3 border-t border-line space-y-1.5">
                <p className="ds-eyebrow">Altre opzioni</p>
                {liveStudyFocus.otherOpenOptions.map((o, i) => (
                  <p key={o.sfidaId || `${o.materiaId || 'opt'}-${i}`} className="text-xs text-slate-400 leading-relaxed">
                    <span className="text-slate-200 font-medium">{o.argomento}</span> · {o.materia}
                  </p>
                ))}
              </div>
            )}
            {liveStudyFocus.ripassiDaNonSaltare.length > 0 && (
              <div className="mt-3 pt-3 border-t border-line space-y-1.5">
                <p className="ds-eyebrow">Ripassi da non saltare</p>
                {liveStudyFocus.ripassiDaNonSaltare.map((r, idx) => (
                  <p key={`${r.sfidaId || r.materia}-${r.argomento}-${idx}`} className="text-xs text-slate-400 leading-relaxed">
                    <span className="text-slate-200 font-medium">{r.argomento}</span> ({r.materia}): {r.nota}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default memo(MissionDetailsPanels);
