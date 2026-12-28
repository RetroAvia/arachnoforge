import React, { useState, useEffect, useId, useMemo, useRef, useCallback } from 'react';
import Modal from './Modal.jsx';
import { Icon } from './Icons.jsx';
import { WORK_MODE, suggestPagesForSession, nodeWorkBreakdown } from '../utils/sintesiEngine.js';
import { resolveEffectiveSources, allocateSessionAcrossChildren } from '../utils/nodeGraph.js';
import { argomentiSintesi } from '../utils/campusEngine.js';
import { deriveNodeStatus, NODE_STATUS, directChildrenOf } from '../utils/skillTree.js';
import { previewReviewIntervals, reviewLoadByDate, computeInitialReview } from '../utils/spiderSense.js';
import { planningExamDate } from '../utils/appelli.js';
import { todayDateOnlyKey, formatDateOnlyHuman, daysBetweenDateKeys } from '../utils/dateUtils.js';
import { pagineLabel } from '../utils/format.js';
import { INPUT_SM, BADGE } from '../utils/designSystem.js';
import { STUDY_TECHNIQUE_ORDER, STUDY_TECHNIQUE_META, isStudyTechnique } from '../data/studyTechniques.js';
import { reconcileTopicMinutes } from '../utils/multiTopicSession.js';
import { RATING_ORDER, intero } from './debrief/debriefHelpers.js';
import MultiTopicDebriefSection from './debrief/MultiTopicDebriefSection.jsx';
import DebriefModeSection from './debrief/DebriefModeSection.jsx';
import DebriefRatingSection from './debrief/DebriefRatingSection.jsx';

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
        topicAllocations.toSorted((a, b) => b.minutes - a.minutes)[0]?.workMode || WORK_MODE.STUDIO;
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

  const enableMultiTopic = useCallback(() => {
    if (!nodo) return;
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
  }, [nodo, sfideMateria, minutes, mode]);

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
          <MultiTopicDebriefSection
            minutes={minutes}
            submitting={submitting}
            multiTopicNodes={multiTopicNodes}
            multiTopicIds={multiTopicIds}
            multiMinutes={multiMinutes}
            setMultiMinutes={setMultiMinutes}
            multiModes={multiModes}
            setMultiModes={setMultiModes}
            multiPages={multiPages}
            setMultiPages={setMultiPages}
            multiFontePages={multiFontePages}
            setMultiFontePages={setMultiFontePages}
            multiExDone={multiExDone}
            setMultiExDone={setMultiExDone}
            multiExOk={multiExOk}
            setMultiExOk={setMultiExOk}
            multiRecall={multiRecall}
            setMultiRecall={setMultiRecall}
            multiComplete={multiComplete}
            setMultiComplete={setMultiComplete}
            multiMinutesSum={multiMinutesSum}
            rebalanceMultiMinutes={rebalanceMultiMinutes}
            removeTopicFromMulti={removeTopicFromMulti}
            multiAvailableToAdd={multiAvailableToAdd}
            multiPickerOpen={multiPickerOpen}
            setMultiPickerOpen={setMultiPickerOpen}
            addTopicToMulti={addTopicToMulti}
            calibration={calibration}
            materia={materia}
            sfideMateria={sfideMateria}
          />
        ) : (
          modi.length > 0 && (
            <DebriefModeSection
              modi={modi}
              mode={mode}
              setMode={setMode}
              submitting={submitting}
              materia={materia}
              nodo={nodo}
              sfideMateria={sfideMateria}
              haFontiAperte={haFontiAperte}
              src={src}
              fontiAperte={fontiAperte}
              sintesiDichiarata={sintesiDichiarata}
              isBossSession={isBossSession}
              opzioniNodo={opzioniNodo}
              nodoId={nodoId}
              cambiaNodo={cambiaNodo}
              baseId={baseId}
              appuntiId={appuntiId}
              pagineFonte={pagineFonte}
              setPagineFonte={setPagineFonte}
              pagineAppunti={pagineAppunti}
              setPagineAppunti={setPagineAppunti}
              suggerite={suggerite}
              suggeriteStudio={suggeriteStudio}
              minutes={minutes}
              figliBossAperti={figliBossAperti}
              calibration={calibration}
              bossChildPages={bossChildPages}
              setBossChildPages={setBossChildPages}
              bossChildWorked={bossChildWorked}
              setBossChildWorked={setBossChildWorked}
              bossChildComplete={bossChildComplete}
              setBossChildComplete={setBossChildComplete}
              bossAllocPreview={bossAllocPreview}
              nodoBreakdown={nodoBreakdown}
              pagineStudiateOggi={pagineStudiateOggi}
              setPagineStudiateOggi={setPagineStudiateOggi}
              mostraTermina={mostraTermina}
              completaNodo={completaNodo}
              setCompletaNodo={setCompletaNodo}
              autoCompletedOnceRef={autoCompletedOnceRef}
              chiediRicordo={chiediRicordo}
              recall={recall}
              setRecall={setRecall}
              anteprima={anteprima}
              eserciziFatti={eserciziFatti}
              setEserciziFatti={setEserciziFatti}
              eserciziCorretti={eserciziCorretti}
              setEserciziCorretti={setEserciziCorretti}
              errorTags={errorTags}
              toggleErrorTag={toggleErrorTag}
              onEnableMultiTopic={enableMultiTopic}
            />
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

        <DebriefRatingSection
          mentalState={mentalState}
          setMentalState={setMentalState}
          parkedThoughts={parkedThoughts}
          onReleaseThoughts={onReleaseThoughts}
          isMultiTopicSession={isMultiTopicSession}
          multiMissingRecallIds={multiMissingRecallIds}
          chiediRicordo={chiediRicordo}
          recall={recall}
          bloccato={bloccato}
          onPick={handlePick}
        />
      </div>
    </Modal>
  );
}
