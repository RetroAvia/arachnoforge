import { FOCUS_QUALITY } from '../../utils/xpEngine.js';
import { REVIEW_RATING } from '../../utils/spiderSense.js';
import { BADGE } from '../../utils/designSystem.js';

export const RATING_ORDER = [FOCUS_QUALITY.FLOW, FOCUS_QUALITY.NORMAL, FOCUS_QUALITY.DISTRACTED];
export const RECALL_ORDER = [REVIEW_RATING.AGAIN, REVIEW_RATING.HARD, REVIEW_RATING.MEDIUM, REVIEW_RATING.EASY];

/** Colori della valutazione (V42: un dato per te, non più un moltiplicatore di XP). */
export const RATING_TONE = {
  [FOCUS_QUALITY.FLOW]: { tile: 'bg-primary/10 text-primary', badge: BADGE.red },
  [FOCUS_QUALITY.NORMAL]: { tile: 'bg-secondary/10 text-secondary', badge: BADGE.blue },
  [FOCUS_QUALITY.DISTRACTED]: { tile: 'bg-accent/10 text-accent', badge: BADGE.amber }
};

/** Intero ≥ 0 da un campo di testo (vuoto = 0). */
export const intero = (v) => Math.max(0, Math.round(Number(v) || 0));

export const giorniLabel = (n) => (n <= 1 ? 'domani' : `fra ${n}\u00a0g`);
