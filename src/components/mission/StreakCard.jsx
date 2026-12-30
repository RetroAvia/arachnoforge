import React, { memo } from 'react';
import { Icon } from '../Icons.jsx';
import { BADGE } from '../../utils/designSystem.js';
import { plurale } from '../../utils/format.js';
import { STREAK_DAY_MIN_MINUTES, IGNITION_MIN_MINUTES } from '../../utils/streakEngine.js';

/**
 * V60 — MOMENTUM FLESSIBILE (zero sensi di colpa):
 *  - Anche 5 minuti di Ignition proteggono il ritmo giornaliero.
 *  - Un blocco pieno da 25 min allunga la serie vera di studio.
 *  - Riposi settimanali liberi inclusi senza penalità.
 */
function StreakCard({ streak }) {
  if (!streak) return null;
  const dots = Array.from({ length: streak.riposiSettimana }, (_, i) => i < streak.riposiUsati);

  return (
    <div className="ds-card h-full flex flex-col justify-between space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`ds-icon-tile ${streak.viva && streak.streak > 0 ? 'text-accent' : 'text-slate-500'}`}>
            <Icon name="flame" className="w-[18px] h-[18px]" />
          </span>
          <div>
            <p className="ds-eyebrow">Momentum</p>
            <p className="text-xl font-bold text-white ds-num leading-tight">
              {plurale(streak.streak, 'giorno', 'giorni')}
            </p>
          </div>
        </div>
        {streak.validaOggi ? (
          <span className={BADGE.green}>
            <Icon name="check" className="w-3 h-3" />
            Giorno pieno
          </span>
        ) : streak.ignitionSavedToday ? (
          <span className={BADGE.cyan}>
            <Icon name="rocket" className="w-3 h-3" />
            Momentum salvo
          </span>
        ) : (
          <span className={BADGE.slate}>
            {streak.minutiMancanti} min a {STREAK_DAY_MIN_MINUTES}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
        <span className="flex items-center gap-2">
          Riposi della settimana
          <span className="flex items-center gap-1" aria-label={`${streak.riposiUsati} riposi usati su ${streak.riposiSettimana}`}>
            {dots.map((usato, i) => (
              <span key={i} className={`w-2 h-2 rounded-full ${usato ? 'bg-slate-500' : 'bg-secondary/70'}`} />
            ))}
          </span>
        </span>
        <span className="ds-num">
          {streak.riposiRimasti}/{streak.riposiSettimana} liberi
          {streak.scudi > 0 ? ` · ${plurale(streak.scudi, 'scudo', 'scudi')}` : ''}
        </span>
      </div>

      <p className="text-xs text-slate-400 leading-relaxed pt-3 border-t border-line">
        {streak.validaOggi
          ? 'Ritmo consolidato per oggi. Anche nei giorni difficili, bastano 5 minuti di Avvio per mantenere il contatto.'
          : streak.ignitionSavedToday
            ? `Hai già salvato il ritmo con almeno ${IGNITION_MIN_MINUTES} minuti di Avvio. Se vuoi puoi proseguire verso i ${STREAK_DAY_MIN_MINUTES} min, altrimenti va benissimo così.`
            : `Anche solo ${IGNITION_MIN_MINUTES} minuti di Avvio salvano il Momentum di oggi senza sensi di colpa. I giorni di riposo settimanali restano protetti.`}
      </p>
    </div>
  );
}

export default memo(StreakCard);
