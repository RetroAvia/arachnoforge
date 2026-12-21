import React, { useState, useEffect, useId, useMemo, useRef } from 'react';
import Modal from './Modal.jsx';
import Dropdown from './Dropdown.jsx';
import { Icon } from './Icons.jsx';
import { FOCUS_QUALITY, FOCUS_QUALITY_META } from '../utils/xpEngine.js';
import { WORK_MODE, WORK_MODE_META, FONTE_TIPO_META, suggestPagesForSession, nodeWorkBreakdown } from '../utils/sintesiEngine.js';
import { resolveEffectiveSources, allocateSessionAcrossChildren } from '../utils/nodeGraph.js';
import { ERROR_TAG_LIST } from '../utils/errorNotebook.js';
import { argomentiSintesi } from '../utils/campusEngine.js';
import { deriveNodeStatus, NODE_STATUS, directChildrenOf } from '../utils/skillTree.js';
import {
  REVIEW_RATING,
  REVIEW_RATING_META,
  previewReviewIntervals,
  reviewLoadByDate,
  computeInitialReview
} from '../utils/spiderSense.js';
import { planningExamDate } from '../utils/appelli.js';
import { todayDateOnlyKey, formatDateOnlyHuman, daysBetweenDateKeys } from '../utils/dateUtils.js';
import { pagineLabel } from '../utils/format.js';
import { INPUT_SM, LABEL, BADGE } from '../utils/designSystem.js';
import { STUDY_TECHNIQUE_ORDER, STUDY_TECHNIQUE_META, isStudyTechnique } from '../data/studyTechniques.js';
import { reconcileTopicMinutes } from '../utils/multiTopicSession.js';

const RATING_ORDER = [FOCUS_QUALITY.FLOW, FOCUS_QUALITY.NORMAL, FOCUS_QUALITY.DISTRACTED];
const RECALL_ORDER = [REVIEW_RATING.AGAIN, REVIEW_RATING.HARD, REVIEW_RATING.MEDIUM, REVIEW_RATING.EASY];

/** Colori della valutazione (V42: un dato per te, non più un moltiplicatore di XP). */
const RATING_TONE = {
  [FOCUS_QUALITY.FLOW]: { tile: 'bg-primary/10 text-primary', badge: BADGE.red },
  [FOCUS_QUALITY.NORMAL]: { tile: 'bg-secondary/10 text-secondary', badge: BADGE.blue },
  [FOCUS_QUALITY.DISTRACTED]: { tile: 'bg-accent/10 text-accent', badge: BADGE.amber }
};

/** Intero ≥ 0 da un campo di testo (vuoto = 0). */
const intero = (v) => Math.max(0, Math.round(Number(v) || 0));

const giorniLabel = (n) => (n <= 1 ? 'domani' : `fra ${n}\u00a0g`);

/**
 * Post-Session Debriefing Modal — "Sessione completata". Compare quando
 * l'utente chiude volontariamente la sessione (Termina e salva / Pausa).
 *
 * Il costo in attrito resta il vincolo di progetto: questo modal si apre
 * dopo ogni blocco, quindi nel caso normale basta UN click (la
 * concentrazione) e tutto il resto è preselezionato o facoltativo.
 *
 * V38.0 — "La Forgia degli Appunti": COME è stata spesa la sessione, con le
 * pagine di fonte snellite (fonte per fonte, V40.2) e gli appunti prodotti.
 * V42 — i quattro modi di lavoro:
 *  - Sintesi / Studio come prima;
 *  - Ripasso: su un argomento completato chiede QUANTO RICORDAVI (quattro
 *    voti, con la data del prossimo ripasso per ciascuno) e aggiorna la
 *    memoria stimata. È l'unico dato davvero necessario, quindi è
 *    obbligatorio: senza, il ripasso non entrerebbe nello Spider-Sense;
 *  - Esercizi: quanti ne hai svolti e quanti corretti (facoltativo), la
 *    base del pilastro "Esercizi" della prontezza d'esame.
 * La valutazione della concentrazione non cambia più gli XP (conveniva
 * dichiararsi sempre in Flow): serve a te e a K.A.R.E.N.
 */
