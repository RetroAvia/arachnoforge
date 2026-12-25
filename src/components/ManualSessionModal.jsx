import React, { useEffect, useMemo, useState } from 'react';
import Modal from './Modal.jsx';
import Dropdown from './Dropdown.jsx';
import { Icon } from './Icons.jsx';
import { useArachnoForge } from '../context/ArachnoForgeContext.jsx';
import { WORK_MODE, WORK_MODE_META, nodeWorkBreakdown } from '../utils/sintesiEngine.js';
import { directChildrenOf, deriveNodeStatus, NODE_STATUS } from '../utils/skillTree.js';
import { resolveEffectiveSources, allocateSessionAcrossChildren } from '../utils/nodeGraph.js';
import { ERROR_TAG_LIST } from '../utils/errorNotebook.js';
import { REVIEW_RATING, REVIEW_RATING_META, computeInitialReview, reviewLoadByDate } from '../utils/spiderSense.js';
import { planningExamDate } from '../utils/appelli.js';
import { computeFocusXp, DIFFICULTY, FATIGUE_STAMINA_THRESHOLD } from '../utils/xpEngine.js';
import { todayDateOnlyKey, formatDateOnlyHuman, daysBetweenDateKeys } from '../utils/dateUtils.js';
import { formatInt } from '../utils/format.js';
import { BTN_PRIMARY, BTN_GHOST, INPUT_SM, LABEL, BADGE } from '../utils/designSystem.js';

const DURATION_PRESETS = [15, 25, 30, 45, 60, 90, 120];
const WORK_MODES = [WORK_MODE.STUDIO, WORK_MODE.SINTESI, WORK_MODE.ESERCIZI, WORK_MODE.RIPASSO];

