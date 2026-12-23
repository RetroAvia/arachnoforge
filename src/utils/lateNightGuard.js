// =====================================================================
// ArachnoForge — src/utils/lateNightGuard.js (V52)
// Protezione morbida contro lo studio oltre la finestra serale e dopo
// mezzanotte (dove il consolidamento mnemonico e il recupero crollano).
// Modulo PURO: nessun React, nessun accesso a storage o rete.
// =====================================================================
import { timeStringToMinutes } from './googleCalendar.js';

export function evaluateLateNightGuard({ nowDate = new Date(), studyWindowEnd = '23:00' } = {}) {
  const safeEnd = typeof studyWindowEnd === 'string' && /^\d{2}:\d{2}$/.test(studyWindowEnd) ? studyWindowEnd : '23:00';
  const endMin = timeStringToMinutes(safeEnd) ?? 23 * 60;
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();

  if (nowMin >= 0 && nowMin < 5 * 60) {
    return {
      active: true,
      severity: 'hard',
      studyWindowEnd: safeEnd,
      title: 'Studio dopo mezzanotte',
      message:
        'Dopo le 00:00 il recupero e il consolidamento della memoria crollano. Meglio chiudere la giornata ora e ripartire fresco domani.'
    };
  }

  if (nowMin >= endMin) {
    return {
      active: true,
      severity: 'soft',
      studyWindowEnd: safeEnd,
      title: `Oltre la finestra di studio (${safeEnd})`,
      message:
        'Hai superato l’orario di fine studio. Conviene fare solo un ripasso leggero (Anki 10 min) o chiudere la giornata.'
    };
  }

  return {
    active: false,
    severity: null,
    studyWindowEnd: safeEnd,
    title: null,
    message: null
  };
}
