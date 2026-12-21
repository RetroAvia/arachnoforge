// =====================================================================
// ArachnoForge — src/utils/nodeTelemetry.js (V45)
// Dossier automatico per singolo argomento (Web-Matrix):
//  - ore accumulate divise per attività (Sintesi / Teoria / Esercizi / Ripasso)
//  - attrito automatico multi-segnale (`computeNodeFriction`)
//  - target esercizi & accuratezza
//  - stabilità FSRS, ricordo oggi, ricordo proiettato alla data d'esame e padronanza
// =====================================================================
import { nodeWorkBreakdown } from './sintesiEngine.js';
import { computeNodeFriction } from './friction.js';
import { nodeRetrievability, retrievability } from './spiderSense.js';
import { planningExamDate } from './appelli.js';
import { daysBetweenDateKeys, localDateKeyOf, todayDateOnlyKey } from './dateUtils.js';
import { PERSISTED_STATUS } from './skillTree.js';

export const NODE_MASTERY = {
  DA_AVVIARE: 'DA_AVVIARE',
  IN_CORSO: 'IN_CORSO',
  SOLIDO: 'SOLIDO',
  DA_CONSOLIDARE: 'DA_CONSOLIDARE',
  PRONTO_ESAME: 'PRONTO_ESAME'
};

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Indicizza una sola volta lo `starLog` per `sfidaId` (O(N)), evitando
 * scansioni ripetute ad ogni render delle card dello Skill Tree.
 */
export function indexStarLogBySfida(starLog) {
  const map = new Map();
  (Array.isArray(starLog) ? starLog : []).forEach((e) => {
    if (!e || e.type !== 'FOCUS_SESSION') return;
    const ids = new Set();
    if (Array.isArray(e.allocations) && e.allocations.length > 0) {
      e.allocations.forEach((a) => {
        if (a && typeof a.sfidaId === 'string' && a.sfidaId) ids.add(a.sfidaId);
      });
    }
    if (ids.size === 0 && typeof e.sfidaId === 'string' && e.sfidaId) {
      ids.add(e.sfidaId);
    }
    if (ids.size === 0) return;
    const ts = e.timestamp || e.dateKey || null;
    ids.forEach((id) => {
      const prev = map.get(id) || {
        count: 0,
        distractedCount: 0,
        flowCount: 0,
        manualCount: 0,
        lastSessionAt: null
      };
      prev.count += 1;
      if (e.quality === 'DISTRACTED') prev.distractedCount += 1;
      if (e.quality === 'FLOW') prev.flowCount += 1;
      if (e.manual) prev.manualCount += 1;
      if (ts && (!prev.lastSessionAt || ts > prev.lastSessionAt)) prev.lastSessionAt = ts;
      map.set(id, prev);
    });
  });
  return map;
}

/**
 * Carta d'identità completa e viva di un singolo nodo.
 */
