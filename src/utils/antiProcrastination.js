// =====================================================================
// ArachnoForge — src/utils/antiProcrastination.js (V60)
// Motore puro anti-procrastinazione per la nuova Home "Oggi":
//  - resolveZeroDecisionTarget: unica azione immediata a zero attrito
//  - buildFrictionPrescription: triage rapido su 4 blocchi reali
//    (Noia / Difficoltà / Paralisi / Stanchezza)
// =====================================================================
import { deriveNodeStatus, NODE_STATUS } from './skillTree.js';
import { WORK_MODE } from './sintesiEngine.js';

export const FRICTION_REASONS = {
  BORED: 'BORED',
  HARD: 'HARD',
  PARALYZED: 'PARALYZED',
  TIRED: 'TIRED'
};

export const FRICTION_META = {
  BORED: {
    id: FRICTION_REASONS.BORED,
    label: 'Mi scoccio',
    subtitle: 'Troppa teoria passiva o poca sfida immediata.',
    icon: 'bolt',
    tone: 'text-accent',
    badge: '10 min attivi'
  },
  HARD: {
    id: FRICTION_REASONS.HARD,
    label: 'Troppo difficile',
    subtitle: 'Il capitolo sembra un muro unico impossibile.',
    icon: 'layers',
    tone: 'text-primary',
    badge: 'Scomponi in step'
  },
  PARALYZED: {
    id: FRICTION_REASONS.PARALYZED,
    label: 'Non so da dove iniziare',
    subtitle: 'Troppe informazioni aperte e nessuna prima mossa.',
    icon: 'compass',
    tone: 'text-secondary',
    badge: 'Avvio 5 min'
  },
  TIRED: {
    id: FRICTION_REASONS.TIRED,
    label: 'Sono stanco',
    subtitle: 'Poca energia cognitiva, serve ritmo sostenibile.',
    icon: 'moon',
    tone: 'text-emerald-300',
    badge: 'Recupero 35%'
  }
};

export const FRICTION_LIST = Object.values(FRICTION_META);

function findFirstOpenMicroStep(sfida) {
  const steps = Array.isArray(sfida?.microSteps) ? sfida.microSteps : [];
  const open = steps.filter((s) => s && !s.done);
  return {
    nextMicroStep: open[0] || null,
    openCount: open.length,
    totalCount: steps.length
  };
}

function findFirstActionableNode(materia) {
  if (!materia || !Array.isArray(materia.sfide)) return null;
  const open = materia.sfide.filter((s) => s && s.status !== 'COMPLETED');
  const inProgress = open.find((s) => deriveNodeStatus(s, materia.sfide) === NODE_STATUS.IN_PROGRESS);
  if (inProgress) return inProgress;
  const available = open.find((s) => deriveNodeStatus(s, materia.sfide) === NODE_STATUS.AVAILABLE);
  return available || open[0] || null;
}

/**
 * Risolve l'UNICO target immediato a zero decisioni per la Home "Oggi".
 * Priorità:
 *  1. Rituale serale salvato (eveningShutdown.nextAction)
 *  2. sequenza.current del planner giornaliero
 *  3. primaryTarget (primo nodo in corso / disponibile)
 *  4. null se non ci sono materie attive
 */
