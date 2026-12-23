import React, { memo } from 'react';
import { Icon } from '../Icons.jsx';
import { CARD } from '../../utils/designSystem.js';

/**
 * Daily Protocols — card ricarica Stamina isolata in memo per evitare
 * re-render al tick 1 Hz del Tactical Timer.
 */
function DailyProtocolsCard({ quickQuests, completedTodayIds, onTrigger, onAddOpen, onDeleteTarget }) {
  const completedSet = completedTodayIds instanceof Set ? completedTodayIds : new Set(completedTodayIds || []);
  return (
    <div className={CARD}>
      <div className="flex items-center justify-between mb-3.5">
        <div className="flex items-center gap-3">
          <span className="ds-icon-tile text-secondary">
            <Icon name="bolt" className="w-[18px] h-[18px]" />
          </span>
          <div>
            <p className="ds-eyebrow">Ricarica Stamina</p>
            <h2 className="ds-h2">Daily Protocols</h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onAddOpen}
          className="ds-icon-btn"
          aria-label="Aggiungi Daily Protocol"
          title="Aggiungi un protocollo"
        >
          <Icon name="plus" className="w-5 h-5" />
        </button>
      </div>
      <div className="space-y-2">
        {(Array.isArray(quickQuests) ? quickQuests : []).map((q) => {
          const usedToday = completedSet.has(q.id);
          return (
            <div key={q.id} className="group flex items-center gap-2">
              <button
                type="button"
                onClick={() => onTrigger(q.id, usedToday)}
                disabled={usedToday}
                aria-disabled={usedToday}
                className="flex-1 min-w-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm hover:border-secondary/40 hover:bg-panel-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-line disabled:hover:bg-surface"
              >
                <span className="flex items-center gap-2.5 min-w-0 flex-1 basis-[150px]">
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                      usedToday ? 'border-emerald-400 bg-emerald-400/20 text-emerald-300' : 'border-slate-600'
                    }`}
                  >
                    {usedToday && <Icon name="check" className="w-3 h-3" strokeWidth={2.4} />}
                  </span>
                  <span className={`text-left min-w-0 leading-snug ${usedToday ? 'text-slate-400 line-through decoration-slate-600' : 'text-slate-200'}`}>
                    {q.nome}
                  </span>
                </span>
                <span className="flex items-center gap-2 shrink-0 text-xs font-semibold ds-num">
                  <span className="text-secondary">+{q.staminaReward} Stamina</span>
                  {q.xpReward > 0 && <span className="text-accent">+{q.xpReward} XP</span>}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteTarget(q)}
                className="ds-icon-btn opacity-60 group-hover:opacity-100 hover:!text-primary"
                aria-label={`Elimina protocollo ${q.nome}`}
              >
                <Icon name="trash" className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default memo(DailyProtocolsCard);
