import { isReviewDue, computeInitialReview, DEFAULT_EASE } from './spiderSense.js';
import { DIFFICULTY } from './xpEngine.js';

export const NODE_STATUS = {
  LOCKED: 'LOCKED',
  AVAILABLE: 'AVAILABLE',
  // V35.5 — "In Corso": stato puramente DERIVATO (mai persistito — nessuna
  // migrazione di schema necessaria), attivato in automatico dal primo
  // minuto di Focus Timer investito sul nodo (`sfida.focusMinutes > 0`,
  // già tracciato dal V16.0 per tutt'altro scopo). Sostituisce AVAILABLE
  // ovunque il nodo sarebbe altrimenti liberamente completabile, e torna
  // automaticamente ad AVAILABLE se `focusMinutes` viene azzerato (nessun
  // flag manuale da disattivare, nessuno stato "bloccato").
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  NEEDS_REVIEW: 'NEEDS_REVIEW'
};

/** Stato persistito: solo questi due valori vivono su disco. Tutto il resto
 * (LOCKED / AVAILABLE / NEEDS_REVIEW) è derivato al volo da deriveNodeStatus
 * in base alla catena di prerequisiti e alla data di prossima revisione —
 * niente sincronizzazione manuale da mantenere. */
export const PERSISTED_STATUS = {
  PENDING: 'PENDING',
  COMPLETED: 'COMPLETED'
};

/**
 * V40.2 — Il nodo porta già del lavoro di sintesi? Letto qui in linea (e
 * non da sintesiEngine.js, che importa questo modulo) per non creare un
 * ciclo di import.
 */
export function haAvanzamentoSintesi(sfida) {
  if (!sfida) return false;
  if (sfida.appuntiCompleti === true) return true;
  if (Number(sfida.pagineAppunti) > 0 || Number(sfida.pagine) > 0) return true;
  return Array.isArray(sfida.fonti) && sfida.fonti.some((f) => f && Number(f.pagineFatte) > 0);
}

/** Restituisce i figli DIRETTI di un nodo (non l'intera discendenza). */
export function directChildrenOf(sfida, siblings) {
  return siblings.filter((s) => s && s.parentId === sfida.id);
}

/** Insieme degli id di nodi che hanno almeno un sotto-argomento diretto. */
export function parentIdsSet(sfide) {
  const set = new Set();
  if (!Array.isArray(sfide)) return set;
  sfide.forEach((s) => {
    if (s && s.parentId) set.add(s.parentId);
  });
  return set;
}

/**
 * V46 — Un nodo con sotto-argomenti funge da "contenitore/Boss": le sue
 * `oreStimate` teoriche non vanno sommate sopra quelle dei figli a meno di
 * attivare `bossCountOwnStudio === true` (zero doppio conteggio nel piano).
 */
export function isContainerBoss(sfida, parentIdsOrSfide) {
  if (!sfida || !sfida.id || sfida.bossCountOwnStudio === true) return false;
  if (parentIdsOrSfide instanceof Set) return parentIdsOrSfide.has(sfida.id);
  if (Array.isArray(parentIdsOrSfide)) return parentIdsOrSfide.some((s) => s && s.parentId === sfida.id);
  return false;
}

/**
 * V16.0 — Reverse Dependency Skill Tree ("Boss Fight" logic).
 *
 * I nodi Figli ("argomenti") sono SEMPRE liberamente completabili: non
 * dipendono più dallo stato del proprio nodo Padre. Il nodo Padre
 * ("Modulo/Macro-argomento") si comporta invece come un vero e proprio
 * "Boss": può essere marcato Completato solo quando TUTTI i suoi nodi
 * figli diretti risultano già COMPLETED. Un nodo senza figli (foglia, o
 * Nodo Padre ancora senza discendenza) è sempre libero — nessun "Boss"
 * da abbattere prima. Un nodo COMPLETED torna NEEDS_REVIEW ("Spider-Sense")
 * quando la sua nextReviewDate è scaduta, indipendentemente da tutto il
 * resto (retroattivo: un Boss già sconfitto resta sconfitto anche se in
 * seguito gli si aggiungono nuovi sotto-argomenti).
 */
