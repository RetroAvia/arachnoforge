import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/Icons.jsx';
import Dropdown from '../../components/Dropdown.jsx';
import MathText from '../../components/MathText.jsx';
import { deriveNodeStatus, NODE_STATUS, isDescendant, directChildrenOf } from '../../utils/skillTree.js';
import { formatDateOnlyHuman, daysUntilDateOnly, daysBetweenDateKeys, todayDateOnlyKey } from '../../utils/dateUtils.js';
import { pagineLabel } from '../../utils/format.js';
import { DIFFICULTY_META } from '../../utils/xpEngine.js';
import { REVIEW_RATING_META, reviewLoadByDate, computeInitialReview } from '../../utils/spiderSense.js';
import { FONTE_TIPO_META } from '../../utils/sintesiEngine.js';
import {
  resolveEffectiveSources,
  computeBossRollup,
  planDistributeBossToChildren,
  planConsolidateChildrenToBoss
} from '../../utils/nodeGraph.js';
import { BADGE, BTN_GHOST, BTN_SECONDARY, BTN_SUCCESS, BTN_SM, INPUT, INPUT_SM, LABEL } from '../../utils/designSystem.js';
import { FontiEditor, NodeWorkSummary } from './ForgiaAppunti.jsx';
import { STATUS_META, ReviewButtons } from './SkillTreeNodes.jsx';
import NodeDossierCard from './NodeDossierCard.jsx';
import NodeResourcePointer from './NodeResourcePointer.jsx';
import NoteViewer from './NoteViewer.jsx';
import { NodeQuizPanel, EserciziLogger } from './StudyTools.jsx';
import {
  computeSfidaAnkiSummary,
  listSubjectAnkiDecks,
  suggestAnkiDecksForSfida,
  sanitizeSfidaAnkiDecks
} from '../../utils/ankiBridge.js';

const TABS = [
  { id: 'overview', label: 'Panoramica' },
  { id: 'notes', label: 'Appunti' },
  { id: 'network', label: 'Fonti & Rete' }
];

/**
 * V46 — Pannello dettaglio & modifica dell'argomento selezionato.
 * Vive nello Split-Pane laterale su Desktop / iPad landscape (>= 1024px)
 * e dentro un Drawer scorrevole su iPad portrait / smartphone.
 */