export default function DebriefModal({
  open,
  onClose,
  onSubmit,
  minutes = 0,
  overdrive = false,
  sfida = null,
  materia = null,
  intent = null,
  calibration = null,
  // V43 — la tecnica che K.A.R.E.N. ha consigliato per QUESTO argomento (o null).
  tecnicaConsigliata = null,
  // V49 — pensieri parcheggiati durante la sessione (anti-rimuginio)
  parkedThoughts = [],
  onReleaseThoughts,
  // V50 — sessioni multi-argomento dal Tactical Timer
  topicSecondsBySfida = null,
  topicQueue = []
}) {
  const [submitting, setSubmitting] = useState(false);
  const [mentalState, setMentalState] = useState(null);
  const [mode, setMode] = useState(WORK_MODE.STUDIO);
  const [nodoId, setNodoId] = useState('');
  const [pagineFonte, setPagineFonte] = useState({});
  const [pagineAppunti, setPagineAppunti] = useState('');
  const [pagineStudiateOggi, setPagineStudiateOggi] = useState('');
  const [bossChildPages, setBossChildPages] = useState({});
  const [bossChildWorked, setBossChildWorked] = useState({});
  const [bossChildComplete, setBossChildComplete] = useState({});
  const [completaNodo, setCompletaNodo] = useState(false);
  const [recall, setRecall] = useState(null);
  const [eserciziFatti, setEserciziFatti] = useState('');
  const [eserciziCorretti, setEserciziCorretti] = useState('');
  const [errorTags, setErrorTags] = useState([]);
  const [examReminderText, setExamReminderText] = useState('');
  // V43 — memoria delle tecniche: quale tecnica hai usato (facoltativo).
  const [tecnica, setTecnica] = useState(null);
  // V50 — Stato multi-argomento (attivo se 2+ argomenti tracciati o attivato a mano).
  const [multiActive, setMultiActive] = useState(false);
  const [multiTopicIds, setMultiTopicIds] = useState([]);
  const [multiMinutes, setMultiMinutes] = useState({});
  const [multiModes, setMultiModes] = useState({});
  const [multiPages, setMultiPages] = useState({});
  const [multiFontePages, setMultiFontePages] = useState({});
  const [multiExDone, setMultiExDone] = useState({});
  const [multiExOk, setMultiExOk] = useState({});
  const [multiRecall, setMultiRecall] = useState({});
  const [multiComplete, setMultiComplete] = useState({});
  const [multiPickerOpen, setMultiPickerOpen] = useState(false);
  const consigliata = isStudyTechnique(tecnicaConsigliata) ? tecnicaConsigliata : null;
  const appuntiId = useId();
  const baseId = useId();
  const reminderId = useId();

  const sintesiDichiarata = intent === WORK_MODE.SINTESI;
  const nodoIniziale = sfida?.id || '';
  const sfideMateria = useMemo(() => (Array.isArray(materia?.sfide) ? materia.sfide : []), [materia]);
  const sfideById = useMemo(() => new Map(sfideMateria.filter(Boolean).map((s) => [s.id, s])), [sfideMateria]);
  const reconciledTopics = useMemo(
    () =>
      reconcileTopicMinutes(minutes, topicSecondsBySfida || {}, topicQueue || []).filter((it) =>
        sfideById.has(it.sfidaId)
      ),
    [minutes, topicSecondsBySfida, topicQueue, sfideById]
  );
  const multiTopicNodes = useMemo(
    () => multiTopicIds.map((id) => sfideById.get(id)).filter(Boolean),
    [multiTopicIds, sfideById]
  );
  const isMultiTopicSession = !!materia && multiActive && multiTopicNodes.length >= 2;
  const multiMinutesSum = useMemo(
    () => multiTopicNodes.reduce((sum, n) => sum + intero(multiMinutes[n.id]), 0),
    [multiTopicNodes, multiMinutes]
  );
  const multiMissingRecallIds = useMemo(
    () =>
      isMultiTopicSession
        ? multiTopicNodes
            .filter((n) => multiModes[n.id] === WORK_MODE.RIPASSO && n.status === 'COMPLETED' && !multiRecall[n.id])
            .map((n) => n.id)
        : [],
    [isMultiTopicSession, multiTopicNodes, multiModes, multiRecall]
  );
  const multiAvailableToAdd = useMemo(
    () => sfideMateria.filter((s) => s && !multiTopicIds.includes(s.id)),
    [sfideMateria, multiTopicIds]
  );
  const nodo = useMemo(() => {
    if (!nodoId) return null;
    return sfideMateria.find((s) => s.id === nodoId) || (sfida && sfida.id === nodoId ? sfida : null);
  }, [nodoId, sfideMateria, sfida]);
  const nodoCompletato = nodo?.status === 'COMPLETED';
  const figliBossAperti = useMemo(
    () => (nodo ? directChildrenOf(nodo, sfideMateria).filter((c) => c && c.status !== 'COMPLETED') : []),
    [nodo, sfideMateria]
  );
  const isBossSession = figliBossAperti.length > 0;
  const nodoBreakdown = useMemo(
    () => (nodo ? nodeWorkBreakdown(nodo, calibration, { materiaId: materia?.id || null, containerBoss: isBossSession }) : null),
    [nodo, calibration, materia, isBossSession]
  );

  const src = useMemo(() => (nodo ? resolveEffectiveSources(nodo, sfideMateria) : null), [nodo, sfideMateria]);
  const fontiAperte = useMemo(
    () => (src?.fonti || []).filter((f) => f && f.id && Math.max(0, Number(f.pagine) || 0) > Math.max(0, Number(f.pagineFatte) || 0)),
    [src]
  );
  const haFontiAperte = !!src && src.totali > 0 && !src.conclusa && fontiAperte.length > 0;

  // I modi che hanno senso per questa sessione.
  const modi = useMemo(() => {
    if (!materia) return [];
    if (nodo && nodoCompletato) return [WORK_MODE.RIPASSO, WORK_MODE.ESERCIZI];
    if (nodo) return [WORK_MODE.SINTESI, WORK_MODE.STUDIO, WORK_MODE.ESERCIZI];
    return [WORK_MODE.SINTESI, WORK_MODE.STUDIO, WORK_MODE.RIPASSO, WORK_MODE.ESERCIZI];
  }, [materia, nodo, nodoCompletato]);

  const argomenti = useMemo(() => (sintesiDichiarata && materia ? argomentiSintesi(materia) : []), [sintesiDichiarata, materia]);
  const opzioniNodo = useMemo(() => {
    if (sintesiDichiarata) {
      const voci = argomenti.map((a) => ({
        value: a.id,
        label: a.nome,
        depth: a.profondita,
        hint: a.totali === 0 ? 'senza fonti' : a.residue > 0 && !a.conclusa ? `${pagineLabel(a.residue)} da snellire` : 'sintesi chiusa'
      }));
      if (nodoIniziale && !voci.some((v) => v.value === nodoIniziale) && sfida) {
        voci.unshift({ value: nodoIniziale, label: sfida.nome || 'Argomento', hint: 'argomento della sessione' });
      }
      voci.push({ value: '', label: 'Nessun argomento preciso', hint: 'conta per la lezione, non aggiorna nessun nodo' });
      return voci;
    }
    if (isBossSession && nodo) {
      const voci = [
        { value: nodo.id, label: `${nodo.nome} (capitolo)`, hint: `${figliBossAperti.length} sotto-argomenti` },
        ...figliBossAperti.map((c) => {
          const bChild = nodeWorkBreakdown(c, calibration, { materiaId: materia?.id || null });
          return {
            value: c.id,
            label: c.nome,
            depth: 1,
            hint: bChild.pagineStudioTarget > 0 ? `${bChild.pagineStudiate}/${bChild.pagineStudioTarget} pag.` : 'senza pagine'
          };
        }),
        { value: '', label: 'Nessun argomento preciso', hint: 'conta per la materia' }
      ];
      return voci;
    }
    return [];
  }, [argomenti, sintesiDichiarata, nodoIniziale, sfida, isBossSession, nodo, figliBossAperti, calibration, materia]);

  const statoNodo = useMemo(() => (nodo ? deriveNodeStatus(nodo, sfideMateria.length ? sfideMateria : [nodo]) : null), [nodo, sfideMateria]);
  const completabile = statoNodo === NODE_STATUS.AVAILABLE || statoNodo === NODE_STATUS.IN_PROGRESS;
  const mostraTermina = !!nodo && completabile && (mode === WORK_MODE.STUDIO || mode === WORK_MODE.ESERCIZI);
  const chiediRicordo = mode === WORK_MODE.RIPASSO && !!nodo && nodoCompletato;

  const suggerite = useMemo(() => suggestPagesForSession(minutes, calibration, WORK_MODE.SINTESI), [minutes, calibration]);
  const suggeriteStudio = useMemo(() => suggestPagesForSession(minutes, calibration, WORK_MODE.STUDIO), [minutes, calibration]);
  const firstReviewPreview = useMemo(() => {
    if (!mostraTermina || !nodo) return null;
    try {
      const todayKey = todayDateOnlyKey();
      const schedule = computeInitialReview(planningExamDate(materia), {
        sfida: nodo,
        todayKey,
        load: reviewLoadByDate(sfideMateria, nodo.id)
      });
      const days = Math.max(1, daysBetweenDateKeys(todayKey, schedule.nextReviewDate) ?? 1);
      return { days, dateHuman: formatDateOnlyHuman(schedule.nextReviewDate) };
    } catch {
      return null;
    }
  }, [mostraTermina, nodo, materia, sfideMateria]);
  const bossAllocPreview = useMemo(() => {
    if (!isBossSession || mode !== WORK_MODE.STUDIO) return [];
    return allocateSessionAcrossChildren(
      minutes,
      figliBossAperti.map((c) => ({
        sfidaId: c.id,
        pagineStudiate: intero(bossChildPages[c.id]),
        worked: !!bossChildWorked[c.id],
        complete: !!bossChildComplete[c.id]
      }))
    );
  }, [isBossSession, mode, minutes, figliBossAperti, bossChildPages, bossChildWorked, bossChildComplete]);

  // Anteprima del prossimo ripasso per ciascun voto.
  const anteprima = useMemo(() => {
    if (!chiediRicordo) return null;
    try {
      return previewReviewIntervals(nodo, planningExamDate(materia), { todayKey: todayDateOnlyKey(), load: reviewLoadByDate(sfideMateria, nodo.id) });
    } catch {
      return null;
    }
  }, [chiediRicordo, nodo, materia, sfideMateria]);

  // Reset SOLO all'apertura: cambiare argomento dentro il modal non deve
  // rimettere il modo che hai appena scelto.
  const eraAperto = useRef(false);
  const autoCompletedOnceRef = useRef(false);
  useEffect(() => {
    if (open && !eraAperto.current) {
      autoCompletedOnceRef.current = false;
      const srcIniziale = sfida ? resolveEffectiveSources(sfida, sfideMateria) : null;
      const aperteIniziali = !!srcIniziale && srcIniziale.totali > 0 && !srcIniziale.conclusa;
      const completatoIniziale = sfida?.status === 'COMPLETED';
      let iniziale;
      if (intent && WORK_MODE[intent]) iniziale = intent;
      else if (completatoIniziale) iniziale = WORK_MODE.RIPASSO;
      else if (sintesiDichiarata || aperteIniziali) iniziale = WORK_MODE.SINTESI;
      else iniziale = WORK_MODE.STUDIO;
      // Un intento incoerente col nodo (Ripasso su un argomento ancora da
      // studiare, Sintesi su uno completato) cede al modo sensato.
      if (sfida && completatoIniziale && (iniziale === WORK_MODE.SINTESI || iniziale === WORK_MODE.STUDIO)) iniziale = WORK_MODE.RIPASSO;
      if (sfida && !completatoIniziale && iniziale === WORK_MODE.RIPASSO) iniziale = aperteIniziali ? WORK_MODE.SINTESI : WORK_MODE.STUDIO;
      setSubmitting(false);
      setNodoId(nodoIniziale);
      setPagineFonte({});
      setPagineAppunti('');
      setPagineStudiateOggi('');
      setBossChildPages({});
      setBossChildWorked({});
      setBossChildComplete({});
      setCompletaNodo(false);
      setRecall(null);
      setEserciziFatti('');
      setEserciziCorretti('');
      setErrorTags([]);
      setExamReminderText('');
      setTecnica(consigliata);
      setMentalState(null);
      setMode(iniziale);
      // V50 — Inizializza stato multi-argomento se il timer ha tracciato 2+ argomenti.
      setMultiPickerOpen(false);
      if (reconciledTopics.length >= 2) {
        const initIds = reconciledTopics.map((r) => r.sfidaId);
        const initMin = {};
        const initMode = {};
        const initComplete = {};
        reconciledTopics.forEach((r) => {
          const n = sfideById.get(r.sfidaId);
          const nSrc = n ? resolveEffectiveSources(n, sfideMateria) : null;
          initMin[r.sfidaId] = String(r.minutes);
          if (n?.status === 'COMPLETED') initMode[r.sfidaId] = WORK_MODE.RIPASSO;
          else if (nSrc && nSrc.residue > 0 && !nSrc.conclusa) initMode[r.sfidaId] = WORK_MODE.SINTESI;
          else initMode[r.sfidaId] = WORK_MODE.STUDIO;
          initComplete[r.sfidaId] = false;
        });
        setMultiActive(true);
        setMultiTopicIds(initIds);
        setMultiMinutes(initMin);
        setMultiModes(initMode);
        setMultiPages({});
        setMultiFontePages({});
        setMultiExDone({});
        setMultiExOk({});
        setMultiRecall({});
        setMultiComplete(initComplete);
      } else {
        setMultiActive(false);
        setMultiTopicIds(nodoIniziale ? [nodoIniziale] : []);
        setMultiMinutes({});
        setMultiModes({});
        setMultiPages({});
        setMultiFontePages({});
        setMultiExDone({});
        setMultiExOk({});
        setMultiRecall({});
        setMultiComplete({});
      }
    }
    eraAperto.current = open;
  }, [open, sfida, sfideMateria, sfideById, nodoIniziale, sintesiDichiarata, intent, consigliata, reconciledTopics]);

  // Se cambia l'argomento e il modo non è più fra quelli possibili, si passa al primo.
  useEffect(() => {
    if (modi.length > 0 && !modi.includes(mode)) setMode(modi[0]);
  }, [modi, mode]);

  // V48.2 — Se tutte le pagine di teoria erano già coperte (es. segnate live in Focus Zen),
  // proponi automaticamente la chiusura del nodo verso FSRS Spider-Sense all'apertura del Debrief.
  useEffect(() => {
    if (!open || !mostraTermina || isBossSession || !nodoBreakdown) return;
    if (nodoBreakdown.pagineStudioTarget > 0 && nodoBreakdown.pagineStudioResidue === 0 && !autoCompletedOnceRef.current) {
      autoCompletedOnceRef.current = true;
      setCompletaNodo(true);
    }
  }, [open, mostraTermina, isBossSession, nodoBreakdown]);

  const cambiaNodo = (id) => {
    autoCompletedOnceRef.current = false;
    setNodoId(id);
    setPagineFonte({});
    setPagineStudiateOggi('');
    setBossChildPages({});
    setBossChildWorked({});
    setBossChildComplete({});
    setCompletaNodo(false);
    setRecall(null);
    setErrorTags([]);
  };

  const toggleErrorTag = (tagId) => {
    setErrorTags((prev) => (prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]));
  };

  const bloccato = submitting || (isMultiTopicSession ? multiMissingRecallIds.length > 0 : chiediRicordo && !recall);

  const rebalanceMultiMinutes = () => {
    if (multiTopicNodes.length === 0) return;
    const weights = {};
    multiTopicNodes.forEach((n) => {
      const sec = Number(topicSecondsBySfida?.[n.id]) || 0;
      const curMin = intero(multiMinutes[n.id]);
      weights[n.id] = curMin > 0 ? curMin * 60 : sec > 0 ? sec : 60;
    });
    const rec = reconcileTopicMinutes(minutes, weights, multiTopicIds);
    const next = {};
    rec.forEach((r) => {
      next[r.sfidaId] = String(r.minutes);
    });
    setMultiMinutes(next);
  };

  const addTopicToMulti = (id) => {
    if (!id || multiTopicIds.includes(id)) return;
    const n = sfideById.get(id);
    if (!n) return;
    const nSrc = resolveEffectiveSources(n, sfideMateria);
    const nextIds = [...multiTopicIds, id];
    const nextMode =
      n.status === 'COMPLETED'
        ? WORK_MODE.RIPASSO
        : nSrc && nSrc.residue > 0 && !nSrc.conclusa
        ? WORK_MODE.SINTESI
        : WORK_MODE.STUDIO;
    const equalWeights = {};
    nextIds.forEach((tid) => {
      equalWeights[tid] = intero(multiMinutes[tid]) > 0 ? intero(multiMinutes[tid]) * 60 : 60;
    });
    const rec = reconcileTopicMinutes(minutes, equalWeights, nextIds);
    const nextMin = {};
    rec.forEach((r) => {
      nextMin[r.sfidaId] = String(r.minutes);
    });
    setMultiActive(true);
    setMultiTopicIds(nextIds);
    setMultiMinutes(nextMin);
    setMultiModes((prev) => ({ ...prev, [id]: nextMode }));
    setMultiPickerOpen(false);
  };

  const removeTopicFromMulti = (id) => {
    if (multiTopicIds.length <= 2) {
      setMultiActive(false);
      return;
    }
    const nextIds = multiTopicIds.filter((x) => x !== id);
    const weights = {};
    nextIds.forEach((tid) => {
      weights[tid] = intero(multiMinutes[tid]) > 0 ? intero(multiMinutes[tid]) * 60 : 60;
    });
    const rec = reconcileTopicMinutes(minutes, weights, nextIds);
    const nextMin = {};
    rec.forEach((r) => {
      nextMin[r.sfidaId] = String(r.minutes);
    });
    setMultiTopicIds(nextIds);
    setMultiMinutes(nextMin);
  };

  const handlePick = (quality) => {
    if (bloccato) return;
    setSubmitting(true);
    if (isMultiTopicSession) {
      const weights = {};
      multiTopicNodes.forEach((n) => {
        weights[n.id] = Math.max(1, intero(multiMinutes[n.id]) || 1) * 60;
      });
      const exactMinSum = multiTopicNodes.reduce((s, n) => s + intero(multiMinutes[n.id]), 0);
      const balanced =
        exactMinSum === minutes
          ? multiTopicNodes.map((n) => ({ sfidaId: n.id, minutes: Math.max(0, intero(multiMinutes[n.id])) })).filter((x) => x.minutes > 0)
          : reconcileTopicMinutes(minutes, weights, multiTopicIds).map((r) => ({ sfidaId: r.sfidaId, minutes: r.minutes }));
      const minById = new Map(balanced.map((b) => [b.sfidaId, b.minutes]));
      const topicAllocations = balanced
        .map((b) => {
          const id = b.sfidaId;
          const m = multiModes[id] || WORK_MODE.STUDIO;
          const exF = m === WORK_MODE.ESERCIZI ? Math.min(200, intero(multiExDone[id])) : 0;
          const exC = exF > 0 ? Math.min(exF, intero(multiExOk[id])) : 0;
          return {
            sfidaId: id,
            minutes: minById.get(id) || b.minutes,
            workMode: m,
            pagineStudiate: m === WORK_MODE.STUDIO ? intero(multiPages[id]) : 0,
            pagineFonte: m === WORK_MODE.SINTESI ? intero(multiFontePages[id]) : 0,
            eserciziFatti: exF,
            eserciziCorretti: exC,
            reviewRating: m === WORK_MODE.RIPASSO ? multiRecall[id] || null : null,
            complete: !!multiComplete[id]
          };
        })
        .filter((a) => a.minutes > 0);
      const completeSfidaIds = topicAllocations.filter((a) => a.complete).map((a) => a.sfidaId);
      const totPagStudio = topicAllocations.reduce((s, a) => s + a.pagineStudiate, 0);
      const totPagFonte = topicAllocations.reduce((s, a) => s + a.pagineFonte, 0);
      const totExF = topicAllocations.reduce((s, a) => s + a.eserciziFatti, 0);
      const totExC = topicAllocations.reduce((s, a) => s + a.eserciziCorretti, 0);
      const dominantMode =
        [...topicAllocations].sort((a, b) => b.minutes - a.minutes)[0]?.workMode || WORK_MODE.STUDIO;
      const cleanReminder = examReminderText.trim();
      onSubmit(quality, {
        workMode: dominantMode,
        topicAllocations,
        completeSfidaIds,
        pagineStudiate: totPagStudio,
        pagineFonte: totPagFonte,
        eserciziFatti: totExF,
        eserciziCorretti: totExC,
        examReminderText: cleanReminder || '',
        tecnica: tecnica || null,
        tecnicaConsigliata: consigliata,
        mentalState
      });
      return;
    }
    const sintesi = mode === WORK_MODE.SINTESI;
    const perFonte = {};
    let somma = 0;
    if (sintesi) {
      fontiAperte.forEach((f) => {
        const n = intero(pagineFonte[f.id]);
        if (n > 0) {
          perFonte[f.id] = n;
          somma += n;
        }
      });
    }
    const fatti = mode === WORK_MODE.ESERCIZI ? Math.min(200, intero(eserciziFatti)) : 0;
    const corretti = fatti > 0 ? Math.min(fatti, intero(eserciziCorretti)) : 0;
    const cleanReminder = examReminderText.trim();
    const appuntiProdotti = sintesi && nodo ? intero(pagineAppunti) : 0;
    const studio = mode === WORK_MODE.STUDIO;
    const pagineStudiate = studio && !isBossSession && nodo ? intero(pagineStudiateOggi) : 0;
    const bossAllocations = studio && isBossSession && bossAllocPreview.length > 0 ? bossAllocPreview : null;
    const completeSfidaIds =
      studio && isBossSession ? bossAllocPreview.filter((a) => a.complete).map((a) => a.sfidaId) : [];
    onSubmit(quality, {
      workMode: materia ? mode : null,
      pagineFonte: sintesi ? somma : 0,
      pagineFontePer: sintesi && somma > 0 ? perFonte : null,
      sourceOwnerId: sintesi && (somma > 0 || appuntiProdotti > 0) ? src?.owner?.id || null : null,
      pagineAppuntiProdotte: appuntiProdotti,
      pagineStudiate,
      bossAllocations,
      completeSfidaIds,
      // Solo se l'hai cambiato: altrimenti vale quello della sessione.
      ...(nodoId !== nodoIniziale ? { sfidaId: nodoId || null } : {}),
      completaNodo: mostraTermina && completaNodo,
      eserciziFatti: fatti,
      eserciziCorretti: corretti,
      errorTags: fatti > corretti ? errorTags : [],
      examReminderText: nodo && cleanReminder ? cleanReminder : '',
      reviewRating: chiediRicordo ? recall : null,
      // V43 — solo su un argomento preciso: è lì che se ne misura l'effetto.
      tecnica: nodo && tecnica ? tecnica : null,
      tecnicaConsigliata: consigliata,
      mentalState
    });
  };

  // V41 — Da tastiera (PC): 1, 2, 3 scelgono la valutazione, quando il
  // cursore non è dentro un campo. Chiudere un blocco resta un gesto solo.
  const pickRef = useRef(handlePick);
  pickRef.current = handlePick;
  const bodyRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target;
      const tag = (t && t.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return;
      // Non mentre è aperta una tendina, né se sopra c'è un'altra finestra.
      if (t?.closest?.('[role="listbox"],[role="combobox"],[aria-expanded="true"]')) return;
      const dialog = bodyRef.current?.closest('[role="dialog"]');
      const active = document.activeElement;
      if (dialog && active && active !== document.body && !dialog.contains(active)) return;
      const idx = ['1', '2', '3'].indexOf(e.key);
      if (idx < 0) return;
      e.preventDefault();
      pickRef.current(RATING_ORDER[idx]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const oggetto = isMultiTopicSession
    ? `${materia?.nome || 'Materia'} · ${multiTopicNodes.length} argomenti`
    : nodo
    ? nodo.nome
    : materia
    ? materia.nome
    : null;

  return (
    <Modal open={open} onClose={() => !submitting && onClose()} title="Sessione completata" maxWidth={isMultiTopicSession ? 'max-w-2xl' : 'max-w-lg'}>
      <div ref={bodyRef} className="space-y-5">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-400/25 text-emerald-300 flex items-center justify-center shrink-0">
            <Icon name="check" className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-white flex items-center gap-2 flex-wrap">
              <span>
                <span className="ds-num">{minutes} min</span> di focus registrati
              </span>
              {overdrive && <span className={BADGE.red}>Overdrive</span>}
              {isMultiTopicSession && (
                <span className={BADGE.cyan}>
                  <Icon name="swap" className="w-3 h-3" />
                  Multi-argomento
                </span>
              )}
            </p>
            {oggetto && <p className="text-[13px] text-slate-400 mt-0.5 break-words">{oggetto}</p>}
          </div>
        </div>

        {isMultiTopicSession ? (
          <div className="ds-well p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="ds-eyebrow flex items-center gap-1.5">
                <Icon name="layers" className="w-3.5 h-3.5 text-secondary" />
                Ripartizione sessione (aggiorna K.A.R.E.N.)
              </p>
              <div className="flex items-center gap-2 text-xs">
                <span className={`ds-num font-semibold ${multiMinutesSum === minutes ? 'text-emerald-300' : 'text-accent'}`}>
                  {multiMinutesSum}/{minutes} min
                </span>
                {multiMinutesSum !== minutes && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={rebalanceMultiMinutes}
                    className="rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent hover:bg-accent/20 transition-colors"
                  >
                    Ribilancia
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2.5 max-h-[340px] overflow-y-auto af-scroll pr-1">
              {multiTopicNodes.map((n) => {
                const nMode = multiModes[n.id] || WORK_MODE.STUDIO;
                const nCompleted = n.status === 'COMPLETED';
                const nBreak = nodeWorkBreakdown(n, calibration, { materiaId: materia?.id || null });
                const nModes = nCompleted ? [WORK_MODE.RIPASSO, WORK_MODE.ESERCIZI] : [WORK_MODE.STUDIO, WORK_MODE.SINTESI, WORK_MODE.ESERCIZI];
                const nOggiPag = intero(multiPages[n.id]);
                const nRestano = nBreak.pagineStudioResidue;
                const nCanClose = !nCompleted && nMode !== WORK_MODE.RIPASSO;
                const nMissingRecall = nMode === WORK_MODE.RIPASSO && nCompleted && !multiRecall[n.id];
                const nAnteprima =
                  nMode === WORK_MODE.RIPASSO && nCompleted
                    ? (() => {
                        try {
                          return previewReviewIntervals(n, planningExamDate(materia), {
                            todayKey: todayDateOnlyKey(),
                            load: reviewLoadByDate(sfideMateria, n.id)
                          });
                        } catch {
                          return null;
                        }
                      })()
                    : null;

                return (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-3 space-y-2.5 bg-panel transition-colors ${
                      nMissingRecall ? 'border-accent/50' : 'border-line'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-100 leading-snug break-words">{n.nome}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5 ds-num">
                          {nCompleted
                            ? 'Completato · ripasso Spider-Sense'
                            : nBreak.pagineStudioTarget > 0
                            ? `${nBreak.pagineStudiate}/${nBreak.pagineStudioTarget} pag. studiate`
                            : 'Senza pagine assegnate'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min={0}
                          max={minutes}
                          step={1}
                          inputMode="numeric"
                          value={multiMinutes[n.id] ?? '0'}
                          disabled={submitting}
                          aria-label={`Minuti dedicati a ${n.nome}`}
                          onChange={(e) => setMultiMinutes((prev) => ({ ...prev, [n.id]: e.target.value }))}
                          className={`${INPUT_SM} !w-16 text-right ds-num`}
                        />
                        <span className="text-xs text-slate-500">min</span>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => removeTopicFromMulti(n.id)}
                          aria-label={`Rimuovi ${n.nome}`}
                          className="ds-icon-btn !w-7 !h-7 hover:!text-primary"
                          title={multiTopicIds.length <= 2 ? 'Torna a singolo argomento' : 'Rimuovi argomento'}
                        >
                          <Icon name="close" className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {nModes.map((m) => {
                        const meta = WORK_MODE_META[m];
                        const active = nMode === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            disabled={submitting}
                            onClick={() => setMultiModes((prev) => ({ ...prev, [n.id]: m }))}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                              active ? `${meta.border} ${meta.bg} ${meta.color}` : 'border-line bg-surface text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <Icon name={meta.icon} className="w-3 h-3" />
                            {meta.label}
                          </button>
                        );
                      })}
                      {nCanClose && (
                        <button
                          type="button"
                          disabled={submitting}
                          aria-pressed={!!multiComplete[n.id]}
                          onClick={() => setMultiComplete((prev) => ({ ...prev, [n.id]: !prev[n.id] }))}
                          className={`ml-auto inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                            multiComplete[n.id]
                              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                              : 'border-line bg-surface text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Icon name="check" className="w-3 h-3" />
                          {multiComplete[n.id] ? 'Chiude & avvia FSRS' : 'Chiudi nodo'}
                        </button>
                      )}
                    </div>

                    {nMode === WORK_MODE.STUDIO && (
                      <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                        <span className="text-xs text-slate-400">Pagine studiate oggi</span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <input
                            type="number"
                            min={0}
                            max={nRestano > 0 ? nRestano : undefined}
                            step={1}
                            inputMode="numeric"
                            value={multiPages[n.id] ?? ''}
                            placeholder="0"
                            disabled={submitting || (nBreak.pagineStudioTarget > 0 && nRestano === 0)}
                            aria-label={`Pagine studiate su ${n.nome}`}
                            onChange={(e) => {
                              const v = e.target.value;
                              const pg = intero(v);
                              setMultiPages((prev) => ({ ...prev, [n.id]: v }));
                              if (nBreak.pagineStudioTarget > 0 && nRestano > 0 && pg >= nRestano) {
                                setMultiComplete((prev) => ({ ...prev, [n.id]: true }));
                              }
                            }}
                            className={`${INPUT_SM} !w-16 text-right ds-num`}
                          />
                          {nRestano > 0 && (
                            <>
                              {[1, 2].filter((st) => st < nRestano).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => {
                                    const nextV = Math.min(nRestano, nOggiPag + st);
                                    setMultiPages((prev) => ({ ...prev, [n.id]: String(nextV) }));
                                    if (nextV >= nRestano) setMultiComplete((prev) => ({ ...prev, [n.id]: true }));
                                  }}
                                  className="rounded-md border border-line bg-surface px-2 py-1 text-[11px] text-slate-300 hover:border-secondary/60 hover:text-secondary ds-num"
                                >
                                  +{st}
                                </button>
                              ))}
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                  setMultiPages((prev) => ({ ...prev, [n.id]: String(nRestano) }));
                                  setMultiComplete((prev) => ({ ...prev, [n.id]: true }));
                                }}
                                className="rounded-md border border-secondary/40 bg-secondary/10 px-2 py-1 text-[11px] font-medium text-secondary hover:bg-secondary/20 ds-num"
                              >
                                Tutte ({nRestano})
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {nMode === WORK_MODE.SINTESI && (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-xs text-slate-400">Pagine di fonte snellite</span>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          inputMode="numeric"
                          value={multiFontePages[n.id] ?? ''}
                          placeholder="0"
                          disabled={submitting}
                          aria-label={`Pagine di fonte snellite su ${n.nome}`}
                          onChange={(e) => setMultiFontePages((prev) => ({ ...prev, [n.id]: e.target.value }))}
                          className={`${INPUT_SM} !w-20 text-right ds-num`}
                        />
                      </div>
                    )}

                    {nMode === WORK_MODE.ESERCIZI && (
                      <div className="flex items-center gap-3 flex-wrap pt-0.5">
                        <label className="flex items-center gap-1.5 text-xs text-slate-400">
                          Svolti
                          <input
                            type="number"
                            min={0}
                            max={200}
                            step={1}
                            inputMode="numeric"
                            value={multiExDone[n.id] ?? ''}
                            placeholder="0"
                            disabled={submitting}
                            onChange={(e) => setMultiExDone((prev) => ({ ...prev, [n.id]: e.target.value }))}
                            className={`${INPUT_SM} !w-16 text-right ds-num`}
                          />
                        </label>
                        <label className="flex items-center gap-1.5 text-xs text-slate-400">
                          Corretti
                          <input
                            type="number"
                            min={0}
                            max={intero(multiExDone[n.id]) || 200}
                            step={1}
                            inputMode="numeric"
                            value={multiExOk[n.id] ?? ''}
                            placeholder="0"
                            disabled={submitting || intero(multiExDone[n.id]) === 0}
                            onChange={(e) => setMultiExOk((prev) => ({ ...prev, [n.id]: e.target.value }))}
                            className={`${INPUT_SM} !w-16 text-right ds-num`}
                          />
                        </label>
                      </div>
                    )}

                    {nMode === WORK_MODE.RIPASSO && nCompleted && (
                      <div className="space-y-1.5 pt-0.5">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="radiogroup" aria-label={`Quanto ricordavi di ${n.nome}`}>
                          {RECALL_ORDER.map((r) => {
                            const meta = REVIEW_RATING_META[r];
                            const attivo = multiRecall[n.id] === r;
                            return (
                              <button
                                key={r}
                                type="button"
                                role="radio"
                                aria-checked={attivo}
                                disabled={submitting}
                                onClick={() => setMultiRecall((prev) => ({ ...prev, [n.id]: r }))}
                                className={`rounded-lg border px-2 py-1.5 text-left transition-colors disabled:opacity-40 ${
                                  attivo ? `${meta.border} bg-white/[0.06]` : 'border-line bg-surface hover:border-line-strong'
                                }`}
                              >
                                <span className={`block text-[11px] font-semibold ${attivo ? meta.color : 'text-slate-200'}`}>{meta.label}</span>
                                {nAnteprima?.[r] != null && (
                                  <span className="block text-[10px] text-slate-500 ds-num">{giorniLabel(nAnteprima[r])}</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {nMissingRecall && (
                          <p className="text-[11px] text-accent">Seleziona quanto ricordavi per aggiornare lo Spider-Sense.</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {multiAvailableToAdd.length > 0 && (
              <div className="space-y-2">
                {!multiPickerOpen ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setMultiPickerOpen(true)}
                    className="ds-btn ds-btn-ghost ds-btn-sm"
                  >
                    <Icon name="plusCircle" className="w-3.5 h-3.5 text-secondary" />
                    Aggiungi un altro argomento
                  </button>
                ) : (
                  <div className="rounded-lg border border-line bg-panel p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-300">Scegli argomento da aggiungere</span>
                      <button type="button" onClick={() => setMultiPickerOpen(false)} className="ds-icon-btn !w-6 !h-6">
                        <Icon name="close" className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto af-scroll">
                      {multiAvailableToAdd.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => addTopicToMulti(s.id)}
                          className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-slate-200 hover:border-secondary/60 hover:text-secondary transition-colors"
                        >
                          {s.nome}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          modi.length > 0 && (
          <div className="ds-well p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="ds-eyebrow flex items-center gap-1.5">
                <Icon name={WORK_MODE_META[mode]?.icon || 'flask'} className={`w-3.5 h-3.5 ${WORK_MODE_META[mode]?.color || 'text-accent'}`} />
                Come l’hai spesa
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                {mode === WORK_MODE.SINTESI && haFontiAperte && (
                  <span className="text-xs text-slate-500">{pagineLabel(src.residue)} di fonte ancora da snellire</span>
                )}
                {nodo && sfideMateria.length >= 2 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      const nextCandidate = sfideMateria.find((s) => s && s.id !== nodo.id);
                      if (!nextCandidate) return;
                      const half1 = Math.max(1, Math.floor(minutes / 2));
                      const half2 = Math.max(0, minutes - half1);
                      setMultiTopicIds([nodo.id, nextCandidate.id]);
                      setMultiMinutes({ [nodo.id]: String(half1), [nextCandidate.id]: String(half2) });
                      setMultiModes({
                        [nodo.id]: mode,
                        [nextCandidate.id]: nextCandidate.status === 'COMPLETED' ? WORK_MODE.RIPASSO : WORK_MODE.STUDIO
                      });
                      setMultiActive(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-panel px-2 py-0.5 text-[11px] text-slate-300 hover:border-secondary/60 hover:text-secondary transition-colors"
                  >
                    <Icon name="swap" className="w-3 h-3" />
                    Dividi su più argomenti
                  </button>
                )}
              </div>
            </div>

            {(sintesiDichiarata || isBossSession) && materia && opzioniNodo.length > 1 && (
              <div>
                <p className={LABEL}>Argomento su cui hai lavorato</p>
                <Dropdown compact value={nodoId} onChange={cambiaNodo} options={opzioniNodo} disabled={submitting} ariaLabel="Argomento su cui hai lavorato" />
              </div>
            )}

            <div className={`ds-segmented grid w-full ${modi.length === 2 ? 'grid-cols-2' : modi.length === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}`} role="radiogroup" aria-label="Modo di lavoro della sessione">
              {modi.map((m) => {
                const meta = WORK_MODE_META[m];
                const attivo = mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={attivo}
                    disabled={submitting}
                    onClick={() => setMode(m)}
                    className="justify-center !min-h-[2.25rem] disabled:opacity-40"
                  >
                    <Icon name={meta.icon} className={`w-4 h-4 shrink-0 ${attivo ? meta.color : ''}`} />
                    {meta.label}
                  </button>
                );
              })}
            </div>

            {mode === WORK_MODE.SINTESI && (
              <div className="space-y-3">
                {!nodo ? (
                  <p className="text-xs text-slate-500 leading-relaxed">Senza un argomento la sessione conta per la materia, ma non aggiorna le pagine di nessun nodo.</p>
                ) : fontiAperte.length > 0 ? (
                  <div className="space-y-2.5">
                    {src?.inherited && src?.owner && (
                      <p className="text-xs text-primary flex items-center gap-1.5">
                        <Icon name="link" className="w-3.5 h-3.5 shrink-0" />
                        <span>Fonti del capitolo (dal Boss: {src.owner.nome}) — aggiorni direttamente il Boss</span>
                      </p>
                    )}
                    <p className="text-[13px] text-slate-400">Pagine snellite oggi, fonte per fonte</p>
                    {fontiAperte.map((f) => {
                      const meta = FONTE_TIPO_META[f.tipo] || FONTE_TIPO_META.ALTRO;
                      const totali = Math.max(0, Math.round(Number(f.pagine) || 0));
                      const fatte = Math.min(totali, Math.max(0, Math.round(Number(f.pagineFatte) || 0)));
                      const restano = totali - fatte;
                      const inputId = `${baseId}-${f.id}`;
                      const valore = pagineFonte[f.id] ?? '';
                      const oltre = intero(valore) > restano;
                      return (
                        <div key={f.id} className="flex items-center gap-3">
                          <label htmlFor={inputId} className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 text-sm text-slate-200 min-w-0">
                              <Icon name={meta.icon} className="w-3.5 h-3.5 shrink-0 text-accent" />
                              <span className="break-words">{f.etichetta ? `${meta.short} · ${f.etichetta}` : meta.label}</span>
                            </span>
                            <span className={`block text-xs ds-num mt-0.5 ${oltre ? 'text-accent' : 'text-slate-500'}`}>
                              {oltre ? `ne restano solo ${restano}: conto quelle` : `${fatte} di ${totali} già snellite`}
                            </span>
                          </label>
                          <input
                            id={inputId}
                            type="number"
                            min={0}
                            max={restano}
                            step={1}
                            inputMode="numeric"
                            value={valore}
                            onChange={(e) => setPagineFonte((prev) => ({ ...prev, [f.id]: e.target.value }))}
                            placeholder={fontiAperte.length === 1 && suggerite ? `~${Math.min(suggerite, restano)}` : '0'}
                            disabled={submitting}
                            className={`${INPUT_SM} !w-24 shrink-0 text-right ds-num`}
                            aria-label={`Pagine snellite oggi: ${meta.label}${f.etichetta ? ` ${f.etichetta}` : ''}`}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {src && src.totali > 0
                      ? 'Le fonti di questo argomento sono già tutte snellite.'
                      : 'Questo argomento non ha fonti: aggiungile nel Web-Matrix (Forgia degli Appunti) per tenere il conto delle pagine snellite.'}
                  </p>
                )}

                {nodo && (
                  <div className="flex items-center gap-3">
                    <label htmlFor={appuntiId} className="min-w-0 flex-1 text-sm text-slate-200">
                      Pagine tue prodotte
                      <span className="block text-xs text-slate-500 mt-0.5">i tuoi appunti definitivi</span>
                    </label>
                    <input
                      id={appuntiId}
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={pagineAppunti}
                      onChange={(e) => setPagineAppunti(e.target.value)}
                      placeholder="0"
                      disabled={submitting}
                      className={`${INPUT_SM} !w-24 shrink-0 text-right ds-num`}
                    />
                  </div>
                )}

                {nodo && (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Facoltativi: lasciandoli vuoti si registra solo il tempo. Le pagine vanno dritte sul nodo e sono i numeri con cui K.A.R.E.N. impara il tuo
                    ritmo di sintesi.
                  </p>
                )}
              </div>
            )}

            {mode === WORK_MODE.STUDIO &&
              (isBossSession ? (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <p className="text-[13px] font-medium text-slate-200 flex items-center gap-1.5">
                      <Icon name="layers" className="w-3.5 h-3.5 text-secondary shrink-0" />
                      Ripartisci sui sotto-argomenti del capitolo
                    </p>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Indica quante pagine hai studiato (o segna su quali hai lavorato): i {minutes} min vengono ripartiti in proporzione sui sotto-argomenti invece di restare sul Boss.
                    </p>
                  </div>
                  <div className="space-y-2 max-h-56 overflow-y-auto af-scroll pr-1">
                    {figliBossAperti.map((child) => {
                      const bChild = nodeWorkBreakdown(child, calibration, { materiaId: materia?.id || null });
                      const tot = bChild.pagineStudioTarget;
                      const fatte = bChild.pagineStudiate;
                      const restano = bChild.pagineStudioResidue;
                      const val = bossChildPages[child.id] ?? '';
                      const oggiPag = intero(val);
                      const worked = !!bossChildWorked[child.id] || oggiPag > 0;
                      const canMarkDone = tot > 0 ? fatte + oggiPag >= tot : worked;
                      const doneChecked = !!bossChildComplete[child.id];
                      return (
                        <div key={child.id} className="rounded-lg border border-line bg-panel px-3 py-2 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-slate-200 truncate">{child.nome}</p>
                              <p className="text-[11px] text-slate-500 ds-num">
                                {tot > 0 ? `${fatte}/${tot} pag. studiate` : 'Senza pagine assegnate'}
                              </p>
                            </div>
                            {tot > 0 ? (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <input
                                  type="number"
                                  min={0}
                                  max={restano || undefined}
                                  step={1}
                                  inputMode="numeric"
                                  value={val}
                                  disabled={submitting || restano === 0}
                                  placeholder="0"
                                  aria-label={`Pagine studiate su ${child.nome}`}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    const pag = intero(v);
                                    setBossChildPages((prev) => ({ ...prev, [child.id]: v }));
                                    if (pag === 0) {
                                      setBossChildComplete((prev) => ({ ...prev, [child.id]: false }));
                                    } else if (tot > 0 && fatte + pag >= tot) {
                                      setBossChildComplete((prev) => ({ ...prev, [child.id]: true }));
                                    }
                                  }}
                                  className={`${INPUT_SM} !w-16 text-right ds-num`}
                                />
                                {restano > 0 && (
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => {
                                      setBossChildPages((prev) => ({ ...prev, [child.id]: String(restano) }));
                                      setBossChildComplete((prev) => ({ ...prev, [child.id]: true }));
                                    }}
                                    className="rounded-md border border-line bg-surface px-2 py-1 text-[11px] text-slate-300 hover:border-secondary/60 hover:text-secondary transition-colors"
                                  >
                                    Tutte
                                  </button>
                                )}
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={submitting}
                                aria-pressed={worked}
                                onClick={() => {
                                  setBossChildWorked((prev) => {
                                    const next = !prev[child.id];
                                    if (!next) setBossChildComplete((cPrev) => ({ ...cPrev, [child.id]: false }));
                                    return { ...prev, [child.id]: next };
                                  });
                                }}
                                className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors shrink-0 ${
                                  worked
                                    ? 'border-secondary/60 bg-secondary/15 text-secondary font-semibold'
                                    : 'border-line bg-surface text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                {worked ? 'Lavorato' : 'Ci ho lavorato'}
                              </button>
                            )}
                          </div>
                          {canMarkDone && (() => {
                            const todayKey = todayDateOnlyKey();
                            const childSched = computeInitialReview(planningExamDate(materia), {
                              sfida: child,
                              todayKey
                            });
                            const childDays = Math.max(1, daysBetweenDateKeys(todayKey, childSched.nextReviewDate) ?? 1);
                            return (
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  disabled={submitting}
                                  aria-pressed={doneChecked}
                                  onClick={() => setBossChildComplete((prev) => ({ ...prev, [child.id]: !prev[child.id] }))}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
                                    doneChecked
                                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300 font-semibold'
                                      : 'border-line bg-surface text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  <Icon name="check" className="w-3 h-3" />
                                  {doneChecked
                                    ? `Verrà chiuso · 1° ripasso ${childDays <= 1 ? 'domani' : `fra ${childDays} gg`}`
                                    : 'Chiudi · avvia ripassi'}
                                </button>
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>
                  {bossAllocPreview.length > 0 && (
                    <div className="rounded-lg border border-secondary/30 bg-secondary/[0.06] px-3 py-2 text-[11px] text-slate-300 ds-num">
                      <span className="font-semibold text-secondary">Ripartizione automatica: </span>
                      {bossAllocPreview
                        .map((a) => {
                          const c = figliBossAperti.find((x) => x.id === a.sfidaId);
                          return `${c?.nome || a.sfidaId} ${a.minutes}′${a.pagineStudiate > 0 ? ` (+${a.pagineStudiate} pag.)` : ''}`;
                        })
                        .join(' · ')}
                    </div>
                  )}
                </div>
              ) : nodo && nodoBreakdown && nodoBreakdown.pagineStudioTarget > 0 ? (
                <div className="space-y-2.5">
                  {(() => {
                    const tot = nodoBreakdown.pagineStudioTarget;
                    const fatte = nodoBreakdown.pagineStudiate;
                    const restano = nodoBreakdown.pagineStudioResidue;
                    const oggi = intero(pagineStudiateOggi);
                    const coperteTutte = restano === 0 || oggi >= restano;
                    const quickSteps = [1, 2, 5].filter((n) => n < restano);
                    return (
                      <>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <label htmlFor={`${baseId}-studio-pagine`} className="text-[13px] font-medium text-slate-200">
                            Pagine di teoria studiate oggi
                          </label>
                          <span className="text-xs text-slate-400 ds-num">
                            {fatte}/{tot} pag. · {restano > 0 ? `ne restano ${restano}` : 'tutte coperte'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <input
                            id={`${baseId}-studio-pagine`}
                            type="number"
                            min={0}
                            max={restano || undefined}
                            step={1}
                            inputMode="numeric"
                            value={pagineStudiateOggi}
                            onChange={(e) => {
                              const v = e.target.value;
                              setPagineStudiateOggi(v);
                              if (mostraTermina && restano > 0 && intero(v) >= restano && !autoCompletedOnceRef.current) {
                                autoCompletedOnceRef.current = true;
                                setCompletaNodo(true);
                              }
                            }}
                            placeholder={suggeriteStudio && restano > 0 ? `~${Math.min(suggeriteStudio, restano)}` : '0'}
                            disabled={submitting || restano === 0}
                            className={`${INPUT_SM} !w-24 text-right ds-num`}
                          />
                          {restano > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {quickSteps.map((step) => (
                                <button
                                  key={step}
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => {
                                    const nextVal = Math.min(restano, oggi + step);
                                    setPagineStudiateOggi(String(nextVal));
                                    if (mostraTermina && nextVal >= restano && !autoCompletedOnceRef.current) {
                                      autoCompletedOnceRef.current = true;
                                      setCompletaNodo(true);
                                    }
                                  }}
                                  className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-slate-300 hover:border-secondary/60 hover:text-secondary transition-colors ds-num"
                                >
                                  +{step}
                                </button>
                              ))}
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => {
                                  setPagineStudiateOggi(String(restano));
                                  if (mostraTermina) {
                                    autoCompletedOnceRef.current = true;
                                    setCompletaNodo(true);
                                  }
                                }}
                                className="rounded-md border border-secondary/40 bg-secondary/10 px-2.5 py-1 text-xs font-medium text-secondary hover:bg-secondary/20 transition-colors ds-num"
                              >
                                Tutte ({restano})
                              </button>
                            </div>
                          )}
                        </div>
                        {coperteTutte ? (
                          <div className="text-xs text-emerald-300 leading-relaxed rounded-lg border border-emerald-400/25 bg-emerald-500/[0.06] px-2.5 py-2 flex items-center justify-between gap-2.5 flex-wrap">
                            <span className="min-w-0 flex-1">
                              Tutte le pagine coperte: anche se ci hai messo meno del tempo stimato, puoi chiudere l’argomento e avviare Spider-Sense.
                            </span>
                            {mostraTermina && !completaNodo && (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => setCompletaNodo(true)}
                                className="rounded-md border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 transition-colors shrink-0"
                              >
                                Segna completato
                              </button>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500 leading-relaxed">
                            Facoltativo: scala le ore residue in base alle pagine davvero studiate e insegna a K.A.R.E.N. la tua velocità reale.
                          </p>
                        )}
                      </>
                    );
                  })()}
                </div>
              ) : (
                <p className="text-xs text-slate-500 leading-relaxed">{WORK_MODE_META.STUDIO.hint}</p>
              ))}

            {mode === WORK_MODE.RIPASSO &&
              (chiediRicordo ? (
                <div className="space-y-2">
                  <p className="text-[13px] text-slate-300">Quanto ricordavi, prima di riaprire gli appunti?</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Quanto ricordavi">
                    {RECALL_ORDER.map((r) => {
                      const meta = REVIEW_RATING_META[r];
                      const attivo = recall === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          role="radio"
                          aria-checked={attivo}
                          disabled={submitting}
                          onClick={() => setRecall(r)}
                          title={meta.hint}
                          className={`rounded-lg border px-2.5 py-2 text-left transition-colors disabled:opacity-40 ${
                            attivo ? `${meta.border} bg-white/[0.05]` : 'border-line bg-surface hover:border-line-strong'
                          }`}
                        >
                          <span className={`block text-sm font-semibold ${attivo ? meta.color : 'text-slate-200'}`}>{meta.label}</span>
                          {anteprima?.[r] != null && <span className="block text-[11px] text-slate-500 mt-0.5 ds-num">ripasso {giorniLabel(anteprima[r])}</span>}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Sii onesto: è il voto con cui lo Spider-Sense decide quando ripresentarti l’argomento. «Non ricordavo» non toglie niente, lo rimette solo
                    vicino.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500 leading-relaxed">
                  Ripasso libero sulla materia: si registra il tempo. Per aggiornare la memoria di un argomento, avvia il ripasso dal suo nodo o dai ripassi di oggi.
                </p>
              ))}

            {mode === WORK_MODE.ESERCIZI && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="block text-[13px] text-slate-300 mb-1">Esercizi svolti</span>
                    <input
                      type="number"
                      min={0}
                      max={200}
                      step={1}
                      inputMode="numeric"
                      value={eserciziFatti}
                      onChange={(e) => setEserciziFatti(e.target.value)}
                      placeholder="0"
                      disabled={submitting}
                      className={`${INPUT_SM} text-right ds-num`}
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[13px] text-slate-300 mb-1">di cui corretti</span>
                    <input
                      type="number"
                      min={0}
                      max={intero(eserciziFatti) || 200}
                      step={1}
                      inputMode="numeric"
                      value={eserciziCorretti}
                      onChange={(e) => setEserciziCorretti(e.target.value)}
                      placeholder="0"
                      disabled={submitting || intero(eserciziFatti) === 0}
                      className={`${INPUT_SM} text-right ds-num`}
                    />
                  </label>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Facoltativi, ma sono il dato con cui si misura la tua pratica per lo scritto: corretti vuol dire senza guardare la soluzione.
                </p>
                {intero(eserciziFatti) > intero(eserciziCorretti) && (
                  <div className="pt-1 space-y-1.5">
                    <p className="text-xs text-slate-400">Dove hai perso punti? (facoltativo)</p>
                    <div className="flex flex-wrap gap-1.5">
                      {ERROR_TAG_LIST.map((tag) => {
                        const active = errorTags.includes(tag.id);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            aria-pressed={active}
                            disabled={submitting}
                            title={tag.tip}
                            onClick={() => toggleErrorTag(tag.id)}
                            className={`rounded-full border px-2.5 py-1 text-xs transition-colors disabled:opacity-40 ${
                              active
                                ? 'border-accent/60 bg-accent/15 text-accent font-semibold'
                                : 'border-line bg-surface text-slate-400 hover:border-line-strong hover:text-slate-200'
                            }`}
                          >
                            {tag.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )
        )}

        {nodo && (
          <div className="ds-well p-3.5 space-y-1.5">
            <label htmlFor={reminderId} className="ds-eyebrow flex items-center gap-1.5">
              <Icon name="pin" className="w-3.5 h-3.5 text-accent" />
              Nota da ricordare all’esame
              <span className="normal-case tracking-normal font-normal text-slate-500">· facoltativa</span>
            </label>
            <input
              id={reminderId}
              type="text"
              maxLength={240}
              value={examReminderText}
              onChange={(e) => setExamReminderText(e.target.value)}
              disabled={submitting}
              placeholder="Es. Integrali razionali: controlla sempre Δ < 0 prima di scomporre"
              className={INPUT_SM}
            />
          </div>
        )}

        {nodo && (
          <div className="ds-well p-4 space-y-2.5">
            <p className="ds-eyebrow flex items-center gap-1.5">
              <Icon name="sparkles" className="w-3.5 h-3.5 text-secondary" />
              Tecnica usata
              <span className="normal-case tracking-normal font-normal text-slate-500">· facoltativa</span>
            </p>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tecnica di studio usata">
              {STUDY_TECHNIQUE_ORDER.map((id) => {
                const meta = STUDY_TECHNIQUE_META[id];
                const attiva = tecnica === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={attiva}
                    disabled={submitting}
                    title={meta.hint}
                    onClick={() => setTecnica((t) => (t === id ? null : id))}
                    className={`rounded-full border px-2.5 py-1 text-xs transition-colors disabled:opacity-40 ${
                      attiva ? 'border-secondary/60 bg-secondary/10 text-secondary font-semibold' : 'border-line bg-surface text-slate-300 hover:border-line-strong'
                    }`}
                  >
                    {meta.short}
                    {id === consigliata && <span className="ml-1 text-[10px] text-slate-500">· K.A.R.E.N.</span>}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {tecnica
                ? STUDY_TECHNIQUE_META[tecnica].hint
                : 'Dichiararla insegna a K.A.R.E.N. quale tecnica funziona per te: lo misura dai ripassi, dalle interrogazioni e dagli esercizi che seguono.'}
            </p>
          </div>
        )}

        {mostraTermina && !isMultiTopicSession && (
          <button
            type="button"
            role="switch"
            aria-checked={completaNodo}
            disabled={submitting}
            onClick={() => setCompletaNodo((v) => !v)}
            className={`w-full flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors disabled:opacity-40 ${
              completaNodo ? 'border-emerald-400/40 bg-emerald-500/[0.07]' : 'border-line bg-surface hover:border-line-strong'
            }`}
          >
            <span
              className={`mt-0.5 w-5 h-5 shrink-0 rounded-md border flex items-center justify-center transition-colors ${
                completaNodo ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300' : 'border-white/25 text-transparent'
              }`}
            >
              <Icon name="check" className="w-3.5 h-3.5" />
            </span>
            <span className="min-w-0">
              <span className={`block text-sm font-semibold ${completaNodo ? 'text-emerald-300' : 'text-slate-200'}`}>
                Prima passata finita: avvia i ripassi Spider-Sense
              </span>
              <span className="block text-xs text-slate-500 mt-0.5 leading-relaxed">
                Non significa saperlo già a memoria: «{nodo.nome}» passa a Completato e il primo ripasso FSRS scatta{' '}
                {firstReviewPreview
                  ? `${firstReviewPreview.days <= 1 ? 'domani' : `fra ${firstReviewPreview.days} gg`} (${firstReviewPreview.dateHuman})`
                  : 'fra 1–3 giorni'}
                , più i 3 passaggi pre-esame.
              </span>
            </span>
          </button>
        )}

        <div>
          <p className="text-xs font-medium text-slate-400 mb-2">Stato mentale a fine sessione (opzionale · sync Vitruvian)</p>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {[
              { id: 'lucido', label: 'Lucido' },
              { id: 'stanco', label: 'Stanco' },
              { id: 'rimuginio', label: 'Rimuginio' },
              { id: 'sovraccarico', label: 'Sovraccarico' }
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setMentalState((prev) => (prev === s.id ? null : s.id))}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  mentalState === s.id
                    ? 'border-secondary/60 bg-secondary/15 text-secondary font-medium'
                    : 'border-line bg-surface text-slate-400 hover:text-slate-200'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          {Array.isArray(parkedThoughts) && parkedThoughts.length > 0 && (
            <div className="mb-3 rounded-xl border border-amber-400/25 bg-amber-500/[0.06] px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="text-amber-200">
                Hai {parkedThoughts.length} {parkedThoughts.length === 1 ? 'pensiero parcheggiato' : 'pensieri parcheggiati'}.
              </span>
              {onReleaseThoughts && (
                <button
                  type="button"
                  onClick={() => onReleaseThoughts(parkedThoughts.map((t) => t.id))}
                  className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  Lascia andare tutti
                </button>
              )}
            </div>
          )}
          <p className="text-sm font-semibold text-slate-100 mb-1">Com’è andata la concentrazione?</p>
          <p className="text-xs text-slate-500 mb-2.5">
            {isMultiTopicSession && multiMissingRecallIds.length > 0
              ? `Prima indica quanto ricordavi su ${multiMissingRecallIds.length === 1 ? '1 argomento' : `${multiMissingRecallIds.length} argomenti`} in ripasso.`
              : chiediRicordo && !recall
              ? 'Prima dimmi quanto ricordavi, qui sopra.'
              : 'Non cambia gli XP: è un dato per te e per K.A.R.E.N.'}
          </p>
          <div className="grid grid-cols-1 gap-2">
            {RATING_ORDER.map((quality, idx) => {
              const meta = FOCUS_QUALITY_META[quality];
              const tone = RATING_TONE[quality];
              return (
                <button
                  key={quality}
                  type="button"
                  disabled={bloccato}
                  onClick={() => handlePick(quality)}
                  style={{ animationDelay: `${idx * 50}ms` }}
                  className="af-debrief-card group w-full flex items-center gap-3.5 rounded-xl border border-line bg-panel-2 px-4 py-3 text-left transition-colors hover:border-line-strong hover:bg-panel-3 disabled:opacity-40 disabled:pointer-events-none"
                >
                  <span className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${tone.tile}`}>
                    <Icon name={meta.icon} className="w-5 h-5" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-slate-100">{meta.label}</span>
                    <span className="block text-xs text-slate-400 mt-0.5">{meta.hint}</span>
                  </span>
                  <span className={`${tone.badge} shrink-0`}>{meta.badge}</span>
                  <span className="hidden sm:inline-flex ds-kbd shrink-0">{idx + 1}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}
