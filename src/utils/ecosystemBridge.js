// =====================================================================
// ArachnoForge — src/utils/ecosystemBridge.js (V57.0)
// Ponte puro (zero React) verso Personal OS (Room OS), Vitruvian e RetroAvia-OS.
// =====================================================================

export function buildStudyRoomBrief({
  activeMateriaTitle = '',
  daysToNextExam = null,
  readinessScore = null,
  hour = new Date().getHours(),
} = {}) {
  const isLateNight = hour >= 22 || hour < 6;
  const lowReadiness = typeof readinessScore === 'number' && readinessScore > 0 && readinessScore < 50;

  let macroId = 'study-sprint';
  let label = 'Studio Focus';
  let reason = activeMateriaTitle
    ? `Prepara la stanza per studiare ${activeMateriaTitle}.`
    : 'Luce nitida e scrivania pronta per la sessione.';

  if (isLateNight) {
    macroId = 'night-stealth';
    label = 'Modalità Notte';
    reason = 'Fascia tarda: luci calde basse per proteggere il sonno.';
  } else if (lowReadiness) {
    macroId = 'cinema-complete';
    label = 'Decompressione';
    reason = `Readiness ${readinessScore}/100: sessione leggera con luci morbide.`;
  } else if (typeof daysToNextExam === 'number' && daysToNextExam >= 0 && daysToNextExam <= 7) {
    macroId = 'study-sprint';
    label = `Sprint Esame (-${daysToNextExam}g)`;
    reason = activeMateriaTitle
      ? `Volata finale su ${activeMateriaTitle}: massima concentrazione.`
      : 'Esame imminente: attiva illuminazione ad alta nitidezza.';
  }

  return {
    macroId,
    label,
    reason,
    activeMateriaTitle,
    daysToNextExam,
    readinessScore,
  };
}

export async function triggerPersonalOsStudyMacro(macroId = 'study-sprint') {
  try {
    const res = await fetch('http://127.0.0.1:3131/api/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'macro:run', macroId }),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) {
      return { ok: false, reason: `HTTP ${res.status}` };
    }
    return { ok: true, macroId };
  } catch (err) {
    return { ok: false, reason: err?.message || 'Personal OS locale non raggiungibile' };
  }
}