export function computeNodeTelemetry(
  sfida,
  { calibration = null, materia = null, todayKey = todayDateOnlyKey(), sessionStats = null } = {}
) {
  const breakdown = nodeWorkBreakdown(sfida, calibration, { materiaId: materia?.id || null });
  const friction = computeNodeFriction(sfida, sessionStats);

  const oreSintesi = round2((Number(sfida?.focusMinutesSintesi) || 0) / 60);
  const oreStudio = round2((Number(sfida?.focusMinutesStudio) || 0) / 60);
  const oreEsercizi = breakdown.oreEserciziTracciate;
  const oreRipasso = round2((Number(sfida?.minutiRipasso) || 0) / 60);
  const sommaSplit = round2(oreSintesi + oreStudio + oreEsercizi + oreRipasso);
  const focusTotOre = round2((Number(sfida?.focusMinutes) || 0) / 60);
  const oreTotaliInvestite = round2(Math.max(sommaSplit, focusTotOre));

  const completato = sfida?.status === PERSISTED_STATUS.COMPLETED;
  const rToday = nodeRetrievability(sfida, todayKey);
  const examDate = materia ? planningExamDate(materia, todayKey) : null;
  let rAtExam = null;
  if (completato && examDate && examDate >= todayKey && Number(sfida?.srsStability) > 0) {
    const baseKey = localDateKeyOf(sfida.lastReviewedAt || sfida.completionTimestamp) || todayKey;
    const daysToExamFromLast = Math.max(0, daysBetweenDateKeys(baseKey, examDate) || 0);
    rAtExam = Math.round(retrievability(daysToExamFromLast, Number(sfida.srsStability)) * 100) / 100;
  }

  const memory = {
    stabilityDays: Number.isFinite(Number(sfida?.srsStability)) ? Math.round(Number(sfida.srsStability) * 10) / 10 : null,
    difficulty: Number.isFinite(Number(sfida?.srsDifficulty)) ? Math.round(Number(sfida.srsDifficulty) * 10) / 10 : null,
    lapses: Math.max(0, Number(sfida?.srsLapses) || 0),
    reviewCount: Math.max(0, Number(sfida?.reviewCount) || 0),
    retrievabilityToday: rToday,
    retrievabilityAtExam: rAtExam,
    nextReviewDate: sfida?.nextReviewDate || null
  };

  // Livello di padronanza complessivo + cosa manca davvero per l'esame
  let mastery = NODE_MASTERY.DA_AVVIARE;
  let masteryLabel = 'Da avviare';
  const rPctExam = rAtExam != null ? Math.round(rAtExam * 100) : rToday != null ? Math.round(rToday * 100) : null;

  if (completato) {
    if (breakdown.eserciziMancanti > 0 || friction.level === 'OSTICO' || (rPctExam != null && rPctExam < 75)) {
      mastery = NODE_MASTERY.DA_CONSOLIDARE;
      masteryLabel = 'Da consolidare';
    } else if (rPctExam != null && rPctExam >= 85 && (memory.reviewCount > 0 || oreTotaliInvestite >= 1)) {
      mastery = NODE_MASTERY.PRONTO_ESAME;
      masteryLabel = 'Pronto per l’esame';
    } else {
      mastery = NODE_MASTERY.SOLIDO;
      masteryLabel = 'Acquisito';
    }
  } else if (
    oreTotaliInvestite > 0 ||
    breakdown.fontiFatte > 0 ||
    breakdown.pagineStudiate > 0 ||
    breakdown.eserciziSvolti > 0
  ) {
    mastery = NODE_MASTERY.IN_CORSO;
    masteryLabel = 'In lavorazione';
  }

  const gapParts = [];
  if (!completato && breakdown.oreSintesiResidue > 0.05) gapParts.push(`${breakdown.oreSintesiResidue}h sintesi`);
  if (!completato && breakdown.oreStudioResidueNette > 0.05) {
    if (breakdown.pagineStudioTarget > 0 && breakdown.pagineStudioResidue > 0) {
      gapParts.push(`${breakdown.pagineStudioResidue} pag. teoria (~${breakdown.oreStudioResidueNette}h)`);
    } else {
      gapParts.push(`${breakdown.oreStudioResidueNette}h studio`);
    }
  }
  if (breakdown.eserciziMancanti > 0) gapParts.push(`${breakdown.eserciziMancanti} es. al target`);

  const readyGapText =
    gapParts.length > 0
      ? `Mancano ${gapParts.join(' · ')}`
      : completato && rAtExam != null
      ? `Pronto · ricordo stimato all’esame ${Math.round(rAtExam * 100)}%`
      : completato
      ? 'Argomento completato: mantieni i ripassi programmati'
      : 'Pronto per il completamento';

  const accuracyPct =
    breakdown.eserciziSvolti > 0 ? Math.round((breakdown.eserciziCorretti / breakdown.eserciziSvolti) * 100) : null;

  return {
    breakdown,
    friction,
    hours: {
      sintesi: oreSintesi,
      studio: oreStudio,
      esercizi: oreEsercizi,
      ripasso: oreRipasso,
      totale: oreTotaliInvestite
    },
    exercises: {
      svolti: breakdown.eserciziSvolti,
      corretti: breakdown.eserciziCorretti,
      minimi: breakdown.eserciziMinimi,
      mancanti: breakdown.eserciziMancanti,
      accuracyPct,
      oreResidue: breakdown.oreEserciziResidue,
      mpe: breakdown.minutiPerEsercizioUsati
    },
    memory,
    mastery,
    masteryLabel,
    readyGapText,
    sessionCount: Number(sessionStats?.count) || 0
  };
}