export function resolveZeroDecisionTarget({
  state = {},
  derived = {},
  sequenza = null,
  defaultFullMin = 25,
  todayKey = null
} = {}) {
  const materie = Array.isArray(state?.materie) ? state.materie.filter((m) => m && !m.examPassed) : [];
  const byId = new Map(materie.map((m) => [m.id, m]));
  const shutdown = state?.profile?.eveningShutdown || null;

  // 1. Priorità massima: rituale serale "Domani riparto da..."
  if (shutdown && typeof shutdown.nextAction === 'string' && shutdown.nextAction.trim()) {
    const isFresh = !todayKey || !shutdown.dateKey || shutdown.dateKey <= todayKey;
    if (isFresh) {
      const m = shutdown.materiaId ? byId.get(shutdown.materiaId) || null : null;
      const s = m && shutdown.sfidaId && Array.isArray(m.sfide) ? m.sfide.find((x) => x && x.id === shutdown.sfidaId) || null : null;
      const ms = findFirstOpenMicroStep(s);
      return {
        source: 'EVENING_SHUTDOWN',
        badge: shutdown.dateKey === todayKey ? 'Prossimo passo salvato' : 'Dal rituale di ieri',
        materiaId: m?.id || null,
        materiaNome: m?.nome || 'Sessione libera',
        sfidaId: s?.id || null,
        sfidaNome: s?.nome || null,
        actionLabel: shutdown.nextAction.trim(),
        resourceRef: s?.resourceRef || '',
        nextStepHint: s?.nextStepHint || '',
        nextMicroStep: ms.nextMicroStep,
        openMicroStepsCount: ms.openCount,
        totalMicroStepsCount: ms.totalCount,
        suggestedFullMin: Math.max(15, Math.round(Number(defaultFullMin) || 25)),
        workMode: WORK_MODE.STUDIO
      };
    }
  }

  // 2. Planner del giorno (`sequenza.current`)
  const current = sequenza?.current || null;
  if (current) {
    const m = current.materiaId ? byId.get(current.materiaId) || null : null;
    const s = m && current.sfidaId && Array.isArray(m.sfide) ? m.sfide.find((x) => x && x.id === current.sfidaId) || null : null;
    const ms = findFirstOpenMicroStep(s);
    const pointerLabel =
      ms.nextMicroStep?.label ||
      s?.nextStepHint ||
      current.reason ||
      current.argomento ||
      'Apri gli appunti e parti dal primo punto.';
    return {
      source: 'PLANNER',
      badge: current.badge || 'Priorità di oggi',
      materiaId: m?.id || current.materiaId || null,
      materiaNome: m?.nome || current.materia || 'Studio',
      sfidaId: s?.id || current.sfidaId || null,
      sfidaNome: s?.nome || current.argomento || null,
      actionLabel: pointerLabel,
      resourceRef: s?.resourceRef || '',
      nextStepHint: s?.nextStepHint || '',
      nextMicroStep: ms.nextMicroStep,
      openMicroStepsCount: ms.openCount,
      totalMicroStepsCount: ms.totalCount,
      suggestedFullMin: Math.max(15, Math.round(Number(current.minutes) || Number(defaultFullMin) || 25)),
      workMode: current.intent || WORK_MODE.STUDIO
    };
  }

  // 3. Fallback su primaryTarget o prima materia attiva
  const ptMateria = derived?.primaryTarget?.materia && !derived.primaryTarget.materia.examPassed
    ? derived.primaryTarget.materia
    : materie[0] || null;

  if (ptMateria) {
    const s = findFirstActionableNode(ptMateria);
    const ms = findFirstOpenMicroStep(s);
    return {
      source: 'PRIMARY_TARGET',
      badge: 'Avvio immediato',
      materiaId: ptMateria.id,
      materiaNome: ptMateria.nome,
      sfidaId: s?.id || null,
      sfidaNome: s?.nome || null,
      actionLabel:
        ms.nextMicroStep?.label ||
        s?.nextStepHint ||
        (s ? `Inizia da "${s.nome}" per 5 minuti senza pressione.` : `Apri ${ptMateria.nome} e fissa la prima pagina.`),
      resourceRef: s?.resourceRef || '',
      nextStepHint: s?.nextStepHint || '',
      nextMicroStep: ms.nextMicroStep,
      openMicroStepsCount: ms.openCount,
      totalMicroStepsCount: ms.totalCount,
      suggestedFullMin: Math.max(15, Math.round(Number(defaultFullMin) || 25)),
      workMode: WORK_MODE.STUDIO
    };
  }

  return null;
}

/**
 * Genera una prescrizione operativa immediata in base al motivo del blocco.
 */
export function buildFrictionPrescription(reason, { target = null, sfida = null } = {}) {
  const safeTitle = sfida?.nome || target?.sfidaNome || target?.materiaNome || 'questo argomento';
  switch (reason) {
    case FRICTION_REASONS.BORED:
      return {
        reason: FRICTION_REASONS.BORED,
        title: 'Cambia marcia: 10 minuti pratici',
        description: `Quando la lettura annoia, passa subito all’azione: apri 1 esercizio su "${safeTitle}" e imposta un micro-timer da 10 minuti.`,
        actionLabel: 'Avvia 10 min di Esercizi',
        actionType: 'START_TIMER',
        durationMin: 10,
        workMode: WORK_MODE.ESERCIZI,
        enableRecovery: false,
        isIgnition: false
      };
    case FRICTION_REASONS.HARD:
      return {
        reason: FRICTION_REASONS.HARD,
        title: 'Spezza il muro in micro-step',
        description: `Non serve capire tutto "${safeTitle}" adesso. Generiamo 4–6 micro-step da 10–15 min e partiamo solo dal primo.`,
        actionLabel: 'Genera micro-step con K.A.R.E.N.',
        actionType: 'DECOMPOSE',
        durationMin: 5,
        workMode: WORK_MODE.STUDIO,
        enableRecovery: false,
        isIgnition: true
      };
    case FRICTION_REASONS.PARALYZED:
      return {
        reason: FRICTION_REASONS.PARALYZED,
        title: 'Zero decisioni: Ignition 5 minuti',
        description: target?.nextMicroStep?.label
          ? `Non scegliere nulla. Fai solo questo per 5 minuti: "${target.nextMicroStep.label}".`
          : `Fai partire 5 minuti su "${safeTitle}": apri la risorsa, leggi la prima riga e basta. Dopo potrai fermarti senza colpa.`,
        actionLabel: 'Avvia 5 min adesso',
        actionType: 'IGNITION',
        durationMin: 5,
        workMode: target?.workMode || WORK_MODE.STUDIO,
        enableRecovery: false,
        isIgnition: true
      };
    case FRICTION_REASONS.TIRED:
      return {
        reason: FRICTION_REASONS.TIRED,
        title: 'Ritmo sostenibile: modalità recupero',
        description: 'Riduciamo il carico di oggi al 35% senza penalità. Un ripasso leggero da 10 minuti protegge il ritmo senza bruciarti.',
        actionLabel: 'Attiva recupero + 10 min Ripasso',
        actionType: 'RECOVERY_START',
        durationMin: 10,
        workMode: WORK_MODE.RIPASSO,
        enableRecovery: true,
        isIgnition: true
      };
    default:
      return null;
  }
}