export default function ManualSessionModal({
  open,
  onClose,
  defaultMateriaId = '',
  defaultSfidaId = '',
  defaultWorkMode = null
}) {
  const { state, actions, derived } = useArachnoForge();
  const todayKey = todayDateOnlyKey();

  const [dateKey, setDateKey] = useState(todayKey);
  const [hour, setHour] = useState(() => String(new Date().getHours()));
  const [materiaId, setMateriaId] = useState(defaultMateriaId || '');
  const [sfidaId, setSfidaId] = useState(defaultSfidaId || '');
  const [workMode, setWorkMode] = useState(defaultWorkMode || WORK_MODE.STUDIO);
  const [minutes, setMinutes] = useState('45');
  const [eserciziFatti, setEserciziFatti] = useState('');
  const [eserciziCorretti, setEserciziCorretti] = useState('');
  const [pagineFonte, setPagineFonte] = useState('');
  const [pagineAppunti, setPagineAppunti] = useState('');
  const [pagineStudiate, setPagineStudiate] = useState('');
  const [bossChildPages, setBossChildPages] = useState({});
  const [bossChildWorked, setBossChildWorked] = useState({});
  const [bossChildComplete, setBossChildComplete] = useState({});
  const [completaNodo, setCompletaNodo] = useState(false);
  const [reviewRating, setReviewRating] = useState('');
  const [errorTags, setErrorTags] = useState([]);
  const [examReminderText, setExamReminderText] = useState('');
  const [nota, setNota] = useState('');

  useEffect(() => {
    if (!open) return;
    const nowH = new Date().getHours();
    setDateKey(todayDateOnlyKey());
    setHour(String(nowH));
    setMateriaId(defaultMateriaId || '');
    setSfidaId(defaultSfidaId || '');
    setWorkMode(defaultWorkMode || WORK_MODE.STUDIO);
    setMinutes(defaultWorkMode === WORK_MODE.RIPASSO ? String(derived.calibration?.reviewMinutes || 15) : '45');
    setEserciziFatti('');
    setEserciziCorretti('');
    setPagineFonte('');
    setPagineAppunti('');
    setPagineStudiate('');
    setBossChildPages({});
    setBossChildWorked({});
    setBossChildComplete({});
    setCompletaNodo(false);
    setReviewRating('');
    setErrorTags([]);
    setExamReminderText('');
    setNota('');
  }, [open, defaultMateriaId, defaultSfidaId, defaultWorkMode, derived.calibration?.reviewMinutes]);

  const activeMaterie = useMemo(
    () => (Array.isArray(state.materie) ? state.materie : []).filter((m) => m && !m.examPassed),
    [state.materie]
  );

  const selectedMateria = useMemo(
    () => activeMaterie.find((m) => m.id === materiaId) || null,
    [activeMaterie, materiaId]
  );

  const hourOptions = useMemo(
    () => Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}:00` })),
    []
  );

  const materiaOptions = useMemo(
    () => [
      { value: '', label: 'Studio generico (nessuna materia)' },
      ...activeMaterie.map((m) => ({ value: m.id, label: m.nome }))
    ],
    [activeMaterie]
  );

  const sfidaOptions = useMemo(() => {
    if (!selectedMateria) {
      return [{ value: '', label: 'Seleziona prima una materia' }];
    }
    return [
      { value: '', label: 'Tutta la materia (generico)' },
      ...pendingNodes.map((s) => ({ value: s.id, label: s.nome, hint: 'Da studiare' })),
      ...completedNodes.map((s) => ({ value: s.id, label: s.nome, hint: 'Completato · Ripasso' }))
    ];
  }, [selectedMateria, pendingNodes, completedNodes]);

  const { pendingNodes, completedNodes } = useMemo(() => {
    const all = Array.isArray(selectedMateria?.sfide) ? selectedMateria.sfide : [];
    return {
      pendingNodes: all.filter((s) => s && s.status !== 'COMPLETED'),
      completedNodes: all.filter((s) => s && s.status === 'COMPLETED')
    };
  }, [selectedMateria]);

  const selectedNode = useMemo(() => {
    const all = Array.isArray(selectedMateria?.sfide) ? selectedMateria.sfide : [];
    return all.find((s) => s.id === sfidaId) || null;
  }, [selectedMateria, sfidaId]);

  const effectiveSrc = useMemo(
    () => (selectedNode ? resolveEffectiveSources(selectedNode, selectedMateria?.sfide || []) : null),
    [selectedNode, selectedMateria]
  );

  const figliBossAperti = useMemo(
    () =>
      selectedNode && selectedMateria
        ? directChildrenOf(selectedNode, selectedMateria.sfide || []).filter((c) => c && c.status !== 'COMPLETED')
        : [],
    [selectedNode, selectedMateria]
  );
  const isBossSession = figliBossAperti.length > 0;
  const selectedNodeBreakdown = useMemo(
    () =>
      selectedNode
        ? nodeWorkBreakdown(selectedNode, derived.calibration, {
            materiaId: selectedMateria?.id || null,
            containerBoss: isBossSession
          })
        : null,
    [selectedNode, derived.calibration, selectedMateria, isBossSession]
  );

  const toggleErrorTag = (tagId) => {
    setErrorTags((prev) => (prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]));
  };

  const handleMateriaSelect = (nextId) => {
    setMateriaId(nextId);
    setSfidaId('');
    setPagineStudiate('');
    setBossChildPages({});
    setBossChildWorked({});
    setBossChildComplete({});
    setCompletaNodo(false);
    setErrorTags([]);
  };

  const handleSfidaSelect = (nextId) => {
    setSfidaId(nextId);
    setPagineStudiate('');
    setBossChildPages({});
    setBossChildWorked({});
    setBossChildComplete({});
    setCompletaNodo(false);
    setErrorTags([]);
    const list = selectedMateria?.sfide || [];
    const node = list.find((s) => s.id === nextId);
    if (!node) return;
    const src = resolveEffectiveSources(node, list);
    if (node.status === 'COMPLETED') {
      setWorkMode(WORK_MODE.RIPASSO);
      setMinutes(String(derived.calibration?.reviewMinutes || 15));
    } else if (src.residue > 0 && !src.conclusa) {
      setWorkMode(WORK_MODE.SINTESI);
    } else {
      setWorkMode(WORK_MODE.STUDIO);
    }
  };

  const safeMinutes = Math.round(Number(minutes) || 0);
  const minutesValid = Number.isFinite(safeMinutes) && safeMinutes >= 5 && safeMinutes <= 480;

  const selectedNodeStatus = useMemo(
    () => (selectedNode && selectedMateria ? deriveNodeStatus(selectedNode, selectedMateria.sfide || []) : null),
    [selectedNode, selectedMateria]
  );
  const canCompleteSelectedLeaf =
    !isBossSession &&
    !!selectedNode &&
    (selectedNodeStatus === NODE_STATUS.AVAILABLE || selectedNodeStatus === NODE_STATUS.IN_PROGRESS);
  const firstReviewDaysLeaf = useMemo(() => {
    if (!canCompleteSelectedLeaf || !selectedMateria) return null;
    try {
      const sched = computeInitialReview(planningExamDate(selectedMateria), {
        sfida: selectedNode,
        todayKey,
        load: reviewLoadByDate(selectedMateria.sfide || [], selectedNode.id)
      });
      return Math.max(1, daysBetweenDateKeys(todayKey, sched.nextReviewDate) ?? 1);
    } catch {
      return null;
    }
  }, [canCompleteSelectedLeaf, selectedMateria, selectedNode, todayKey]);

  const bossAllocPreview = useMemo(() => {
    if (!isBossSession || workMode !== WORK_MODE.STUDIO || !minutesValid) return [];
    return allocateSessionAcrossChildren(
      safeMinutes,
      figliBossAperti.map((c) => ({
        sfidaId: c.id,
        pagineStudiate: Math.max(0, Math.round(Number(bossChildPages[c.id]) || 0)),
        worked: !!bossChildWorked[c.id],
        complete: !!bossChildComplete[c.id]
      }))
    );
  }, [isBossSession, workMode, minutesValid, safeMinutes, figliBossAperti, bossChildPages, bossChildWorked, bossChildComplete]);

  const previewXp = useMemo(() => {
    if (!minutesValid) return 0;
    const isFatigued = dateKey === todayKey && state.profile.stamina < FATIGUE_STAMINA_THRESHOLD;
    return computeFocusXp({
      focusMinutes: safeMinutes,
      baseMinutes: safeMinutes,
      cfu: selectedMateria ? selectedMateria.cfu : 0,
      isOverdrive: false,
      isFatigued,
      difficulty: selectedNode ? selectedNode.difficulty : DIFFICULTY.MEDIUM,
      streak: state.profile.streak,
      quality: null,
      xpBonusPct: derived.skillEffects.xpBonusPct,
      overdriveMultiplier: 1,
      streakThresholdBonus: derived.skillEffects.streakThresholdBonus,
      isMaxCarnage: false
    });
  }, [minutesValid, safeMinutes, dateKey, todayKey, state.profile.stamina, state.profile.streak, selectedMateria, selectedNode, derived.skillEffects]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!minutesValid) return;
    const f = Math.max(0, Math.round(Number(eserciziFatti) || 0));
    const c = Math.min(f, Math.max(0, Math.round(Number(eserciziCorretti) || 0)));
    actions.logManualSession({
      dateKey: dateKey <= todayKey ? dateKey : todayKey,
      hour: Math.max(0, Math.min(23, Math.round(Number(hour) || 0))),
      focusMinutes: safeMinutes,
      materiaId: materiaId || null,
      sfidaId: sfidaId || null,
      workMode,
      eserciziFatti: f,
      eserciziCorretti: c,
      errorTags: workMode === WORK_MODE.ESERCIZI && f > c ? errorTags : [],
      pagineFonte: Number(pagineFonte) || 0,
      pagineAppuntiProdotte: Number(pagineAppunti) || 0,
      pagineStudiate: !isBossSession && workMode === WORK_MODE.STUDIO ? Math.max(0, Math.round(Number(pagineStudiate) || 0)) : 0,
      bossAllocations: isBossSession && workMode === WORK_MODE.STUDIO && bossAllocPreview.length > 0 ? bossAllocPreview : null,
      sourceOwnerId: workMode === WORK_MODE.SINTESI ? effectiveSrc?.owner?.id || null : null,
      examReminderText: selectedNode ? examReminderText.trim() : '',
      reviewRating: reviewRating || null,
      nota
    });
    if (selectedMateria && workMode === WORK_MODE.STUDIO) {
      if (isBossSession && bossAllocPreview.length > 0) {
        bossAllocPreview
          .filter((a) => bossChildComplete[a.sfidaId])
          .forEach((a) => actions.completeSfida(selectedMateria.id, a.sfidaId));
      } else if (canCompleteSelectedLeaf && completaNodo && selectedNode) {
        actions.completeSfida(selectedMateria.id, selectedNode.id);
      }
    }
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Registra sessione manuale" maxWidth="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-xs text-slate-400 leading-relaxed">
          Studio offline sui libri o timer dimenticato? Registra il blocco qui: aggiorna Quota Odierna, Star Log, telemetria nodo e XP standard.
        </p>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="af-manual-date" className={LABEL}>Data</label>
            <input
              id="af-manual-date"
              type="date"
              value={dateKey}
              max={todayKey}
              onChange={(e) => setDateKey(e.target.value || todayKey)}
              className={INPUT_SM}
            />
          </div>
          <div>
            <label htmlFor="af-manual-hour" className={LABEL}>Ora indicativa</label>
            <Dropdown id="af-manual-hour" value={hour} onChange={setHour} options={hourOptions} compact ariaLabel="Ora indicativa" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="af-manual-materia" className={LABEL}>Materia</label>
            <Dropdown
              id="af-manual-materia"
              value={materiaId}
              onChange={handleMateriaSelect}
              options={materiaOptions}
              compact
              placeholder="Studio generico (nessuna materia)"
              ariaLabel="Materia"
            />
          </div>
          <div>
            <label htmlFor="af-manual-sfida" className={LABEL}>Argomento</label>
            <Dropdown
              id="af-manual-sfida"
              value={sfidaId}
              onChange={handleSfidaSelect}
              options={sfidaOptions}
              disabled={!selectedMateria}
              compact
              placeholder={selectedMateria ? 'Tutta la materia (generico)' : 'Seleziona prima una materia'}
              ariaLabel="Argomento"
            />
          </div>
        </div>

        <div>
          <span className={LABEL}>Tipo di lavoro</span>
          <div className="ds-segmented w-full !grid grid-cols-2 sm:grid-cols-4 gap-1">
            {WORK_MODES.map((m) => {
              const meta = WORK_MODE_META[m];
              const active = workMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setWorkMode(m)}
                  className={`ds-segmented-btn justify-center ${active ? 'is-active' : ''}`}
                >
                  <Icon name={meta.icon} className={`w-3.5 h-3.5 shrink-0 ${active ? meta.color : 'text-slate-500'}`} />
                  <span className="truncate">{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label htmlFor="af-manual-minutes" className={`${LABEL} !mb-0`}>Durata effettiva (minuti)</label>
            <span className="text-[11px] text-slate-500 ds-num">5–480 min</span>
          </div>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {DURATION_PRESETS.map((p) => {
              const active = safeMinutes === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setMinutes(String(p))}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium ds-num border transition-colors ${
                    active ? 'border-secondary/60 bg-secondary/15 text-secondary' : 'border-line bg-surface-2 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {p}′
                </button>
              );
            })}
          </div>
          <input
            id="af-manual-minutes"
            type="number"
            min={5}
            max={480}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            className={INPUT_SM}
          />
        </div>

        {workMode === WORK_MODE.STUDIO && selectedNode && (isBossSession || (selectedNodeBreakdown && selectedNodeBreakdown.pagineStudioTarget > 0)) && (
          <div className="ds-well p-3 space-y-2.5">
            {isBossSession ? (
              <>
                <p className="text-xs text-slate-300 font-medium">Ripartisci sui sotto-argomenti del capitolo</p>
                <div className="space-y-2 max-h-48 overflow-y-auto af-scroll pr-1">
                  {figliBossAperti.map((child) => {
                    const bChild = nodeWorkBreakdown(child, derived.calibration, { materiaId: selectedMateria?.id || null });
                    const tot = bChild.pagineStudioTarget;
                    const fatte = bChild.pagineStudiate;
                    const restano = bChild.pagineStudioResidue;
                    const oggiPag = Math.max(0, Math.round(Number(bossChildPages[child.id]) || 0));
                    const worked = !!bossChildWorked[child.id] || oggiPag > 0;
                    const canMarkDone = tot > 0 ? fatte + oggiPag >= tot : worked;
                    const doneChecked = !!bossChildComplete[child.id];
                    return (
                      <div key={child.id} className="rounded-lg border border-line bg-panel px-2.5 py-1.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-slate-200 truncate">{child.nome}</p>
                            <p className="text-[11px] text-slate-500 ds-num">
                              {tot > 0 ? `${fatte}/${tot} pag.` : 'senza pagine'}
                            </p>
                          </div>
                          {tot > 0 ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <input
                                type="number"
                                min={0}
                                max={restano || undefined}
                                value={bossChildPages[child.id] ?? ''}
                                disabled={restano === 0}
                                placeholder="0"
                                onChange={(e) => {
                                  const v = e.target.value;
                                  const pg = Math.max(0, Math.round(Number(v) || 0));
                                  setBossChildPages((prev) => ({ ...prev, [child.id]: v }));
                                  if (pg === 0) {
                                    setBossChildComplete((prev) => ({ ...prev, [child.id]: false }));
                                  } else if (fatte + pg >= tot) {
                                    setBossChildComplete((prev) => ({ ...prev, [child.id]: true }));
                                  }
                                }}
                                className={`${INPUT_SM} !w-16 text-right ds-num`}
                              />
                              {restano > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBossChildPages((prev) => ({ ...prev, [child.id]: String(restano) }));
                                    setBossChildComplete((prev) => ({ ...prev, [child.id]: true }));
                                  }}
                                  className="rounded-md border border-line bg-surface px-2 py-1 text-[11px] text-slate-300 hover:text-secondary"
                                >
                                  Tutte
                                </button>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setBossChildWorked((prev) => {
                                  const next = !prev[child.id];
                                  if (!next) setBossChildComplete((cPrev) => ({ ...cPrev, [child.id]: false }));
                                  return { ...prev, [child.id]: next };
                                });
                              }}
                              className={`rounded-full border px-2 py-0.5 text-[11px] ${
                                worked ? 'border-secondary/60 bg-secondary/15 text-secondary font-semibold' : 'border-line bg-surface text-slate-400'
                              }`}
                            >
                              {worked ? 'Lavorato' : 'Ci ho lavorato'}
                            </button>
                          )}
                        </div>
                        {canMarkDone && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              aria-pressed={doneChecked}
                              onClick={() => setBossChildComplete((prev) => ({ ...prev, [child.id]: !prev[child.id] }))}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
                                doneChecked
                                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300 font-semibold'
                                  : 'border-line bg-surface text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              <Icon name="check" className="w-3 h-3" />
                              {doneChecked ? 'Chiudi · avvia ripassi' : 'Chiudi · 1° ripasso'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {bossAllocPreview.length > 0 && (
                  <p className="text-[11px] text-secondary ds-num">
                    Ripartizione:{' '}
                    {bossAllocPreview
                      .map((a) => {
                        const c = figliBossAperti.find((x) => x.id === a.sfidaId);
                        return `${c?.nome || a.sfidaId} ${a.minutes}′${a.pagineStudiate > 0 ? ` (+${a.pagineStudiate}p)` : ''}`;
                      })
                      .join(' · ')}
                  </p>
                )}
              </>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <label htmlFor="af-manual-studio-pg" className={`${LABEL} !mb-0`}>Pagine di teoria studiate (opz.)</label>
                    <p className="text-[11px] text-slate-500 ds-num mt-0.5">
                      {selectedNodeBreakdown.pagineStudiate}/{selectedNodeBreakdown.pagineStudioTarget} pag. già studiate
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      id="af-manual-studio-pg"
                      type="number"
                      min={0}
                      max={selectedNodeBreakdown.pagineStudioResidue || undefined}
                      value={pagineStudiate}
                      disabled={selectedNodeBreakdown.pagineStudioResidue === 0}
                      onChange={(e) => {
                        const v = e.target.value;
                        const pg = Math.max(0, Math.round(Number(v) || 0));
                        setPagineStudiate(v);
                        if (
                          canCompleteSelectedLeaf &&
                          selectedNodeBreakdown.pagineStudioResidue > 0 &&
                          pg >= selectedNodeBreakdown.pagineStudioResidue
                        ) {
                          setCompletaNodo(true);
                        }
                      }}
                      placeholder="0"
                      className={`${INPUT_SM} !w-20 text-right ds-num`}
                    />
                    {selectedNodeBreakdown.pagineStudioResidue > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPagineStudiate(String(selectedNodeBreakdown.pagineStudioResidue));
                          if (canCompleteSelectedLeaf) setCompletaNodo(true);
                        }}
                        className="rounded-md border border-secondary/40 bg-secondary/10 px-2 py-1 text-xs font-medium text-secondary hover:bg-secondary/20 ds-num"
                      >
                        Tutte
                      </button>
                    )}
                  </div>
                </div>
                {canCompleteSelectedLeaf && (
                  <label className="flex items-start gap-2 cursor-pointer text-xs text-slate-300 pt-1 border-t border-line">
                    <input
                      type="checkbox"
                      checked={completaNodo}
                      onChange={(e) => setCompletaNodo(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-emerald-400 shrink-0"
                    />
                    <span>
                      Prima passata finita: chiudi e avvia ripassi Spider-Sense
                      {firstReviewDaysLeaf != null
                        ? ` (1° ripasso ${firstReviewDaysLeaf <= 1 ? 'domani' : `fra ${firstReviewDaysLeaf} gg`})`
                        : ''}
                    </span>
                  </label>
                )}
              </div>
            )}
          </div>
        )}

        {workMode === WORK_MODE.ESERCIZI && selectedNode && (
          <div className="ds-well p-3 space-y-2.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="af-manual-es-fatti" className={LABEL}>Esercizi svolti (opz.)</label>
                <input
                  id="af-manual-es-fatti"
                  type="number"
                  min={0}
                  max={500}
                  value={eserciziFatti}
                  onChange={(e) => setEserciziFatti(e.target.value)}
                  placeholder="Es. 5"
                  className={INPUT_SM}
                />
              </div>
              <div>
                <label htmlFor="af-manual-es-ok" className={LABEL}>Di cui corretti</label>
                <input
                  id="af-manual-es-ok"
                  type="number"
                  min={0}
                  max={Number(eserciziFatti) || 500}
                  value={eserciziCorretti}
                  onChange={(e) => setEserciziCorretti(e.target.value)}
                  placeholder="Es. 4"
                  className={INPUT_SM}
                />
              </div>
            </div>
            {Math.round(Number(eserciziFatti) || 0) > Math.min(Math.round(Number(eserciziFatti) || 0), Math.round(Number(eserciziCorretti) || 0)) && (
              <div className="space-y-1.5 pt-0.5">
                <p className="text-[11px] text-slate-400">Dove hai perso punti? (facoltativo)</p>
                <div className="flex flex-wrap gap-1.5">
                  {ERROR_TAG_LIST.map((tag) => {
                    const active = errorTags.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        aria-pressed={active}
                        title={tag.tip}
                        onClick={() => toggleErrorTag(tag.id)}
                        className={`rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                          active
                            ? 'border-accent/60 bg-accent/15 text-accent font-semibold'
                            : 'border-line bg-panel text-slate-400 hover:border-line-strong hover:text-slate-200'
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

        {workMode === WORK_MODE.SINTESI && selectedNode && (
          <div className="ds-well p-3 space-y-2.5">
            {effectiveSrc?.inherited && effectiveSrc?.owner && (
              <p className="text-xs text-primary flex items-center gap-1.5">
                <Icon name="link" className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Fonti del capitolo (dal Boss: {effectiveSrc.owner.nome} · {effectiveSrc.fatte}/{effectiveSrc.totali} pag.) — aggiorni direttamente il Boss
                </span>
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="af-manual-src-pg" className={LABEL}>Pagine fonte snellite (opz.)</label>
                <input
                  id="af-manual-src-pg"
                  type="number"
                  min={0}
                  max={2000}
                  value={pagineFonte}
                  onChange={(e) => setPagineFonte(e.target.value)}
                  placeholder="Es. 18"
                  className={INPUT_SM}
                />
              </div>
              <div>
                <label htmlFor="af-manual-app-pg" className={LABEL}>Pagine tuoi appunti</label>
                <input
                  id="af-manual-app-pg"
                  type="number"
                  min={0}
                  max={500}
                  value={pagineAppunti}
                  onChange={(e) => setPagineAppunti(e.target.value)}
                  placeholder="Es. 4"
                  className={INPUT_SM}
                />
              </div>
            </div>
          </div>
        )}

        {workMode === WORK_MODE.RIPASSO && selectedNode && selectedNode.status === 'COMPLETED' && (
          <div className="ds-well p-3 space-y-2">
            <span className={LABEL}>Giudizio richiamo FSRS (facoltativo)</span>
            <div className="grid grid-cols-4 gap-1.5">
              {Object.values(REVIEW_RATING).map((r) => {
                const meta = REVIEW_RATING_META[r];
                const active = reviewRating === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReviewRating((prev) => (prev === r ? '' : r))}
                    className={`px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active ? 'border-secondary/60 bg-secondary/15 text-white' : 'border-line bg-surface-2 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span className={meta.color}>{meta.label}</span>
                  </button>
                );
              })}
            </div>
            {dateKey < todayKey && (
              <p className="text-[11px] text-slate-500 leading-snug">
                Se scegli un giudizio, la memoria FSRS verrà datata al {formatDateOnlyHuman(dateKey)} (se non esistono ripassi più recenti).
              </p>
            )}
          </div>
        )}

        {selectedNode && (
          <div>
            <label htmlFor="af-manual-reminder" className={LABEL}>
              Nota da ricordare all’esame <span className="text-slate-500 font-normal">(opz.)</span>
            </label>
            <input
              id="af-manual-reminder"
              type="text"
              value={examReminderText}
              onChange={(e) => setExamReminderText(e.target.value)}
              maxLength={240}
              placeholder="Es. Controllare ipotesi di stazionarietà prima di Bernoulli"
              className={INPUT_SM}
            />
          </div>
        )}

        <div>
          <label htmlFor="af-manual-nota" className={LABEL}>Nota breve (facoltativa)</label>
          <input
            id="af-manual-nota"
            type="text"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            maxLength={160}
            placeholder="Es. Ripetuto teoremi su quaderno in biblioteca"
            className={INPUT_SM}
          />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/80 px-3.5 py-2.5 text-xs">
          <span className="text-slate-400">
            Politica equilibrata: nessun moltiplicatore Overdrive/Carnage.
          </span>
          <span className={`${BADGE.amber} shrink-0 ds-num`}>+{formatInt(previewXp)} XP</span>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button type="button" onClick={onClose} className={BTN_GHOST}>Annulla</button>
          <button type="submit" disabled={!minutesValid} className={BTN_PRIMARY}>
            <Icon name="check" className="w-4 h-4" />
            Salva sessione
          </button>
        </div>
      </form>
    </Modal>
  );
}