export default function NodeDetailPanel({
  node,
  materia,
  allMaterie,
  selectedSfide,
  planningDate,
  calibration,
  sessionStats,
  bountySfidaIds,
  backlinksByKey,
  onSelectNode,
  onJumpToNode,
  onClose,
  startFocusButton,
  // Modifica nodo
  nodeEditMode,
  nodeSaveState,
  openNodeEditMode,
  cancelNodeEdit,
  saveNodeEdits,
  editState,
  onOpenAiNotesEditor,
  // Azioni sul nodo
  onAttemptComplete,
  onBossLockedAttempt,
  onReview,
  onSaveQuiz,
  onQuizResult,
  onLogEsercizi,
  onOpenOral,
  onRequestReopen,
  onRequestDelete,
  // V46 actions
  onUpdateInheritedFonti,
  onUpdateStudyPages,
  onTransferBossResources,
  onToggleBossCountOwnStudio,
  onLinkRelatedNode,
  onUnlinkRelatedNode,
  onAddReminder,
  onToggleReminderPin,
  onToggleReminderDone,
  onDeleteReminder,
  ankiState = null,
  ankiConnectionMode = 'offline',
  onLinkAnkiDecks = null,
  onOpenAnkiReview = null,
  onOpenAnkiAddCard = null,
  onUpdatePointer = null,
  onSetMicroSteps = null,
  onToggleMicroStep = null,
  onStartQuickFocus = null,
  showCloseButton = true
}) {
  const [activeTab, setActiveTab] = useState('overview');
  const [remText, setRemText] = useState('');
  const [linkMateriaId, setLinkMateriaId] = useState(materia?.id || '');
  const [linkSfidaId, setLinkSfidaId] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [ankiPickerOpen, setAnkiPickerOpen] = useState(false);

  useEffect(() => {
    setRemText('');
    setLinkSfidaId('');
    setLinkLabel('');
  }, [node?.id]);

  const status = deriveNodeStatus(node, selectedSfide);
  const meta = STATUS_META[status] || STATUS_META.LOCKED;
  const diffMeta = DIFFICULTY_META[node.difficulty] || DIFFICULTY_META.MEDIUM;
  const ownChildren = useMemo(() => directChildrenOf(node, selectedSfide), [node, selectedSfide]);
  const isBoss = ownChildren.length > 0;
  const bossRollup = useMemo(
    () => (isBoss ? computeBossRollup(node, selectedSfide, calibration, null) : null),
    [isBoss, node, selectedSfide, calibration]
  );
  const pendingOwnChildren = ownChildren.filter((c) => c.status !== 'COMPLETED').length;
  const canComplete = status === NODE_STATUS.AVAILABLE || status === NODE_STATUS.IN_PROGRESS;
  const bossLocked = isBoss && status === NODE_STATUS.LOCKED;
  const isDone = status === NODE_STATUS.COMPLETED || status === NODE_STATUS.NEEDS_REVIEW;
  const currentParent = useMemo(() => selectedSfide.find((s) => s.id === node.parentId) || null, [selectedSfide, node.parentId]);
  const canFocus = !materia.examPassed;
  const focusMin = Number(node.focusMinutes) || 0;

  // V46 — Fonti effettive (proprie o ereditate dal Boss padre)
  const effectiveSrc = useMemo(() => resolveEffectiveSources(node, selectedSfide), [node, selectedSfide]);

  // V46 — Backlinks verso questo nodo
  const incomingLinks = useMemo(() => {
    const key = `${materia.id}:${node.id}`;
    return backlinksByKey?.get?.(key) || [];
  }, [backlinksByKey, materia.id, node.id]);

  const outgoingLinks = useMemo(() => {
    const list = Array.isArray(node.relatedNodes) ? node.relatedNodes : [];
    const mMap = new Map((allMaterie || []).map((m) => [m.id, m]));
    return list
      .map((rel) => {
        const m = mMap.get(rel.materiaId);
        const s = (m?.sfide || []).find((x) => x.id === rel.sfidaId);
        if (!m || !s) return null;
        return { ...rel, materiaNome: m.nome, sfidaNome: s.nome };
      })
      .filter(Boolean);
  }, [node.relatedNodes, allMaterie]);

  // Opzioni per il picker di collegamento tra nodi
  const materiaLinkOptions = useMemo(
    () => (allMaterie || []).map((m) => ({ value: m.id, label: m.nome })),
    [allMaterie]
  );

  const effectiveLinkMateriaId = useMemo(() => {
    if ((allMaterie || []).some((m) => m.id === linkMateriaId)) return linkMateriaId;
    return materia.id;
  }, [allMaterie, linkMateriaId, materia.id]);

  const targetSfideOptions = useMemo(() => {
    const m = (allMaterie || []).find((x) => x.id === effectiveLinkMateriaId);
    const list = Array.isArray(m?.sfide) ? m.sfide : [];
    const alreadyLinked = new Set(
      (Array.isArray(node.relatedNodes) ? node.relatedNodes : []).map((r) => `${r.materiaId}:${r.sfidaId}`)
    );
    return list
      .filter((s) => !(m.id === materia.id && s.id === node.id) && !alreadyLinked.has(`${m.id}:${s.id}`))
      .map((s) => ({ value: s.id, label: s.nome }));
  }, [allMaterie, effectiveLinkMateriaId, materia.id, node.id, node.relatedNodes]);

  const nodeReminders = useMemo(
    () => (Array.isArray(node.examReminders) ? node.examReminders : []).filter((r) => r && !r.done),
    [node.examReminders]
  );

  const exDone = useMemo(
    () => (Array.isArray(node.esercizi) ? node.esercizi : []).reduce((acc, e) => acc + (Number(e?.fatti) || 0), 0),
    [node.esercizi]
  );
  const exTarget = Math.max(0, Math.round(Number(node.eserciziMinimi) || 0));
  const underTarget = exTarget > 0 && exDone < exTarget;
  const studyTarget = Math.max(0, Math.round(Number(node.pagineAppunti || node.pagine) || 0));
  const studyDone = isDone ? studyTarget : Math.min(studyTarget, Math.max(0, Math.round(Number(node.pagineStudiate) || 0)));
  const studyPct = studyTarget > 0 ? Math.round((studyDone / studyTarget) * 100) : 0;
  const nextPendingChild = useMemo(() => ownChildren.find((c) => c && c.status !== 'COMPLETED') || null, [ownChildren]);

  // --- MODALITÀ MODIFICA ---
  if (nodeEditMode) {
    const {
      editNome,
      setEditNome,
      editObiettivo,
      setEditObiettivo,
      editOreStimate,
      setEditOreStimate,
      editEserciziMinimi,
      setEditEserciziMinimi,
      editDifficulty,
      setEditDifficulty,
      editFonti,
      setEditFonti,
      editPagine,
      setEditPagine,
      editAppuntiCompleti,
      setEditAppuntiCompleti,
      editPreviste,
      setEditPreviste,
      editNote,
      setEditNote,
      editParentId,
      setEditParentId,
      DIFFICULTY_OPTIONS
    } = editState;
    const isSaving = nodeSaveState === 'saving';
    const parentOptions = selectedSfide.filter((s) => s.id !== node.id && !isDescendant(selectedSfide, node.id, s.id));

    return (
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          saveNodeEdits(node);
        }}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-line">
          <h3 className="text-base font-semibold text-white truncate">Modifica argomento</h3>
          {showCloseButton && (
            <button type="button" onClick={onClose} className="ds-icon-btn shrink-0" aria-label="Chiudi pannello">
              <Icon name="close" className="w-4 h-4" />
            </button>
          )}
        </div>

        <div>
          <label className={LABEL} htmlFor="wm-edit-nome">
            Titolo
          </label>
          <input
            id="wm-edit-nome"
            type="text"
            value={editNome}
            onChange={(e) => setEditNome(e.target.value)}
            className={INPUT}
            placeholder="Es. Equazioni di Navier-Stokes"
            disabled={isSaving}
          />
        </div>

        <div>
          <label className={LABEL} htmlFor="wm-edit-obiettivo">
            Obiettivo
          </label>
          <textarea
            id="wm-edit-obiettivo"
            value={editObiettivo}
            onChange={(e) => setEditObiettivo(e.target.value)}
            rows={2}
            className={`${INPUT} resize-none`}
            placeholder="Cosa vuol dire averlo chiuso?"
            disabled={isSaving}
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label className={`${LABEL} flex items-center gap-1.5`} htmlFor="wm-edit-note">
              <Icon name="note" className="w-3.5 h-3.5 text-secondary" />
              Appunti (supporta formule $...$ e $$...$$)
              {editNote.trim() ? <span className="text-slate-500 font-normal ds-num">· {editNote.trim().length} car.</span> : null}
            </label>
            <button type="button" onClick={onOpenAiNotesEditor} disabled={isSaving} className="ds-btn ds-btn-quiet ds-btn-sm mb-1.5">
              <Icon name="sparkles" className="w-3.5 h-3.5 text-secondary" />
              Con l’IA
            </button>
          </div>
          <textarea
            id="wm-edit-note"
            value={editNote}
            onChange={(e) => setEditNote(e.target.value)}
            rows={9}
            className={`${INPUT} resize-y font-mono text-[13px] leading-relaxed`}
            placeholder={'Formule ($\\nabla \\cdot \\mathbf{u} = 0$), passaggi chiave, trappole, Q&A…'}
            disabled={isSaving}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={LABEL} htmlFor="wm-edit-ore">
              Ore previste
            </label>
            <input
              id="wm-edit-ore"
              type="number"
              min={0.5}
              step={0.5}
              value={editOreStimate}
              onChange={(e) => setEditOreStimate(e.target.value)}
              className={`${INPUT} ds-num`}
              disabled={isSaving}
            />
          </div>
          <div>
            <label className={LABEL} htmlFor="wm-edit-esercizi">
              Esercizi minimi
            </label>
            <input
              id="wm-edit-esercizi"
              type="number"
              min={0}
              max={500}
              value={editEserciziMinimi}
              onChange={(e) => setEditEserciziMinimi(e.target.value)}
              placeholder="0 (teoria)"
              className={`${INPUT} ds-num`}
              disabled={isSaving}
            />
          </div>
          <div>
            <label className={LABEL}>Difficoltà</label>
            <Dropdown value={editDifficulty} onChange={setEditDifficulty} options={DIFFICULTY_OPTIONS} disabled={isSaving} ariaLabel="Difficoltà" />
          </div>
        </div>

        <div>
          <label className={LABEL}>Dentro a</label>
          <Dropdown
            value={editParentId}
            onChange={setEditParentId}
            placeholder="Nessuno: argomento principale"
            ariaLabel="Argomento padre"
            options={[{ value: '', label: 'Nessuno: argomento principale' }, ...parentOptions.map((s) => ({ value: s.id, label: s.nome }))]}
            disabled={isSaving}
          />
        </div>

        {isBoss && bossRollup && bossRollup.childrenPagineStudioTarget > 0 && !node.bossCountOwnStudio && (
          <div className="ds-well px-3 py-2 text-xs text-slate-300 leading-relaxed flex items-start gap-2">
            <Icon name="layers" className="w-3.5 h-3.5 text-secondary shrink-0 mt-0.5" />
            <span>
              Capitolo Boss: le pagine di teoria (<strong className="text-white ds-num">{bossRollup.childrenPagineStudioTarget} pag.</strong>) sono calcolate automaticamente dalla somma dei {ownChildren.length} sotto-argomenti. Per cambiarle, modifica le pagine nei singoli sotto-argomenti.
            </span>
          </div>
        )}

        <FontiEditor
          fonti={editFonti}
          onFontiChange={setEditFonti}
          pagineAppunti={editPagine}
          onPagineAppuntiChange={setEditPagine}
          appuntiCompleti={editAppuntiCompleti}
          onAppuntiCompletiChange={setEditAppuntiCompleti}
          pagineAppuntiPreviste={editPreviste}
          onPagineAppuntiPrevisteChange={setEditPreviste}
          calibration={calibration}
          oreStimate={editOreStimate}
          compact
        />

        <div className="flex items-center justify-end gap-2 pt-1">
          <button type="button" onClick={cancelNodeEdit} disabled={isSaving} className={BTN_GHOST}>
            Annulla
          </button>
          <button type="submit" disabled={!editNome.trim() || isSaving} className={BTN_SUCCESS}>
            {isSaving ? (
              <>
                <Icon name="cloud" className="w-4 h-4 af-cloud-syncing" />
                Salvataggio…
              </>
            ) : (
              <>
                <Icon name="check" className="w-4 h-4" />
                Salva modifiche
              </>
            )}
          </button>
        </div>
      </form>
    );
  }

  // --- HELPER: aggiorna una pagina snellita della fonte ereditata dal Boss ---
  const handleBumpInheritedFonte = (fonteId, delta) => {
    if (!effectiveSrc?.owner) return;
    const owner = effectiveSrc.owner;
    const nextFonti = (owner.fonti || []).map((f) => {
      if (f.id !== fonteId) return f;
      const maxP = Math.max(0, Math.round(Number(f.pagine) || 0));
      const curP = Math.max(0, Math.round(Number(f.pagineFatte) || 0));
      const nextP = Math.max(0, Math.min(maxP, curP + delta));
      return { ...f, pagineFatte: nextP };
    });
    onUpdateInheritedFonti({
      ownerSfidaId: owner.id,
      childSfidaId: node.id,
      fonti: nextFonti
    });
  };

  // --- HELPER: aggiorna pagineAppunti sul Boss da figlio ---
  const handleBumpOwnerAppunti = (delta) => {
    if (!effectiveSrc?.owner) return;
    const owner = effectiveSrc.owner;
    const cur = Math.max(0, Math.round(Number(owner.pagineAppunti) || 0));
    onUpdateInheritedFonti({
      ownerSfidaId: owner.id,
      childSfidaId: node.id,
      pagineAppunti: Math.max(0, cur + delta)
    });
  };

  const handleTabKeyDown = (e) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    const ids = TABS.map((t) => t.id);
    const i = ids.indexOf(activeTab);
    let next = i;
    if (e.key === 'ArrowRight') next = (i + 1) % ids.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + ids.length) % ids.length;
    else if (e.key === 'Home') next = 0;
    else next = ids.length - 1;
    setActiveTab(ids[next]);
    requestAnimationFrame(() => document.getElementById(`ndp-tab-${ids[next]}`)?.focus());
  };

  return (
    <div className="space-y-4">
      {/* Header pulito del pannello (senza titolo duplicato dentro il Drawer mobile) */}
      <div className="space-y-2.5">
        {showCloseButton && (
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-lg font-bold leading-snug text-white break-words min-w-0">{node.nome}</h3>
            <div className="flex items-center gap-1.5 shrink-0">
              <button type="button" onClick={() => openNodeEditMode(node)} className="ds-btn ds-btn-ghost ds-btn-sm">
                <Icon name="edit" className="w-3.5 h-3.5" />
                Modifica
              </button>
              <button type="button" onClick={onClose} className="ds-icon-btn" aria-label="Chiudi pannello">
                <Icon name="close" className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={meta.badge}>
            <Icon name={meta.icon} className="w-3 h-3" />
            {meta.label}
          </span>
          <span className={BADGE.slate}>
            {diffMeta.label}
            {node.difficulty === 'HARD' ? ' · +30% XP' : ''}
          </span>
          {isBoss && (
            <span className={BADGE.violet}>
              <Icon name="skull" className="w-3 h-3" />
              Boss · {ownChildren.length}
            </span>
          )}
          {bountySfidaIds.has(node.id) && (
            <span className={BADGE.red} title="Bounty: alta frizione nei ripassi">
              <Icon name="crosshair" className="w-3 h-3" />
              Bounty
            </span>
          )}
          {(outgoingLinks.length > 0 || incomingLinks.length > 0) && (
            <span className={BADGE.cyan}>
              <Icon name="link" className="w-3 h-3" />
              {outgoingLinks.length + incomingLinks.length} colleg.
            </span>
          )}
          {!showCloseButton && (
            <button type="button" onClick={() => openNodeEditMode(node)} className="ds-btn ds-btn-ghost ds-btn-sm ml-auto">
              <Icon name="edit" className="w-3.5 h-3.5" />
              Modifica
            </button>
          )}
        </div>
      </div>

      {/* Tab selector: 3 sezioni ordinate anti-affollamento (WAI-ARIA Tabs) */}
      <div className="ds-segmented !grid grid-cols-3" role="tablist" aria-label="Sezioni argomento" onKeyDown={handleTabKeyDown}>
        {TABS.map((t) => {
          const active = activeTab === t.id;
          let countBadge = null;
          if (t.id === 'network') {
            const c = outgoingLinks.length + incomingLinks.length + (effectiveSrc?.inherited ? 1 : 0);
            if (c > 0) countBadge = c;
          }
          return (
            <button
              key={t.id}
              id={`ndp-tab-${t.id}`}
              type="button"
              role="tab"
              tabIndex={active ? 0 : -1}
              aria-selected={active}
              onClick={() => setActiveTab(t.id)}
              className="justify-center !text-xs !px-2 truncate"
            >
              <span className="truncate">{t.label}</span>
              {countBadge ? <span className="text-[10px] opacity-75 ds-num">({countBadge})</span> : null}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PANORAMICA & PRATICA */}
      {activeTab === 'overview' && (
        <div role="tabpanel" aria-labelledby="ndp-tab-overview" className="space-y-4">
          {node.obiettivo && <p className="text-sm text-slate-200 leading-relaxed">{node.obiettivo}</p>}

          <NodeResourcePointer
            node={node}
            materia={materia}
            onUpdatePointer={onUpdatePointer}
            onSetMicroSteps={onSetMicroSteps}
            onToggleMicroStep={onToggleMicroStep}
            onStartQuickFocus={onStartQuickFocus}
          />

          <NodeDossierCard sfida={node} materia={materia} calibration={calibration} sessionStats={sessionStats} />

          {/* V51 — Scheda Anki FSRS collegata all'argomento */}
          {(() => {
            const deckTelemetry = Array.isArray(ankiState?.deckTelemetry) ? ankiState.deckTelemetry : [];
            const allDeckNames = deckTelemetry.map((d) => d.deckName);
            const linkedDecks = sanitizeSfidaAnkiDecks(node.ankiDecks);
            const suggestedDecks = suggestAnkiDecksForSfida(materia, node, allDeckNames);
            const subjectDecks = listSubjectAnkiDecks(materia, allDeckNames);
            const summary = computeSfidaAnkiSummary(node, deckTelemetry);
            if (linkedDecks.length === 0 && suggestedDecks.length === 0 && subjectDecks.length === 0) return null;
            const toggleDeck = (deckName) => {
              if (!onLinkAnkiDecks) return;
              const next = linkedDecks.includes(deckName)
                ? linkedDecks.filter((d) => d !== deckName)
                : [...linkedDecks, deckName];
              onLinkAnkiDecks(next);
            };
            const firstDeck = linkedDecks[0] || suggestedDecks[0] || null;
            const isLive = ankiConnectionMode === 'live';
            return (
              <div className="ds-well px-3.5 py-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Icon name="layers" className="w-3.5 h-3.5 text-secondary shrink-0" />
                    <span className="ds-eyebrow">Anki FSRS</span>
                    {linkedDecks.length > 0 && (
                      <span className={BADGE.blue}>
                        {linkedDecks.length} {linkedDecks.length === 1 ? 'mazzo' : 'mazzi'}
                      </span>
                    )}
                    {isLive && <span className={BADGE.green}>Live</span>}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {firstDeck && onOpenAnkiReview && (
                      <button
                        type="button"
                        onClick={() => onOpenAnkiReview(firstDeck, node.nome)}
                        disabled={!isLive}
                        title={isLive ? `Studia "${firstDeck}" direttamente qui dentro` : 'Apri Anki Desktop con AnkiConnect sul PC per studiare in-app'}
                        className={`${BTN_SECONDARY} ${BTN_SM} !text-[11px] !py-1 !px-2.5`}
                      >
                        <Icon name="play" className="w-3 h-3" />
                        Studia Anki qui
                      </button>
                    )}
                    {onOpenAnkiAddCard && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenAnkiAddCard({
                            deckName: firstDeck || subjectDecks[0] || '',
                            front: '',
                            back: '',
                            sfidaNome: node.nome,
                            materiaNome: materia.nome
                          })
                        }
                        title="Crea una nuova carta Anki nel mazzo collegato"
                        className={`${BTN_GHOST} ${BTN_SM} !text-[11px] !py-1 !px-2`}
                      >
                        <Icon name="plus" className="w-3 h-3" />
                        Carta
                      </button>
                    )}
                    {onLinkAnkiDecks && subjectDecks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAnkiPickerOpen((v) => !v)}
                        className={`${BTN_GHOST} ${BTN_SM} !text-[11px] !py-1 !px-2`}
                      >
                        {ankiPickerOpen ? 'Chiudi' : 'Mazzi'}
                      </button>
                    )}
                  </div>
                </div>

                {summary && (
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-lg bg-surface/80 border border-line py-1.5 px-1">
                      <span className={`block text-sm font-bold ds-num ${summary.dueToday > 0 ? 'text-accent' : 'text-slate-200'}`}>
                        {summary.dueToday}
                      </span>
                      <span className="block text-[10px] text-slate-500">Oggi</span>
                    </div>
                    <div className="rounded-lg bg-surface/80 border border-line py-1.5 px-1">
                      <span className="block text-sm font-bold text-secondary ds-num">{summary.learningCards}</span>
                      <span className="block text-[10px] text-slate-500">Learning</span>
                    </div>
                    <div className="rounded-lg bg-surface/80 border border-line py-1.5 px-1">
                      <span className="block text-sm font-bold text-emerald-300 ds-num">
                        {summary.retention14d != null ? `${Math.round(summary.retention14d)}%` : '—'}
                      </span>
                      <span className="block text-[10px] text-slate-500">Rit. 14gg</span>
                    </div>
                    <div className="rounded-lg bg-surface/80 border border-line py-1.5 px-1">
                      <span className="block text-sm font-bold text-slate-200 ds-num">
                        {summary.avgStability != null ? `${summary.avgStability.toFixed(1)}g` : '—'}
                      </span>
                      <span className="block text-[10px] text-slate-500">Stab. S</span>
                    </div>
                  </div>
                )}

                {linkedDecks.length === 0 && suggestedDecks.length > 0 && onLinkAnkiDecks && (
                  <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-slate-400">
                    <span className="truncate">
                      Trovati <strong className="text-slate-200">{suggestedDecks.length}</strong> mazzi compatibili
                    </span>
                    <button
                      type="button"
                      onClick={() => onLinkAnkiDecks(suggestedDecks)}
                      className={`${BTN_GHOST} ${BTN_SM} !text-[11px] text-secondary`}
                    >
                      <Icon name="link" className="w-3 h-3" />
                      Collega suggeriti
                    </button>
                  </div>
                )}

                {linkedDecks.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {linkedDecks.map((d) => (
                      <span key={d} className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-0.5 text-[10px] text-slate-300">
                        <span className="truncate max-w-[200px]">{d.split('::').slice(-2).join(' · ')}</span>
                        {isLive && onOpenAnkiReview && linkedDecks.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onOpenAnkiReview(d, node.nome)}
                            className="text-secondary hover:text-white"
                            title={`Avvia ${d}`}
                          >
                            <Icon name="play" className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}

                {ankiPickerOpen && onLinkAnkiDecks && (
                  <div className="max-h-40 overflow-y-auto af-scroll space-y-1 border-t border-line pt-2">
                    {subjectDecks.map((d) => {
                      const active = linkedDecks.includes(d);
                      const isSug = suggestedDecks.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => toggleDeck(d)}
                          className={`w-full flex items-center justify-between gap-2 rounded-md border px-2 py-1 text-left text-[11px] transition-colors ${
                            active
                              ? 'border-secondary/60 bg-secondary/15 text-white'
                              : 'border-line bg-surface text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <span className="truncate">{d.split('::').slice(-2).join(' · ')}</span>
                          <span className="shrink-0 text-[10px] opacity-80">
                            {active ? 'Collegato' : isSug ? 'Suggerito' : 'Collega'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {isBoss && ownChildren.length > 0 && (
            <div className="ds-well px-3.5 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="ds-eyebrow flex items-center gap-1.5">
                  <Icon name="layers" className="w-3.5 h-3.5 text-secondary" />
                  Sotto-argomenti del capitolo ({ownChildren.length})
                </p>
                {bossRollup && bossRollup.pagineStudioTarget > 0 && (
                  <span className="text-[11px] font-semibold text-secondary ds-num">
                    {bossRollup.pagineStudiate}/{bossRollup.pagineStudioTarget} pag.
                  </span>
                )}
              </div>
              <ul className="divide-y divide-line">
                {ownChildren.map((child) => {
                  const cStatus = deriveNodeStatus(child, selectedSfide);
                  const cMeta = STATUS_META[cStatus] || STATUS_META.AVAILABLE;
                  const cTot = Math.max(0, Math.round(Number(child.pagineAppunti || child.pagine) || 0));
                  const cDone =
                    child.status === 'COMPLETED'
                      ? cTot
                      : Math.min(cTot, Math.max(0, Math.round(Number(child.pagineStudiate) || 0)));
                  return (
                    <li key={child.id}>
                      <button
                        type="button"
                        onClick={() => onSelectNode(child)}
                        className="w-full py-1.5 flex items-center justify-between gap-2 text-left hover:text-white transition-colors group"
                      >
                        <span className="flex items-center gap-2 min-w-0 flex-1">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cMeta.bar}`} aria-hidden="true" />
                          <span className="text-xs text-slate-200 group-hover:text-white truncate">{child.nome}</span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          {cTot > 0 && (
                            <span
                              className={`text-[11px] ds-num ${
                                cDone >= cTot ? 'text-emerald-300' : cDone > 0 ? 'text-secondary' : 'text-slate-400'
                              }`}
                            >
                              {cDone}/{cTot} pag.
                            </span>
                          )}
                          <Icon name="chevronRight" className="w-3.5 h-3.5 text-slate-600 group-hover:text-slate-300" />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Breadcrumb gerarchico cliccabile + FSRS */}
          {(currentParent || (isDone && node.nextReviewDate)) && (
            <div className="ds-well px-3.5 py-2.5 flex flex-col gap-1.5 text-xs">
              {currentParent && (
                <div className="flex items-center gap-1.5 text-slate-300 min-w-0">
                  <Icon name="layers" className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="text-slate-500 shrink-0">Capitolo:</span>
                  <button
                    type="button"
                    onClick={() => onSelectNode(currentParent)}
                    className="font-medium text-secondary hover:underline truncate text-left"
                  >
                    {currentParent.nome}
                  </button>
                </div>
              )}
              {isDone && node.nextReviewDate && (
                <div className="flex items-center gap-1.5 flex-wrap text-slate-300 ds-num">
                  <Icon name="radar" className="w-3.5 h-3.5 text-secondary shrink-0" />
                  <span className="text-slate-500">Prossimo ripasso:</span>
                  <span className="font-medium text-slate-200">{formatDateOnlyHuman(node.nextReviewDate)}</span>
                  {(() => {
                    const d = daysUntilDateOnly(node.nextReviewDate);
                    if (d == null) return null;
                    if (d < 0) return <span className="text-accent">· in ritardo di {d === -1 ? '1 giorno' : `${-d} giorni`}</span>;
                    if (d === 0) return <span className="text-accent">· oggi</span>;
                    return null;
                  })()}
                  <span className="text-slate-500">
                    {node.lastReviewRating && REVIEW_RATING_META[node.lastReviewRating]
                      ? `· ${REVIEW_RATING_META[node.lastReviewRating].label.toLowerCase()}`
                      : ''}
                    {node.reviewCount > 0 ? ` · ${node.reviewCount} ripassi` : ''}
                    {node.srsIntervalDays > 0 ? ` · intervallo ${node.srsIntervalDays} gg` : ''}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Fonti ereditate dal Boss: avviso rapido con salto al tab Fonti & Rete */}
          {effectiveSrc?.inherited && effectiveSrc?.owner && (
            <div className="rounded-xl border border-primary/25 bg-primary/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-100 truncate">
                  Fonti sul Boss: {effectiveSrc.owner.nome}
                </p>
                <p className="text-[11px] text-slate-400 ds-num mt-0.5">
                  {effectiveSrc.fatte}/{effectiveSrc.totali} pag. snellite ({effectiveSrc.pct}%)
                </p>
              </div>
              <button type="button" onClick={() => setActiveTab('network')} className={`${BTN_GHOST} ${BTN_SM} shrink-0`}>
                Aggiorna
              </button>
            </div>
          )}

          {/* Avanzamento rapido pagine di teoria studiate (nodi foglia aperti con pagine) */}
          {!isBoss && !isDone && studyTarget > 0 && onUpdateStudyPages && (
            <div className="ds-well px-3.5 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-300 font-medium flex items-center gap-1.5">
                  <Icon name="book" className="w-3.5 h-3.5 text-secondary" />
                  Avanzamento teoria
                </span>
                <span className="ds-num text-secondary font-semibold">
                  {studyDone}/{studyTarget} pag. ({studyPct}%)
                </span>
              </div>
              <div className="ds-progress !h-1.5">
                <span className={studyDone >= studyTarget ? 'bg-emerald-400' : 'bg-secondary'} style={{ width: `${studyPct}%` }} />
              </div>
              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={studyDone <= 0}
                  onClick={() => onUpdateStudyPages(node.id, Math.max(0, studyDone - 1))}
                  className={`${BTN_GHOST} ${BTN_SM} !px-2`}
                >
                  -1
                </button>
                <button
                  type="button"
                  disabled={studyDone >= studyTarget}
                  onClick={() => onUpdateStudyPages(node.id, Math.min(studyTarget, studyDone + 1))}
                  className={`${BTN_GHOST} ${BTN_SM} !px-2`}
                >
                  +1 pag.
                </button>
                <button
                  type="button"
                  disabled={studyDone >= studyTarget}
                  onClick={() => onUpdateStudyPages(node.id, Math.min(studyTarget, studyDone + 5))}
                  className={`${BTN_GHOST} ${BTN_SM} !px-2`}
                >
                  +5 pag.
                </button>
                {studyDone < studyTarget && (
                  <button
                    type="button"
                    onClick={() => onUpdateStudyPages(node.id, studyTarget)}
                    className={`${BTN_SECONDARY} ${BTN_SM} !px-2.5`}
                  >
                    Tutte
                  </button>
                )}
              </div>
              {studyDone >= studyTarget && (() => {
                const todayKey = todayDateOnlyKey();
                const preview = computeInitialReview(planningDate, {
                  sfida: node,
                  todayKey,
                  load: reviewLoadByDate(selectedSfide, node.id)
                });
                const days = Math.max(1, daysBetweenDateKeys(todayKey, preview.nextReviewDate) ?? 1);
                return (
                  <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/[0.07] px-3 py-2 flex items-center justify-between gap-2.5 flex-wrap">
                    <span className="text-xs text-emerald-200 leading-relaxed min-w-0 flex-1">
                      Hai studiato tutte le {studyTarget} pagine: chiudi la prima passata per attivare i ripassi Spider-Sense (1° ripasso {days <= 1 ? 'domani' : `fra ${days} gg`}).
                    </span>
                    <button
                      type="button"
                      onClick={() => onAttemptComplete(node)}
                      className={`${BTN_SUCCESS} ${BTN_SM} shrink-0`}
                    >
                      Avvia ripassi (Completa)
                    </button>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Azioni principali Focus / Completa */}
          {canComplete && (
            <div className="space-y-2">
              {underTarget && (
                <p className="text-xs text-cyan-200/90 rounded-lg border border-cyan-400/25 bg-cyan-500/[0.06] px-3 py-2">
                  Hai svolto <span className="font-semibold ds-num">{exDone}/{exTarget}</span> esercizi del target minimo.
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {canFocus ? startFocusButton(null) : <span />}
                <button type="button" onClick={() => onAttemptComplete(node)} className={BTN_SUCCESS}>
                  <Icon name="check" className="w-4 h-4" />
                  Completa argomento
                </button>
              </div>
            </div>
          )}

          {bossLocked && (
            <div className="space-y-2">
              <div className="ds-well px-3.5 py-2.5 flex items-start gap-2.5">
                <Icon name="lock" className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <p className="text-xs text-slate-300 leading-relaxed">
                  È un Boss: si chiude quando tutti i suoi sotto-argomenti sono completati ({pendingOwnChildren} su {ownChildren.length} ancora aperti).
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {canFocus
                  ? startFocusButton(
                      null,
                      nextPendingChild ? nextPendingChild.id : node.id,
                      nextPendingChild ? `Focus: ${nextPendingChild.nome}` : 'Avvia Focus'
                    )
                  : <span />}
                <button type="button" onClick={onBossLockedAttempt} aria-disabled="true" className={`${BTN_SUCCESS} opacity-40`}>
                  <Icon name="lock" className="w-4 h-4" />
                  Completa argomento
                </button>
              </div>
              {canFocus && nextPendingChild && (
                <div className="flex justify-start">
                  {startFocusButton(null, node.id, 'Focus capitolo intero')}
                </div>
              )}
            </div>
          )}

          {status === NODE_STATUS.IN_PROGRESS && (
            <NodeQuizPanel node={node} materiaId={materia.id} onSaveQuiz={onSaveQuiz} onRegister={onQuizResult} />
          )}

          {isDone && (
            <div className="space-y-3">
              <NodeQuizPanel node={node} materiaId={materia.id} onSaveQuiz={onSaveQuiz} onRegister={onQuizResult} />
              <div className="space-y-2">
                <p className={`text-sm font-semibold flex items-center gap-2 ${status === NODE_STATUS.NEEDS_REVIEW ? 'text-accent' : 'text-slate-200'}`}>
                  <Icon name="radar" className="w-4 h-4" />
                  {status === NODE_STATUS.NEEDS_REVIEW ? 'Spider-Sense attivo: com’è andato il ripasso?' : 'Ripasso anticipato: com’è andato?'}
                </p>
                <ReviewButtons
                  sfida={node}
                  examDate={planningDate}
                  load={reviewLoadByDate(selectedSfide, node.id)}
                  onReview={onReview}
                />
              </div>
              {canFocus && startFocusButton('RIPASSO')}
            </div>
          )}

          {(canComplete || isDone) && !materia.examPassed && (
            <div className="space-y-2.5">
              <EserciziLogger
                node={node}
                exerciseMinutes={calibration?.exerciseMinutes}
                onLog={onLogEsercizi}
                onAddReminder={onAddReminder}
              />
              {(isDone || focusMin > 0) && (
                <button type="button" onClick={onOpenOral} className={`${BTN_GHOST} w-full`}>
                  <Icon name="speaker" className="w-4 h-4 text-secondary" />
                  Interrogazione orale su questo argomento
                </button>
              )}
            </div>
          )}

          {/* Note importanti da ricordare all'esame su questo argomento */}
          <div className="ds-well p-3.5 space-y-2.5">
            <p className="ds-eyebrow flex items-center gap-1.5">
              <Icon name="pin" className="w-3.5 h-3.5 text-accent" />
              Da ricordare all’esame ({nodeReminders.length})
            </p>
            {nodeReminders.length > 0 && (
              <ul className="divide-y divide-line">
                {nodeReminders.map((rem) => (
                  <li key={rem.id} className="py-1.5 flex items-start justify-between gap-2 text-xs">
                    <span className="text-slate-200 leading-relaxed min-w-0 flex-1">
                      <MathText text={rem.text} />
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {onOpenAnkiAddCard && (
                        <button
                          type="button"
                          onClick={() => {
                            const deckList = Array.isArray(ankiState?.deckTelemetry) ? ankiState.deckTelemetry.map((d) => d.deckName) : [];
                            const linked = sanitizeSfidaAnkiDecks(node.ankiDecks);
                            const sug = suggestAnkiDecksForSfida(materia, node, deckList);
                            const subj = listSubjectAnkiDecks(materia, deckList);
                            onOpenAnkiAddCard({
                              deckName: linked[0] || sug[0] || subj[0] || '',
                              front: `${node.nome} — cosa ricordare?`,
                              back: rem.text,
                              sfidaNome: node.nome,
                              materiaNome: materia.nome
                            });
                          }}
                          className="ds-icon-btn !w-7 !h-7 hover:!text-secondary"
                          title="Crea carta Anki da questo promemoria"
                        >
                          <Icon name="layers" className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleReminderPin(rem.id)}
                        className={`ds-icon-btn !w-7 !h-7 ${rem.pinned ? '!text-accent' : ''}`}
                        title={rem.pinned ? 'Togli fissaggio' : 'Fissa in evidenza'}
                      >
                        <Icon name="pin" className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleReminderDone(rem.id)}
                        className="ds-icon-btn !w-7 !h-7 hover:!text-emerald-300"
                        title="Segna padroneggiata"
                      >
                        <Icon name="check" className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteReminder(rem.id)}
                        className="ds-icon-btn !w-7 !h-7 hover:!text-primary"
                        title="Elimina"
                      >
                        <Icon name="trash" className="w-3 h-3" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!remText.trim()) return;
                onAddReminder(remText.trim(), true);
                setRemText('');
              }}
            >
              <input
                type="text"
                maxLength={240}
                value={remText}
                onChange={(e) => setRemText(e.target.value)}
                placeholder="Aggiungi promemoria per l’esame…"
                className={`${INPUT_SM} text-xs flex-1`}
              />
              <button type="submit" disabled={!remText.trim()} className={`${BTN_GHOST} ${BTN_SM} shrink-0`}>
                <Icon name="plus" className="w-3.5 h-3.5" />
                Salva
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: APPUNTI & FORMULE */}
      {activeTab === 'notes' && (
        <div role="tabpanel" aria-labelledby="ndp-tab-notes" className="space-y-3">
          {node.note ? (
            <NoteViewer key={node.id} note={node.note} />
          ) : (
            <div className="ds-well p-5 text-center space-y-3">
              <Icon name="note" className="w-6 h-6 text-slate-500 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-200">Nessun appunto ancora salvato</p>
                <p className="text-xs text-slate-500">
                  Puoi scrivere definizioni, formule LaTeX ($...$ / $$...$$), trappole e Q&A oppure farli generare con l’IA.
                </p>
              </div>
              <button type="button" onClick={() => openNodeEditMode(node)} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                <Icon name="edit" className="w-3.5 h-3.5" />
                Aggiungi appunti
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: FONTI EREDITATE, BOSS & RETE TRA NODI */}
      {activeTab === 'network' && (
        <div role="tabpanel" aria-labelledby="ndp-tab-network" className="space-y-4">
          {/* Fonti proprie del nodo */}
          <NodeWorkSummary sfida={node} calibration={calibration} />

          {/* Fonti ereditate dal Boss (interattive in diretta!) */}
          {effectiveSrc?.inherited && effectiveSrc?.owner && (
            <div className="ds-well p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="ds-eyebrow flex items-center gap-1.5 text-primary">
                    <Icon name="flask" className="w-3.5 h-3.5" />
                    Fonti del capitolo (dal Boss)
                  </p>
                  <p className="text-xs font-semibold text-white mt-0.5">{effectiveSrc.owner.nome}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectNode(effectiveSrc.owner)}
                  className={`${BTN_GHOST} ${BTN_SM} shrink-0`}
                >
                  Apri Boss
                </button>
              </div>

              <div className="space-y-2">
                {(effectiveSrc.owner.fonti || []).map((f) => {
                  const metaF = FONTE_TIPO_META[f.tipo] || FONTE_TIPO_META.ALTRO;
                  const tot = Math.max(0, Math.round(Number(f.pagine) || 0));
                  const fatte = Math.min(tot, Math.max(0, Math.round(Number(f.pagineFatte) || 0)));
                  const pct = tot > 0 ? Math.round((fatte / tot) * 100) : 0;
                  return (
                    <div key={f.id} className="rounded-lg border border-line bg-panel p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-200 truncate">
                          {f.etichetta ? `${metaF.short} · ${f.etichetta}` : metaF.label}
                        </span>
                        <span className="ds-num text-slate-400 shrink-0">
                          {fatte}/{tot} ({pct}%)
                        </span>
                      </div>
                      <div className="ds-progress !h-1.5">
                        <span className="bg-accent" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={fatte <= 0}
                          onClick={() => handleBumpInheritedFonte(f.id, -1)}
                          className={`${BTN_GHOST} ${BTN_SM} !px-2`}
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          disabled={fatte >= tot}
                          onClick={() => handleBumpInheritedFonte(f.id, 1)}
                          className={`${BTN_GHOST} ${BTN_SM} !px-2`}
                        >
                          +1 pag.
                        </button>
                        <button
                          type="button"
                          disabled={fatte >= tot}
                          onClick={() => handleBumpInheritedFonte(f.id, 5)}
                          className={`${BTN_SECONDARY} ${BTN_SM} !px-2.5`}
                        >
                          +5 pag.
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-line text-xs">
                <span className="text-slate-400">
                  Appunti capitolo:{' '}
                  <strong className="text-slate-100 ds-num">{pagineLabel(effectiveSrc.owner.pagineAppunti || 0)}</strong>
                </span>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => handleBumpOwnerAppunti(1)} className={`${BTN_GHOST} ${BTN_SM} !px-2`}>
                    +1 pag. appunti
                  </button>
                  {!effectiveSrc.owner.appuntiCompleti && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateInheritedFonti({
                          ownerSfidaId: effectiveSrc.owner.id,
                          childSfidaId: node.id,
                          appuntiCompleti: true
                        })
                      }
                      className={`${BTN_GHOST} ${BTN_SM}`}
                    >
                      Sintesi chiusa
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Azioni Boss: Distribuzione & Zero Doppio Conteggio */}
          {isBoss && (
            <div className="ds-well p-3.5 space-y-3">
              <p className="ds-eyebrow flex items-center gap-1.5 text-violet-300">
                <Icon name="skull" className="w-3.5 h-3.5" />
                Controllo Capitolo Boss ({ownChildren.length} figli)
              </p>
              <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={!!node.bossCountOwnStudio}
                  onChange={(e) => onToggleBossCountOwnStudio(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-violet-400 shrink-0"
                />
                <span>
                  Conta anche le ore teoriche proprie del Boss ({node.oreStimate || 0}h) oltre ai sotto-argomenti{' '}
                  <span className="text-slate-500">(di default OFF per evitare doppio conteggio).</span>
                </span>
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const plan = planDistributeBossToChildren(node, selectedSfide);
                    onTransferBossResources(plan, 'distribute');
                  }}
                  className={`${BTN_GHOST} ${BTN_SM}`}
                  title="Ripartisce equamente le fonti residue e il target esercizi del Boss sui sotto-argomenti aperti"
                >
                  Distribuisci risorse ai figli
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const plan = planConsolidateChildrenToBoss(node, selectedSfide);
                    onTransferBossResources(plan, 'consolidate');
                  }}
                  className={`${BTN_GHOST} ${BTN_SM}`}
                  title="Accorpa fonti e target esercizi dei sotto-argomenti sul Boss padre"
                >
                  Accorpa tutto sul Boss
                </button>
              </div>
            </div>
          )}

          {/* Rete tra Nodi: collegamenti in uscita + Backlink automatici */}
          <div className="ds-well p-3.5 space-y-3">
            <p className="ds-eyebrow flex items-center gap-1.5">
              <Icon name="link" className="w-3.5 h-3.5 text-cyan-300" />
              Collegamenti & Backlink
            </p>

            {outgoingLinks.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] text-slate-400">Collegato a:</p>
                <ul className="space-y-1.5">
                  {outgoingLinks.map((rel) => (
                    <li
                      key={`${rel.materiaId}:${rel.sfidaId}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onJumpToNode(rel.materiaId, rel.sfidaId)}
                        className="min-w-0 flex-1 text-left hover:underline"
                      >
                        <span className="font-medium text-cyan-300 block truncate">{rel.sfidaNome}</span>
                        <span className="text-[11px] text-slate-500">
                          {rel.materiaNome}
                          {rel.label ? ` · ${rel.label}` : ''}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onUnlinkRelatedNode(rel.materiaId, rel.sfidaId)}
                        className="ds-icon-btn !w-7 !h-7 hover:!text-primary shrink-0"
                        title="Rimuovi collegamento"
                      >
                        <Icon name="close" className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {incomingLinks.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] text-slate-400">Richiamato da:</p>
                <ul className="space-y-1.5">
                  {incomingLinks.map((b) => (
                    <li key={`${b.materiaId}:${b.sfidaId}`} className="rounded-lg border border-line bg-panel/60 px-2.5 py-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => onJumpToNode(b.materiaId, b.sfidaId)}
                        className="text-left w-full hover:underline"
                      >
                        <span className="font-medium text-slate-200 block truncate">{b.sfidaNome}</span>
                        <span className="text-[11px] text-slate-500">
                          {b.materiaNome}
                          {b.label ? ` · ${b.label}` : ''}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Form collega nodo */}
            <form
              className="space-y-2 pt-1 border-t border-line"
              onSubmit={(e) => {
                e.preventDefault();
                if (!linkSfidaId) return;
                onLinkRelatedNode({
                  targetMateriaId: effectiveLinkMateriaId,
                  targetSfidaId: linkSfidaId,
                  label: linkLabel.trim()
                });
                setLinkSfidaId('');
                setLinkLabel('');
              }}
            >
              <p className="text-[11px] text-slate-400">Collega a un argomento (anche di un’altra materia):</p>
              <Dropdown
                value={effectiveLinkMateriaId}
                onChange={(val) => {
                  setLinkMateriaId(val);
                  setLinkSfidaId('');
                }}
                options={materiaLinkOptions}
                ariaLabel="Materia target collegamento"
              />
              <Dropdown
                value={linkSfidaId}
                onChange={setLinkSfidaId}
                options={targetSfideOptions}
                placeholder={targetSfideOptions.length === 0 ? 'Nessun altro argomento disponibile' : 'Scegli argomento…'}
                disabled={targetSfideOptions.length === 0}
                ariaLabel="Argomento target collegamento"
              />
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={60}
                  value={linkLabel}
                  onChange={(e) => setLinkLabel(e.target.value)}
                  placeholder="Motivo (es. Prerequisito eq. differenziali)"
                  className={`${INPUT_SM} text-xs flex-1`}
                />
                <button type="submit" disabled={!linkSfidaId} className={`${BTN_SECONDARY} ${BTN_SM} shrink-0`}>
                  Collega
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Azioni secondarie in fondo */}
      <div className="flex items-center justify-between gap-2 pt-3 border-t border-line flex-wrap">
        {isDone ? (
          <button
            type="button"
            onClick={() => {
              onRequestReopen(node);
              onClose();
            }}
            className="ds-btn ds-btn-quiet ds-btn-sm"
          >
            <Icon name="undo" className="w-3.5 h-3.5" />
            Riporta a "da completare"
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => {
            onRequestDelete(node);
            onClose();
          }}
          className="ds-btn ds-btn-quiet ds-btn-sm hover:!text-primary"
        >
          <Icon name="trash" className="w-3.5 h-3.5" />
          Elimina argomento
        </button>
      </div>
    </div>
  );
}
