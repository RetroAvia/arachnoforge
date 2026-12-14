import React from 'react';
import { Icon } from '../../components/Icons.jsx';
import { computeNodeTelemetry } from '../../utils/nodeTelemetry.js';
import { computeBossRollup } from '../../utils/nodeGraph.js';
import { FRICTION_LEVEL } from '../../utils/friction.js';
import { formatHoursMinutes, formatDateOnlyHuman, daysBetweenDateKeys, localDateKeyOf, todayDateOnlyKey } from '../../utils/dateUtils.js';
import { BADGE } from '../../utils/designSystem.js';

const FRICTION_STYLE = {
  [FRICTION_LEVEL.NON_MISURATO]: { badge: BADGE.slate, bar: 'bg-slate-600' },
  [FRICTION_LEVEL.SCORREVOLE]: { badge: BADGE.green, bar: 'bg-emerald-400' },
  [FRICTION_LEVEL.EQUILIBRATO]: { badge: BADGE.blue, bar: 'bg-secondary' },
  [FRICTION_LEVEL.OSTICO]: { badge: BADGE.red, bar: 'bg-primary' }
};

/**
 * V46 — Dossier dell'argomento ("Calm Precision"):
 * se il nodo è un Boss con sotto-argomenti, mostra il rollup aggregato
 * del capitolo (ore proprie vs figli, fonti, esercizi e memoria media)
 * evitando il doppio conteggio della teoria.
 */
