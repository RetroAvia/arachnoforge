import React, { memo } from 'react';
import { Icon } from '../Icons.jsx';
import { nodeWorkBreakdown } from '../../utils/sintesiEngine.js';
import { computeInitialReview } from '../../utils/spiderSense.js';
import { planningExamDate } from '../../utils/appelli.js';
import { todayDateOnlyKey, daysBetweenDateKeys } from '../../utils/dateUtils.js';
import { INPUT_SM } from '../../utils/designSystem.js';
import { intero } from './debriefHelpers.js';

/**
 * Ripartizione dello studio sui sotto-argomenti di un Boss nel Debriefing.
 */
function BossStudioAllocationSection({
  minutes,
  figliBossAperti,
  calibration,
  materia,
  bossChildPages,
  setBossChildPages,
  bossChildWorked,
  setBossChildWorked,
  bossChildComplete,
  setBossChildComplete,
  bossAllocPreview,
  submitting
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <p className="text-[13px] font-medium text-slate-200 flex items-center gap-1.5">
          <Icon name="layers" className="w-3.5 h-3.5 text-secondary shrink-0" />
          Ripartisci sui sotto-argomenti del capitolo
        </p>
        <p className="text-xs text-slate-500 leading-relaxed">
          Indica quante pagine hai studiato (o segna su quali hai lavorato): i {minutes} min vengono ripartiti in proporzione sui sotto-argomenti invece di restare sul Boss.
        </p>
      </div>
      <div className="space-y-2 max-h-56 overflow-y-auto af-scroll pr-1">
        {figliBossAperti.map((child) => {
          const bChild = nodeWorkBreakdown(child, calibration, { materiaId: materia?.id || null });
          const tot = bChild.pagineStudioTarget;
          const fatte = bChild.pagineStudiate;
          const restano = bChild.pagineStudioResidue;
          const val = bossChildPages[child.id] ?? '';
          const oggiPag = intero(val);
          const worked = !!bossChildWorked[child.id] || oggiPag > 0;
          const canMarkDone = tot > 0 ? fatte + oggiPag >= tot : worked;
          const doneChecked = !!bossChildComplete[child.id];
          return (
            <div key={child.id} className="rounded-lg border border-line bg-panel px-3 py-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-200 truncate">{child.nome}</p>
                  <p className="text-[11px] text-slate-500 ds-num">
                    {tot > 0 ? `${fatte}/${tot} pag. studiate` : 'Senza pagine assegnate'}
                  </p>
                </div>
                {tot > 0 ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min={0}
                      max={restano || undefined}
                      step={1}
                      inputMode="numeric"
                      value={val}
                      disabled={submitting || restano === 0}
                      placeholder="0"
                      aria-label={`Pagine studiate su ${child.nome}`}
                      onChange={(e) => {
                        const v = e.target.value;
                        const pag = intero(v);
                        setBossChildPages((prev) => ({ ...prev, [child.id]: v }));
                        if (pag === 0) {
                          setBossChildComplete((prev) => ({ ...prev, [child.id]: false }));
                        } else if (tot > 0 && fatte + pag >= tot) {
                          setBossChildComplete((prev) => ({ ...prev, [child.id]: true }));
                        }
                      }}
                      className={`${INPUT_SM} !w-16 text-right ds-num`}
                    />
                    {restano > 0 && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          setBossChildPages((prev) => ({ ...prev, [child.id]: String(restano) }));
                          setBossChildComplete((prev) => ({ ...prev, [child.id]: true }));
                        }}
                        className="rounded-md border border-line bg-surface px-2 py-1 text-[11px] text-slate-300 hover:border-secondary/60 hover:text-secondary transition-colors"
                      >
                        Tutte
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    aria-pressed={worked}
                    onClick={() => {
                      setBossChildWorked((prev) => {
                        const next = !prev[child.id];
                        if (!next) setBossChildComplete((cPrev) => ({ ...cPrev, [child.id]: false }));
                        return { ...prev, [child.id]: next };
                      });
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors shrink-0 ${
                      worked
                        ? 'border-secondary/60 bg-secondary/15 text-secondary font-semibold'
                        : 'border-line bg-surface text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {worked ? 'Lavorato' : 'Ci ho lavorato'}
                  </button>
                )}
              </div>
              {canMarkDone && (() => {
                const todayKey = todayDateOnlyKey();
                const childSched = computeInitialReview(planningExamDate(materia), {
                  sfida: child,
                  todayKey
                });
                const childDays = Math.max(1, daysBetweenDateKeys(todayKey, childSched.nextReviewDate) ?? 1);
                return (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={submitting}
                      aria-pressed={doneChecked}
                      onClick={() => setBossChildComplete((prev) => ({ ...prev, [child.id]: !prev[child.id] }))}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
                        doneChecked
                          ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300 font-semibold'
                          : 'border-line bg-surface text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <Icon name="check" className="w-3 h-3" />
                      {doneChecked
                        ? `Verrà chiuso · 1° ripasso ${childDays <= 1 ? 'domani' : `fra ${childDays} gg`}`
                        : 'Chiudi · avvia ripassi'}
                    </button>
                  </div>
                );
              })()}
            </div>
          );
        })}
      </div>
      {bossAllocPreview.length > 0 && (
        <div className="rounded-lg border border-secondary/30 bg-secondary/[0.06] px-3 py-2 text-[11px] text-slate-300 ds-num">
          <span className="font-semibold text-secondary">Ripartizione automatica: </span>
          {bossAllocPreview
            .map((a) => {
              const c = figliBossAperti.find((x) => x.id === a.sfidaId);
              return `${c?.nome || a.sfidaId} ${a.minutes}′${a.pagineStudiate > 0 ? ` (+${a.pagineStudiate} pag.)` : ''}`;
            })
            .join(' · ')}
        </div>
      )}
    </div>
  );
}

export default memo(BossStudioAllocationSection);