export function deriveNodeStatus(sfida, siblings = []) {
  if (sfida.status === PERSISTED_STATUS.COMPLETED) {
    return isReviewDue(sfida.nextReviewDate) ? NODE_STATUS.NEEDS_REVIEW : NODE_STATUS.COMPLETED;
  }

  // V35.5 — "In Corso": un nodo altrimenti libero (foglia, o Boss già
  // sbloccato) passa a IN_PROGRESS non appena porta minuti di Focus
  // registrati — zero costo di calcolo aggiuntivo, stesso identico campo
  // già scritto da FOCUS_COMPLETED. Un Boss ancora LOCKED resta LOCKED a
  // prescindere: i suoi eventuali minuti propri non lo sbloccano prima
  // che i figli siano completati.
  // V40.2 — anche la sintesi fatta a mano conta: pagine di fonte già
  // snellite, pagine dei tuoi appunti o sintesi chiusa. Prima un nodo
  // aggiornato dal form restava "Disponibile" finché non ci passava un
  // blocco del timer. Resta un "In corso": solo il completamento
  // esplicito (l'hai studiato) lo porta a Completato.
  const isOpen = (status) =>
    sfida.focusMinutes > 0 || Number(sfida.pagineStudiate) > 0 || haAvanzamentoSintesi(sfida)
      ? NODE_STATUS.IN_PROGRESS
      : status;

  const children = directChildrenOf(sfida, siblings);
  if (children.length > 0) {
    const allChildrenDone = children.every((c) => c.status === PERSISTED_STATUS.COMPLETED);
    return allChildrenDone ? isOpen(NODE_STATUS.AVAILABLE) : NODE_STATUS.LOCKED;
  }

  return isOpen(NODE_STATUS.AVAILABLE);
}

/**
 * Alla cancellazione di un nodo, i figli diretti vengono "orfanizzati"
 * (parentId azzerato, promossi a radice) invece di essere cancellati a
 * cascata: nessuna perdita distruttiva di progressi già registrati.
 */
export function orphanChildren(sfide, deletedId) {
  return sfide.map((s) => (s.parentId === deletedId ? { ...s, parentId: null } : s));
}

/** Restituisce true se `candidateParentId` è un discendente di `nodeId` (previene cicli nel form). */
export function isDescendant(sfide, nodeId, candidateParentId) {
  let current = sfide.find((s) => s.id === candidateParentId);
  const visited = new Set();
  while (current && current.parentId) {
    if (current.parentId === nodeId) return true;
    if (visited.has(current.id)) break; // guardia anti-loop difensiva
    visited.add(current.id);
    current = sfide.find((s) => s.id === current.parentId);
  }
  return false;
}