export default function NodeDossierCard({ sfida, materia, calibration, sessionStats = null }) {
  if (!sfida) return null;
  const siblings = Array.isArray(materia?.sfide) ? materia.sfide : [];
  const rollup = computeBossRollup(sfida, siblings, calibration, null);
  const tel = computeNodeTelemetry(sfida, { calibration, materia, sessionStats });
  const { breakdown: b, friction, hours, exercises, memory, masteryLabel, readyGapText } = tel;
  const fStyle = FRICTION_STYLE[friction.level] || FRICTION_STYLE[FRICTION_LEVEL.NON_MISURATO];
  const rTodayPct = memory.retrievabilityToday != null ? Math.round(memory.retrievabilityToday * 100) : null;
  const rExamPct = memory.retrievabilityAtExam != null ? Math.round(memory.retrievabilityAtExam * 100) : null;

  const shownSvolti = rollup.isBoss ? rollup.eserciziSvolti : exercises.svolti;
  const shownMinimi = rollup.isBoss ? rollup.eserciziMinimi : exercises.minimi;
  const exPct = shownMinimi > 0 ? Math.min(100, Math.round((shownSvolti / shownMinimi) * 100)) : 0;
  const shownTotalHours = rollup.isBoss ? Math.round((rollup.totalFocusMinutes / 60) * 100) / 100 : hours.totale;
  const lastSessionKey = localDateKeyOf(sessionStats?.lastSessionAt);
  const idleDays =
    !rollup.isBoss && !b.completato && b.pagineStudiate > 0 && lastSessionKey
      ? daysBetweenDateKeys(lastSessionKey, todayDateOnlyKey())
      : null;

  return (
    <div className="rounded-xl border border-line bg-surface/55 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="ds-eyebrow flex items-center gap-1.5">
          <Icon name="radar" className="w-3.5 h-3.5 text-secondary" />
          {rollup.isBoss ? `Riepilogo capitolo · ${rollup.descendantCount} sotto-argomenti` : 'Dossier argomento'}
        </span>
        <span className="text-[11px] font-semibold text-slate-300">
          {rollup.isBoss ? `${rollup.completedDescendants}/${rollup.descendantCount} completati` : masteryLabel}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="ds-bento-tile p-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">Tempo investito</span>
            <span className="text-sm font-bold text-white ds-num">{formatHoursMinutes(shownTotalHours)}</span>
          </div>
          {rollup.isBoss ? (
            <>
              <p className="text-[11px] text-slate-400 ds-num">
                Proprio {formatHoursMinutes(rollup.ownFocusMinutes / 60)} · Figli {formatHoursMinutes(rollup.childrenFocusMinutes / 60)}
              </p>
              {rollup.pagineStudioTarget > 0 && (
                <p className="text-[11px] text-secondary ds-num">
                  Teoria: {rollup.pagineStudiate}/{rollup.pagineStudioTarget} pag. ({rollup.pagineStudioPct}%)
                </p>
              )}
              <p className="text-[11px] text-slate-500">
                {sfida.bossCountOwnStudio
                  ? `Revisione finale attiva (+${formatHoursMinutes(Number(sfida.oreStimate) || 0)})`
                  : 'Teoria conteggiata nei sotto-argomenti'}
              </p>
            </>
          ) : (
            <>
              <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-slate-400 ds-num">
                {hours.sintesi > 0 && <span className="text-accent">Sintesi {formatHoursMinutes(hours.sintesi)}</span>}
                {hours.studio > 0 && <span className="text-secondary">Teoria {formatHoursMinutes(hours.studio)}</span>}
                {hours.esercizi > 0 && <span className="text-cyan-300">Esercizi {formatHoursMinutes(hours.esercizi)}</span>}
                {hours.ripasso > 0 && <span className="text-emerald-300">Ripasso {formatHoursMinutes(hours.ripasso)}</span>}
                {hours.totale === 0 && <span className="text-slate-500">Nessuna sessione ancora</span>}
              </div>
              {b.pagineStudioTarget > 0 && (
                <p className="text-[11px] text-secondary ds-num">
                  Teoria: {b.pagineStudiate}/{b.pagineStudioTarget} pag. ({b.pagineStudioPct}%)
                </p>
              )}
              <p className="text-[11px] text-slate-500 ds-num">
                {b.completato && b.oreEffettiveStudio != null
                  ? `Studio reale ${formatHoursMinutes(b.oreEffettiveStudio)} vs ${formatHoursMinutes(Number(sfida.oreStimate) || 0)} stimati`
                  : b.teoriaPagineCompletate
                  ? 'Tutte le pagine coperte · pronto per active recall e chiusura'
                  : `Teoria prevista: ${formatHoursMinutes(b.oreStudioTotali)}${!b.completato ? ` · restano ${formatHoursMinutes(b.oreStudioResidueNette)}` : ''}`}
              </p>
            </>
          )}
        </div>

        <div className="ds-bento-tile p-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">{rollup.isBoss ? 'Criticità capitolo' : 'Osticità (auto)'}</span>
            <span className={`${fStyle.badge} !text-[10px] !py-0 !px-1.5`}>
              {rollup.isBoss && rollup.hardCount > 0 ? `${rollup.hardCount} ostici` : friction.label}
              {!rollup.isBoss && friction.score != null ? ` · ${friction.score}/100` : ''}
            </span>
          </div>
          {!rollup.isBoss && friction.score != null && (
            <div className="ds-progress !h-1">
              <span className={fStyle.bar} style={{ width: `${friction.score}%` }} />
            </div>
          )}
          <p className="text-[11px] text-slate-500 leading-snug">
            {rollup.isBoss
              ? rollup.fontiTotali > 0
                ? `Fonti capitolo: ${rollup.fontiFatte}/${rollup.fontiTotali} pagine snellite`
                : 'Tutte le metriche dei sotto-argomenti confluiscono qui.'
              : friction.reasons.length > 0
              ? friction.reasons.join(' · ')
              : 'Si calcola da quiz, esercizi, sessioni e ripassi FSRS.'}
          </p>
        </div>

        <div className="ds-bento-tile p-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">Esercizi svolti</span>
            <span className="text-xs font-semibold text-cyan-200 ds-num">
              {shownMinimi > 0 ? `${shownSvolti} / ${shownMinimi} minimi` : `${shownSvolti} svolti`}
            </span>
          </div>
          {shownMinimi > 0 && (
            <div className="ds-progress !h-1">
              <span className={shownSvolti >= shownMinimi ? 'bg-emerald-400' : 'bg-cyan-400'} style={{ width: `${exPct}%` }} />
            </div>
          )}
          <p className="text-[11px] text-slate-500 ds-num">
            {rollup.isBoss
              ? `${rollup.eserciziCorretti}/${shownSvolti || 0} corretti complessivi`
              : exercises.svolti > 0 && exercises.accuracyPct != null
              ? `Accuratezza ${exercises.accuracyPct}%${exercises.mancanti > 0 ? ` · ~${formatHoursMinutes(exercises.oreResidue)} per i ${exercises.mancanti} residui` : ''}`
              : exercises.minimi > 0
              ? `Stima ${formatHoursMinutes(b.oreEserciziTotali)} (${Math.round(exercises.mpe)} min/es)`
              : 'Nessun target minimo impostato'}
          </p>
        </div>

        <div className="ds-bento-tile p-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">{rollup.isBoss ? 'Memoria media FSRS' : 'Memoria FSRS'}</span>
            <span className="text-xs font-semibold text-emerald-300 ds-num">
              {rollup.isBoss
                ? rollup.avgRetrievability != null
                  ? `Media ${Math.round(rollup.avgRetrievability * 100)}%`
                  : 'In attesa'
                : rTodayPct != null
                ? `Oggi ${rTodayPct}%`
                : 'Non ancora chiuso'}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 ds-num leading-snug">
            {rollup.isBoss
              ? rollup.avgRetrievability != null
                ? 'Tenuta media sui sotto-argomenti già completati.'
                : 'Completa i sotto-argomenti per attivare i ripassi FSRS.'
              : memory.stabilityDays != null
              ? `Stabilità ${memory.stabilityDays} gg${rExamPct != null ? ` · All’esame ${rExamPct}%` : ''}${memory.nextReviewDate ? ` · Ripasso ${formatDateOnlyHuman(memory.nextReviewDate)}` : ''}`
              : b.teoriaPagineCompletate
              ? 'Pagine coperte al 100%: completa l’argomento per avviare subito il 1° ripasso FSRS.'
              : idleDays != null && idleDays >= 4
              ? `Fermo da ${idleDays} gg: fai 5 min di richiamo sulle ${b.pagineStudiate} pag. già studiate prima di proseguire.`
              : 'Completa lo studio per avviare la curva di oblio.'}
          </p>
          {!rollup.isBoss && <p className="text-[11px] text-slate-500 leading-snug">{readyGapText}</p>}
        </div>
      </div>
    </div>
  );
}
