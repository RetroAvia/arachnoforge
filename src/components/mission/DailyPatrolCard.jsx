import React, { memo } from 'react';
import { Icon } from '../Icons.jsx';
import { QUEST_DIFFICULTY_META } from '../../utils/dailyPatrol.js';
import { formatInt } from '../../utils/format.js';
import { CARD, BADGE } from '../../utils/designSystem.js';

/**
 * Daily Patrol — card missioni giornaliere isolata in memo per evitare
 * re-render al tick 1 Hz del Tactical Timer.
 */
function DailyPatrolCard({ dailyQuests, questsDone, celebratingIds, dailyPatrolsCompleted = 0 }) {
  return (
    <div className={CARD}>
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-3">
          <span className="ds-icon-tile text-secondary">
            <Icon name="flag" className="w-[18px] h-[18px]" />
          </span>
          <div>
            <p className="ds-eyebrow">Daily Patrol</p>
            <h2 className="ds-h2">Missioni di oggi</h2>
          </div>
        </div>
        <span className="flex items-center gap-2">
          <span className={questsDone === dailyQuests.length && questsDone > 0 ? BADGE.green : BADGE.slate}>
            {questsDone}/{dailyQuests.length} completate
          </span>
          {dailyPatrolsCompleted > 0 && (
            <span className="hidden sm:inline text-xs text-slate-500 ds-num">{formatInt(dailyPatrolsCompleted)} a vita</span>
          )}
        </span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {dailyQuests.map((q) => {
          const diffMeta = QUEST_DIFFICULTY_META[q.difficulty] || QUEST_DIFFICULTY_META.EASY;
          const pct = Math.min(100, Math.round((q.currentProgress / Math.max(1, q.targetAmount)) * 100));
          const celebrating = celebratingIds.has(q.id);
          return (
            <div
              key={q.id}
              className={`relative rounded-xl border p-3.5 flex flex-col gap-3 transition-colors ${
                q.isCompleted ? 'border-emerald-400/30 bg-emerald-400/[0.05]' : 'border-line bg-surface'
              } ${celebrating ? 'af-quest-pop' : ''}`}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                    q.isCompleted ? 'border-emerald-400/40 text-emerald-300' : `${diffMeta.border} ${diffMeta.color}`
                  }`}
                >
                  <Icon name={q.isCompleted ? 'check' : q.icon} className="w-4 h-4" />
                </span>
                <span className={q.isCompleted ? BADGE.green : BADGE.amber}>+{q.xpReward} XP</span>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-100 leading-snug">{q.title}</p>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{q.description}</p>
              </div>
              <div className="mt-auto">
                <div className="ds-progress relative">
                  <span
                    className={`${q.isCompleted ? 'bg-emerald-400 af-quest-bar-complete relative' : diffMeta.solid || 'bg-secondary'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="flex items-center justify-between text-[11px] text-slate-500 mt-1.5 ds-num">
                  <span className={diffMeta.color}>{diffMeta.label}</span>
                  <span>
                    {Math.min(q.currentProgress, q.targetAmount)}/{q.targetAmount}
                  </span>
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default memo(DailyPatrolCard);