export function createSfida({
  nome,
  obiettivo,
  oreStimate,
  pagine,
  pagineAppunti,
  pagineStudiate = 0,
  fonti,
  appuntiCompleti = false,
  pagineAppuntiPreviste = 0,
  eserciziMinimi = 0,
  parentId = null,
  difficulty = DIFFICULTY.MEDIUM,
  bossCountOwnStudio = false,
  relatedNodes = [],
  examReminders = []
}) {
  const parsedOre = Number(oreStimate);
  const parsedEserciziMin = Number(eserciziMinimi);
  // V38.0 — `pagineAppunti` è il nome nuovo di quello che `pagine` già
  // significava (le pagine dei TUOI appunti). Entrambi accettati: i
  // chiamanti vecchi non vanno rincorsi uno per uno.
  const parsedPagine = Number(pagineAppunti ?? pagine);
  return {
    id: `sfida_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    nome,
    obiettivo: obiettivo || '',
    // V34.2 — "Ore Previste": il nodo stima direttamente le ore di studio
    // necessarie (non più i "giorni previsti") — unità più precisa sia per
    // la proiezione di Karen (Fine Prevista, Quota Odierna) sia per
    // l'utente stesso, che ragiona naturalmente in ore di sessione.
    oreStimate: Number.isFinite(parsedOre) && parsedOre > 0 ? parsedOre : 2,
    // V45 — Tempo effettivo di solo studio teorico registrato al completamento
    // (lascia intatto `oreStimate` così il bias di calibrazione resta pulito).
    oreEffettiveStudio: null,
    // V45 — Target minimo di esercizi indispensabili per affrontare lo scritto.
    eserciziMinimi: Number.isFinite(parsedEserciziMin) && parsedEserciziMin > 0 ? Math.min(500, Math.round(parsedEserciziMin)) : 0,
    // V37.0 — "Ore previste" resta la stima a occhio; `pagine` è invece
    // un dato OGGETTIVO che conosci con precisione ("i Limiti sono 20
    // pagine di appunti"). Quando c'è, e quando l'app ha misurato il tuo
    // ritmo reale di pagine/ora, la stima delle ore viene ricavata da
    // qui invece che dal numero dichiarato — vedi calibratedNodeHours in
    // utils/calibration.js. `0` significa "non dichiarate".
    // V38.0 — "La Forgia degli Appunti": `pagineAppunti` sono le pagine
    // dei TUOI appunti definitivi (quelle che studierai davvero), le
    // `fonti` sono il materiale grezzo da cui le ricavi. Due bilanci
    // distinti, vedi utils/sintesiEngine.js. Le fonti arrivano già
    // normalizzate dal chiamante (`createFonte`): questo modulo non può
    // importare sintesiEngine, che importa lui.
    pagineAppunti: Number.isFinite(parsedPagine) && parsedPagine > 0 ? Math.round(parsedPagine) : 0,
    pagineStudiate: Number.isFinite(Number(pagineStudiate)) && Number(pagineStudiate) > 0 ? Math.round(Number(pagineStudiate)) : 0,
    fonti: Array.isArray(fonti) ? fonti.filter((f) => f && Number(f.pagine) > 0) : [],
    appuntiCompleti: appuntiCompleti === true,
    focusMinutesSintesi: 0,
    focusMinutesStudio: 0,
    parentId: parentId || null,
    difficulty,
    status: PERSISTED_STATUS.PENDING,
    completionTimestamp: null,
    nextReviewDate: null,
    lastReviewRating: null,
    reviewCount: 0,
    focusMinutes: 0,
    blueprint: '',
    // V36.0 — Appunti del nodo: il posto dove finalmente vive il
    // CONTENUTO (formule, passaggi, link alla dispensa, errori tipici).
    // Senza questo campo un ripasso obbligava a uscire dall'app e
    // ritrovare gli appunti altrove — l'attrito che faceva saltare i
    // ripassi brevi.
    note: '',
    // V36.0 — Spaced Repetition (vedi utils/spiderSense.js).
    // V42 — modello FSRS: stabilità e difficoltà nascono al primo
    // completamento; `srsEase` resta solo per compatibilità.
    srsEase: DEFAULT_EASE,
    srsIntervalDays: 0,
    srsStability: null,
    srsDifficulty: null,
    srsLapses: 0,
    lastReviewedAt: null,
    // V42 — minuti spesi a RIPASSARE (non entrano nella calibrazione delle
    // stime di studio) e storico breve dei ripassi.
    minutiRipasso: 0,
    minutiEsercizi: 0,
    ripassi: [],
    // V42 — esercizi svolti su questo argomento: [{ at, fatti, corretti, minuti }].
    esercizi: [],
    // V42 — pagine di appunti che prevedi di scrivere (0 = stima dalla resa).
    pagineAppuntiPreviste: Number.isFinite(Number(pagineAppuntiPreviste)) && Number(pagineAppuntiPreviste) > 0 ? Math.round(Number(pagineAppuntiPreviste)) : 0,
    // V42 — XP del completamento: pagati una volta sola, ritirati se lo riapri.
    xpAwarded: 0,
    xpAwardedAt: null,
    // V36.0 — Interrogazione K.A.R.E.N., generata on-demand (vedi
    // QuadrantHub): `null` finché il Cadetto non la chiede.
    quiz: null,
    // V42 — esiti delle interrogazioni: [{ at, sapevo, parziale, no }].
    quizEsiti: [],
    // V42 — sintesi registrata a mano: [{ at, pagine }], per la coda lezioni.
    sintesiManuale: [],
    // V31.3 — Bounty Board (Friction Analytics), vedi utils/friction.js.
    tentativiSuccessi: 0,
    tentativiFalliti: 0,
    // V46 — Nodi comunicanti & promemoria d'esame:
    bossCountOwnStudio: bossCountOwnStudio === true,
    relatedNodes: Array.isArray(relatedNodes) ? relatedNodes : [],
    examReminders: Array.isArray(examReminders) ? examReminders : []
  };
}

/**
 * Marca un nodo come completato.
 * V36.0 — `examDate` della materia viene passata per non schedulare mai
 * il primo ripasso oltre la data d'esame.
 * V42 — la memoria di un nodo già studiato (completato, riaperto e
 * ri-completato) si conserva invece di ripartire da zero; `load` sono i
 * ripassi già in programma nella materia, per spalmare le finestre finali.
 */
export function markFirstCompletion(sfida, examDate = null, { load = null, todayKey, nowIso } = {}) {
  const now = nowIso || new Date().toISOString();
  const schedule = computeInitialReview(examDate, { sfida, load, nowIso: now, ...(todayKey ? { todayKey } : {}) });
  return {
    ...sfida,
    status: PERSISTED_STATUS.COMPLETED,
    completionTimestamp: now,
    ...schedule
  };
}
