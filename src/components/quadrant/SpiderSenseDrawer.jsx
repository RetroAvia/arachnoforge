import React, { memo } from 'react';
import Drawer from '../Drawer.jsx';
import EmptyState from '../EmptyState.jsx';
import { ReviewButtons } from '../../pages/quadrant-hub/SkillTreeNodes.jsx';
import { DIFFICULTY_META } from '../../utils/xpEngine.js';
import { reviewLoadByDate } from '../../utils/spiderSense.js';
import { BADGE } from '../../utils/designSystem.js';

/**
 * Drawer laterale con i ripassi Spider-Sense in sospeso da smaltire in blocco.
 */
function SpiderSenseDrawer({ open, onClose, upcomingReviews, materiePiano, onOpenNode, onReview }) {
  const reviewsDue = upcomingReviews.length;
  return (
    <Drawer
      open={open}
      onClose={onClose}
      eyebrow="Spider-Sense"
      title={reviewsDue === 0 ? 'Nessun ripasso in sospeso' : reviewsDue === 1 ? '1 ripasso in sospeso' : `${reviewsDue} ripassi in sospeso`}
      subtitle={reviewsDue > 0 ? 'Rispondi a mente, poi giudica com’è andata: il prossimo ripasso si sposta di conseguenza.' : undefined}
    >
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain af-scroll p-4 sm:p-5 space-y-2.5">
        {reviewsDue === 0 ? (
          <EmptyState variant="safe" title="La città è sicura." subtitle="Nessun ripasso in sospeso. Torna dopo aver completato nuovi argomenti." />
        ) : (
          upcomingReviews.map((r) => {
            const diffMeta = DIFFICULTY_META[r.difficulty] || DIFFICULTY_META.MEDIUM;
            const m = materiePiano.find((x) => x.id === r.materiaId);
            const nodo = (m?.sfide || []).find((x) => x.id === r.sfidaId) || null;
            return (
              <div key={r.sfidaId} className="rounded-xl border border-line bg-surface/70 p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenNode(r.materiaId, r.sfidaId);
                    }}
                    className="min-w-0 text-left group"
                    title="Apri l'argomento (appunti e interrogazione)"
                  >
                    <p className="text-sm font-medium break-words text-slate-100 group-hover:text-white">{r.sfidaNome}</p>
                    <p className="text-xs text-slate-500">{r.materiaNome}</p>
                  </button>
                  <span className={`${BADGE.slate} shrink-0`}>{diffMeta.label}</span>
                </div>
                <ReviewButtons
                  size="small"
                  sfida={nodo || r}
                  examDate={m?.examDate || null}
                  load={m ? reviewLoadByDate(m.sfide, r.sfidaId) : null}
                  onReview={(rating) => onReview(r.materiaId, r.sfidaId, rating)}
                />
              </div>
            );
          })
        )}
      </div>
    </Drawer>
  );
}

export default memo(SpiderSenseDrawer);
