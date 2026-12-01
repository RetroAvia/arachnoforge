/**
 * Friction Analytics: Frizione = (Fallimenti / (Successi + Fallimenti)) * 100
 * Ritorna 0 quando non ci sono ancora tentativi, per evitare NaN.
 */
export function computeFriction(tentativiSuccessi = 0, tentativiFalliti = 0) {
  const totale = tentativiSuccessi + tentativiFalliti;
  if (totale === 0) return 0;
  return Math.round((tentativiFalliti / totale) * 1000) / 10;
}

export const BOUNTY_FRICTION_THRESHOLD = 60;

export function isBountyTarget(sfida) {
  return computeFriction(sfida.tentativiSuccessi, sfida.tentativiFalliti) > BOUNTY_FRICTION_THRESHOLD;
}

export const FRICTION_LEVEL = {
  NON_MISURATO: 'NON_MISURATO',
  SCORREVOLE: 'SCORREVOLE',
  EQUILIBRATO: 'EQUILIBRATO',
  OSTICO: 'OSTICO'
};

/**
 * V45 — Valutazione automatica dell'attrito ("osticità") di un singolo nodo
 * incrociando tutti i segnali reali presenti senza mai inventare valori:
 *  - memoria / Spider-Sense (lapses, fallimenti, difficoltà FSRS) — peso 0.35
 *  - esiti quiz / interrogazioni orali — peso 0.25
 *  - errori negli esercizi svolti — peso 0.25
 *  - attrito di sessione (sessioni DISTRACTED o studio molto oltre stima) — peso 0.15
 */
export function computeNodeFriction(sfida, sessionStats = null) {
  if (!sfida || typeof sfida !== 'object') {
    return { score: null, level: FRICTION_LEVEL.NON_MISURATO, label: 'Da misurare', signalsCount: 0, reasons: [] };
  }

  const signals = [];
  const reasons = [];

  // 1. Segnale Memoria / Spider-Sense
  const succ = Math.max(0, Number(sfida.tentativiSuccessi) || 0);
  const fail = Math.max(0, Number(sfida.tentativiFalliti) || 0);
  const lapses = Math.max(0, Number(sfida.srsLapses) || 0);
  const hasReviews = (Number(sfida.reviewCount) || 0) > 0 || succ + fail > 0 || lapses > 0;
  if (hasReviews) {
    const baseFailPct = succ + fail > 0 ? (fail / (succ + fail)) * 100 : 0;
    const lapsePenalty = Math.min(35, lapses * 14);
    const fsrsDiff = Number.isFinite(Number(sfida.srsDifficulty)) ? ((Number(sfida.srsDifficulty) - 1) / 9) * 100 : null;
    const memScore =
      fsrsDiff != null
        ? Math.min(100, Math.round(baseFailPct * 0.55 + fsrsDiff * 0.45 + lapsePenalty * 0.4))
        : Math.min(100, Math.round(baseFailPct + lapsePenalty * 0.5));
    signals.push({ weight: 0.35, value: memScore });
    if (lapses > 0) reasons.push(`${lapses} ${lapses === 1 ? 'ricaduta' : 'ricadute'} nei ripassi`);
    else if (fail > 0 && baseFailPct >= 35) reasons.push(`${Math.round(baseFailPct)}% ripassi difficili`);
  }

  // 2. Segnale Quiz / Orale
  const quizEsiti = Array.isArray(sfida.quizEsiti) ? sfida.quizEsiti : [];
  let qTot = 0;
  let qMiss = 0;
  quizEsiti.forEach((q) => {
    if (!q) return;
    const s = Math.max(0, Number(q.sapevo) || 0);
    const p = Math.max(0, Number(q.parziale) || 0);
    const n = Math.max(0, Number(q.no) || 0);
    qTot += s + p + n;
    qMiss += n + 0.5 * p;
  });
  if (qTot >= 2) {
    const quizScore = Math.min(100, Math.round((qMiss / qTot) * 100));
    signals.push({ weight: 0.25, value: quizScore });
    if (quizScore >= 40) reasons.push(`${quizScore}% lacune nei quiz/orali`);
  }

  // 3. Segnale Errori Esercizi
  const exList = Array.isArray(sfida.esercizi) ? sfida.esercizi : [];
  let exFatti = 0;
  let exCorretti = 0;
  exList.forEach((e) => {
    if (!e) return;
    const f = Math.max(0, Number(e.fatti) || 0);
    const c = Math.max(0, Math.min(f, Number(e.corretti) || 0));
    exFatti += f;
    exCorretti += c;
  });
  if (exFatti >= 3) {
    const errPct = Math.round(((exFatti - exCorretti) / exFatti) * 100);
    signals.push({ weight: 0.25, value: Math.min(100, errPct) });
    if (errPct >= 35) reasons.push(`${errPct}% errori negli esercizi`);
  }

  // 4. Segnale Attrito di Sessione (distrazione / sforamento forte sulla stima)
  const sessCount = Math.max(0, Number(sessionStats?.count) || 0);
  const distractedCount = Math.max(0, Number(sessionStats?.distractedCount) || 0);
  const studioHours = (Number(sfida.focusMinutesStudio) || 0) / 60;
  const estHours = Number(sfida.oreStimate) || 0;
  const overRatio = estHours > 0 && studioHours > estHours * 1.4 ? Math.min(100, Math.round(((studioHours / estHours) - 1) * 60)) : 0;
  if (sessCount >= 2 || overRatio >= 35) {
    const distractedPct = sessCount >= 2 ? (distractedCount / sessCount) * 100 : 0;
    const sessScore = Math.min(100, Math.round(Math.max(distractedPct, overRatio * 0.85)));
    signals.push({ weight: 0.15, value: sessScore });
    if (sessCount >= 2 && distractedPct >= 30) reasons.push(`${Math.round(distractedPct)}% sessioni distratte`);
    else if (overRatio >= 40) reasons.push('tempi molto oltre la stima');
  }

  if (signals.length === 0) {
    return { score: null, level: FRICTION_LEVEL.NON_MISURATO, label: 'Da misurare', signalsCount: 0, reasons: [] };
  }

  const totalW = signals.reduce((s, x) => s + x.weight, 0);
  const score = Math.min(100, Math.max(0, Math.round(signals.reduce((s, x) => s + x.value * (x.weight / totalW), 0))));
  const level =
    score >= 55 ? FRICTION_LEVEL.OSTICO : score >= 25 ? FRICTION_LEVEL.EQUILIBRATO : FRICTION_LEVEL.SCORREVOLE;
  const label =
    level === FRICTION_LEVEL.OSTICO ? 'Ostico' : level === FRICTION_LEVEL.EQUILIBRATO ? 'Equilibrato' : 'Scorrevole';

  if (reasons.length === 0 && level === FRICTION_LEVEL.SCORREVOLE) {
    reasons.push('Avanzamento fluido su quiz, esercizi e memoria');
  }

  return { score, level, label, signalsCount: signals.length, reasons: reasons.slice(0, 2) };
}
