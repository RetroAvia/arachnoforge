import React, { memo } from 'react';
import { Icon } from '../Icons.jsx';
import EmptyState from '../EmptyState.jsx';
import { CARD_NOPAD, BADGE } from '../../utils/designSystem.js';

/**
 * Spider-Sense Schedule — riepilogo below-the-fold di tutti i ripassi tracciati per materia.
 */
function SpiderSenseScheduleCard({ scheduleGroups, reviewsDue, totalTrackedCount, onOpenNode }) {
  return (
    <section className={`${CARD_NOPAD} af-cv-section`} aria-label="Spider-Sense Schedule">
      <div className="flex items-center justify-between flex-wrap gap-3 px-4 sm:px-5 py-3.5 border-b border-line">
        <div className="flex items-center gap-3 min-w-0">
          <span className="ds-icon-tile text-secondary">
            <Icon name="radar" className="w-[18px] h-[18px]" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-white">Spider-Sense Schedule</h2>
            <p className="text-xs text-slate-500">Quando torna ogni argomento già studiato, materia per materia.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {reviewsDue > 0 && <span className={BADGE.amber}>{reviewsDue} da ripassare ora</span>}
          <span className={BADGE.slate}>{totalTrackedCount} tracciati</span>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        {scheduleGroups.length === 0 ? (
          <EmptyState
            variant="radar"
            compact
            title="Nessun argomento tracciato"
            subtitle="Completa il primo argomento di uno Skill Tree: da lì lo Spider-Sense ti dirà quando ripassarlo."
          />
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-5">
            {scheduleGroups.map((group) => (
              <div key={group.materiaId} className="min-w-0">
                <p className="text-xs font-semibold text-slate-400 mb-2 truncate">{group.materiaNome}</p>
                <div className="flex flex-wrap gap-1.5">
                  {group.items.map((item) => {
                    const overdue = item.daysUntil < 0;
                    const dueToday = item.daysUntil === 0;
                    const urgent = overdue || dueToday;
                    return (
                      <button
                        key={item.sfidaId}
                        type="button"
                        onClick={() => onOpenNode(item.materiaId, item.sfidaId)}
                        className={`inline-flex items-center gap-1.5 max-w-full rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                          urgent
                            ? 'border-accent/35 bg-accent/[0.08] text-slate-100 hover:border-accent/60'
                            : 'border-line bg-surface text-slate-300 hover:border-line-strong hover:text-white'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${urgent ? 'bg-accent' : 'bg-secondary/70'}`} aria-hidden="true" />
                        <span className="min-w-0 truncate">{item.sfidaNome}</span>
                        <span className={`shrink-0 ds-num ${urgent ? 'text-accent' : 'text-slate-500'}`}>
                          {overdue ? `scaduto da ${Math.abs(item.daysUntil)} gg` : dueToday ? 'oggi' : `tra ${item.daysUntil} gg`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export default memo(SpiderSenseScheduleCard);
