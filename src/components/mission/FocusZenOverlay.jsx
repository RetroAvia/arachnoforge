import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../Icons.jsx';
import { useOverlayLayer } from '../Modal.jsx';
import MathText from '../MathText.jsx';
import { formatClock } from '../../utils/dateUtils.js';
import { formatTopicElapsed } from '../../utils/multiTopicSession.js';
import { resolveEffectiveSources } from '../../utils/nodeGraph.js';
import { nodeWorkBreakdown } from '../../utils/sintesiEngine.js';
import { BTN_DANGER, BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, BTN_SM, INPUT_SM } from '../../utils/designSystem.js';

/**
 * V46/V47 — Modalità Focus Zen full-screen (iPad sul leggio & Desktop).
 * Vista ultra-pulita durante una sessione attiva: cronometro leggibile da
 * lontano, argomento attivo, promemoria fissati sul nodo (con KaTeX) e
 * 3 comandi rapidi touch senza cambiare pagina:
 *  - +1 Esercizio corretto
 *  - +1 Pagina snellita (sul nodo o direttamente sul Boss padre!)
 *  - + Nota rapida da ricordare all'esame
 */
export default function FocusZenOverlay({
  open,
  onClose,
  remainingSeconds,
  totalSeconds,
  isPaused,
  isOverdrive,
  materia,
  sfida,
  minutiSalvabili,
  onPause,
  onResume,
  onFinishAndSave,
  onQuickExercise,
  onQuickPage,
  onQuickStudyPage,
  onAddReminder,
  // V49 — strumenti anti-rimuginio & regolazione fisiologica
  onParkThought,
  onToggleNoise,
  noiseActive = false,
  onCompassionateExit,
  // V50 — cambio argomento multi-argomento dal leggio
  topicQueue = [],
  allMateriaNodes = [],
  liveTopicSeconds = {},
  onSwitchTopic = null,
  onAddAndSwitchTopic = null,
  // V60 — Modalità Tunnel (Ignition 5m, micro-step interattivi, Scompositore K.A.R.E.N.)
  isIgnition = false,
  onExtendIgnition = null,
  onFinishIgnition = null,
  onToggleMicroStep = null,
  onDecomposeNode = null
}) {
  const [noteOpen, setNoteOpen] = useState(false);
  const [parkOpen, setParkOpen] = useState(false);
  const [addTopicOpen, setAddTopicOpen] = useState(false);
  const [parkText, setParkText] = useState('');
  const [parkCategory, setParkCategory] = useState('esame');
  const [breathOpen, setBreathOpen] = useState(false);
  const [breathPhaseIdx, setBreathPhaseIdx] = useState(0);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [helpDrawerOpen, setHelpDrawerOpen] = useState(false);
  const [decomposing, setDecomposing] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [pulseFeedback, setPulseFeedback] = useState('');
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const panelRef = useRef(null);

  useOverlayLayer({ open, onClose, panelRef, priority: 20 });

  // Ciclo Sospiro Fisiologico (2.5s + 1s + 6.5s = 10s)
  const BREATH_PHASES = [
    { label: 'Inspira dal naso', ms: 2500, scale: 1.2 },
    { label: 'Doppio inspiro extra', ms: 1000, scale: 1.38 },
    { label: 'Espira lungo dalla bocca', ms: 6500, scale: 0.86 }
  ];
  useEffect(() => {
    if (!open || !breathOpen) return undefined;
    const t = window.setTimeout(() => {
      setBreathPhaseIdx((i) => (i + 1) % 3);
    }, BREATH_PHASES[breathPhaseIdx].ms);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, breathOpen, breathPhaseIdx]);

  // V46.1 — Screen Wake Lock per tenere acceso lo schermo dell'iPad sul leggio.
  useEffect(() => {
    if (!open || isPaused) return undefined;
    if (typeof navigator === 'undefined' || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') {
      return undefined;
    }
    let sentinel = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          sentinel.release().catch(() => {});
          return;
        }
        setWakeLockActive(true);
        sentinel.addEventListener?.('release', () => {
          if (!cancelled) setWakeLockActive(false);
        });
      } catch {
        if (!cancelled) setWakeLockActive(false);
      }
    };

    acquire();

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !cancelled) acquire();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      setWakeLockActive(false);
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel) sentinel.release().catch(() => {});
    };
  }, [open, isPaused]);
  const showWakeBadge = open && !isPaused && wakeLockActive;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = e.target?.tagName || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
        e.preventDefault();
        if (isPaused) onResume?.();
        else onPause?.();
      }
      if ((e.key === 'p' || e.key === 'P') && !e.metaKey && !e.ctrlKey && !e.altKey && onParkThought) {
        const tag = e.target?.tagName || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
        e.preventDefault();
        setParkOpen((v) => !v);
        setNoteOpen(false);
      }
      if ((e.key === 't' || e.key === 'T') && !e.metaKey && !e.ctrlKey && !e.altKey && onSwitchTopic && topicQueue.length >= 2) {
        const tag = e.target?.tagName || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
        e.preventDefault();
        const idx = topicQueue.indexOf(sfida?.id || '');
        const nextId = topicQueue[(idx + 1) % topicQueue.length];
        if (nextId) onSwitchTopic(nextId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isPaused, onPause, onResume, onParkThought, onSwitchTopic, topicQueue, sfida?.id]);

  const effectiveSrc = useMemo(
    () => (sfida && materia ? resolveEffectiveSources(sfida, materia.sfide || []) : null),
    [sfida, materia]
  );

  const openFonte = useMemo(() => {
    if (!effectiveSrc?.fonti) return null;
    return effectiveSrc.fonti.find((f) => f && f.id && Math.max(0, Number(f.pagine) || 0) > Math.max(0, Number(f.pagineFatte) || 0)) || null;
  }, [effectiveSrc]);

  const breakdown = useMemo(
    () => (sfida ? nodeWorkBreakdown(sfida, null, { materiaId: materia?.id || null }) : null),
    [sfida, materia]
  );
  const studyTarget = breakdown
    ? Math.max(0, Math.round(Number(breakdown.pagineStudioTarget) || 0))
    : Math.max(0, Math.round(Number(sfida?.pagineAppunti || sfida?.pagine) || 0));
  const studyDone =
    sfida?.status === 'COMPLETED'
      ? studyTarget
      : Math.min(studyTarget, Math.max(0, Math.round(Number(breakdown?.pagineStudiate ?? sfida?.pagineStudiate) || 0)));

  const pinnedNodeReminders = useMemo(() => {
    if (!sfida || !Array.isArray(sfida.examReminders)) return [];
    return sfida.examReminders.filter((r) => r && !r.done && r.pinned).slice(0, 5);
  }, [sfida]);

  const nodesById = useMemo(() => new Map((allMateriaNodes || []).filter(Boolean).map((n) => [n.id, n])), [allMateriaNodes]);
  const remainingTopicsToAdd = useMemo(
    () => (allMateriaNodes || []).filter((n) => n && !topicQueue.includes(n.id)),
    [allMateriaNodes, topicQueue]
  );

  if (!open) return null;

  const pct = totalSeconds > 0 ? Math.min(100, Math.max(0, Math.round(((totalSeconds - remainingSeconds) / totalSeconds) * 100))) : 0;

  const flash = (msg) => {
    setPulseFeedback(msg);
    window.setTimeout(() => setPulseFeedback((cur) => (cur === msg ? '' : cur)), 2200);
  };

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label="Modalità Focus Zen"
      className="fixed inset-0 z-[70] bg-[rgb(var(--af-bg-rgb)/0.97)] backdrop-blur-md flex flex-col justify-between p-5 sm:p-8 lg:p-12 overflow-y-auto"
    >
      <div
        className="pointer-events-none fixed inset-0 opacity-60"
        style={{
          background: isOverdrive
            ? 'radial-gradient(640px 380px at 50% 42%, rgb(var(--af-decay-rgb) / 0.14), transparent 72%)'
            : 'radial-gradient(640px 380px at 50% 42%, rgb(var(--af-attack-rgb) / 0.11), transparent 72%)'
        }}
        aria-hidden="true"
      />
      {/* Top bar */}
      <div className="relative flex items-center justify-between gap-3 max-w-4xl w-full mx-auto">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="inline-block w-2 h-2 rounded-full bg-primary animate-pulse" />
          <span className="uppercase tracking-[0.14em] font-semibold">
            {isIgnition ? 'Tunnel · Avvio 5m' : 'Modalità Tunnel'}{isOverdrive ? ' · Overdrive' : isPaused ? ' · In pausa' : ''}
          </span>
          {showWakeBadge && (
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
              Schermo attivo
            </span>
          )}
        </div>
        <button type="button" onClick={onClose} className={`${BTN_GHOST} ${BTN_SM}`}>
          <Icon name="minimize" className="w-4 h-4" />
          Esci (Esc)
        </button>
      </div>

      {/* Centro: materia, argomento, cronometro gigante, azioni primarie */}
      <div className="relative max-w-2xl w-full mx-auto my-auto py-6 sm:py-8 flex flex-col items-center text-center space-y-5 sm:space-y-6">
        {materia && (
          <div className="space-y-2 w-full">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-secondary">{materia.nome}</p>
            <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug max-w-xl mx-auto">
              {sfida ? sfida.nome : 'Sessione libera sulla materia'}
            </h2>
            {(sfida?.resourceRef || sfida?.nextStepHint) && (
              <p className="text-xs text-slate-300 bg-panel/80 border border-line rounded-lg px-3 py-1.5 inline-flex flex-wrap items-center justify-center gap-2 max-w-lg mx-auto">
                {sfida.resourceRef && (
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Icon name="book" className="w-3.5 h-3.5" />
                    {sfida.resourceRef}
                  </span>
                )}
                {sfida.nextStepHint && <span className="font-medium text-slate-100">{sfida.nextStepHint}</span>}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
              {effectiveSrc?.inherited && effectiveSrc?.owner && (
                <span className="ds-badge ds-badge-slate">
                  Fonti {effectiveSrc.fatte}/{effectiveSrc.totali} pag.
                </span>
              )}
              {studyTarget > 0 && (
                <span className="ds-badge ds-badge-blue">
                  Teoria {studyDone}/{studyTarget} pag.
                </span>
              )}
              {topicQueue.length >= 2 && (
                <span className="ds-badge ds-badge-cyan">
                  <Icon name="swap" className="w-3 h-3" />
                  {topicQueue.length} argomenti in sessione
                </span>
              )}
            </div>

            {onSwitchTopic && (topicQueue.length >= 2 || remainingTopicsToAdd.length > 0) && (
              <div className="pt-2 space-y-2 max-w-xl mx-auto">
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {topicQueue.map((id) => {
                    const node = nodesById.get(id);
                    if (!node) return null;
                    const isActive = sfida?.id === id;
                    const elapsed = Number(liveTopicSeconds?.[id]) || 0;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          onSwitchTopic(id);
                          flash(`Passato a: ${node.nome}`);
                        }}
                        className={`af-topic-pill !min-h-[36px] ${isActive ? 'af-topic-pill-active' : ''}`}
                      >
                        {isActive && <span className={`w-1.5 h-1.5 rounded-full bg-primary shrink-0 ${!isPaused ? 'animate-pulse' : ''}`} />}
                        <span className="truncate max-w-[160px]">{node.nome}</span>
                        <span className="font-mono text-[11px] opacity-80 ds-num shrink-0">{formatTopicElapsed(elapsed)}</span>
                      </button>
                    );
                  })}
                  {onAddAndSwitchTopic && remainingTopicsToAdd.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAddTopicOpen((v) => !v)}
                      className="af-topic-pill !min-h-[36px] !border-dashed !text-secondary"
                    >
                      <Icon name="plusCircle" className="w-3.5 h-3.5" />
                      Argomento
                    </button>
                  )}
                </div>
                {addTopicOpen && onAddAndSwitchTopic && remainingTopicsToAdd.length > 0 && (
                  <div className="rounded-xl border border-line bg-panel/90 p-2.5 flex flex-wrap items-center justify-center gap-1.5 max-h-32 overflow-y-auto af-scroll">
                    {remainingTopicsToAdd.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          onAddAndSwitchTopic(n.id);
                          setAddTopicOpen(false);
                          flash(`Aggiunto e avviato: ${n.nome}`);
                        }}
                        className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-slate-200 hover:border-secondary/60 hover:text-secondary transition-colors"
                      >
                        {n.nome}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="w-full max-w-md space-y-3">
          <p className="text-6xl sm:text-8xl font-mono font-bold tracking-tight text-white ds-num leading-none">
            {formatClock(remainingSeconds)}
          </p>
          <div className="ds-progress !h-2">
            <span className={isOverdrive ? 'bg-accent' : 'bg-primary'} style={{ width: `${pct}%` }} />
          </div>
        </div>

        {/* V60 — Banner completamento Ignition 5m */}
        {isIgnition && remainingSeconds <= 0 && (
          <div className="w-full max-w-md ds-well !border-emerald-400/40 p-4 space-y-3 text-left">
            <p className="text-sm font-semibold text-emerald-300 flex items-center gap-2">
              <Icon name="check" className="w-4 h-4" />
              Primi 5 minuti completati · Momentum salvo
            </p>
            <p className="text-xs text-slate-300 leading-relaxed">
              Hai già superato l’attrito iniziale. Scegli liberamente: continua nel blocco pieno oppure fermati senza alcun senso di colpa.
            </p>
            <div className="flex flex-wrap gap-2">
              {onExtendIgnition && (
                <button type="button" onClick={onExtendIgnition} className={`${BTN_PRIMARY} ${BTN_SM} flex-1`}>
                  Continua (+20m)
                </button>
              )}
              {onFinishIgnition && (
                <button type="button" onClick={onFinishIgnition} className={`${BTN_SECONDARY} ${BTN_SM} flex-1`}>
                  Fermati · Momentum salvo
                </button>
              )}
            </div>
          </div>
        )}

        {/* V60 — Micro-step interattivi dentro Modalità Tunnel */}
        {sfida && Array.isArray(sfida.microSteps) && sfida.microSteps.length > 0 && (
          <div className="w-full max-w-lg ds-well p-3.5 text-left space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400 font-semibold">
                Micro-step del capitolo
              </p>
              <span className="text-[11px] text-slate-400 ds-num">
                {sfida.microSteps.filter((st) => st.done).length}/{sfida.microSteps.length}
              </span>
            </div>
            <ul className="space-y-1.5 max-h-40 overflow-y-auto af-scroll">
              {sfida.microSteps.map((st) => (
                <li key={st.id}>
                  <button
                    type="button"
                    onClick={() => onToggleMicroStep?.(materia.id, sfida.id, st.id)}
                    className={`w-full text-left flex items-start gap-2.5 rounded-lg px-2 py-1.5 transition-colors text-xs ${
                      st.done ? 'text-slate-500 line-through bg-transparent' : 'text-slate-100 hover:bg-panel-2'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        st.done ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300' : 'border-line-strong'
                      }`}
                    >
                      {st.done && <Icon name="check" className="w-3 h-3" />}
                    </span>
                    <span className="flex-1 min-w-0 leading-snug">{st.label}</span>
                    <span className="text-[11px] text-slate-500 ds-num shrink-0">{st.estMin}m</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Controlli principali touch-friendly (48px) */}
        <div className="flex flex-wrap items-center justify-center gap-3 w-full max-w-md">
          {isPaused ? (
            <button type="button" onClick={onResume} className={`${BTN_SECONDARY} !min-h-[48px] flex-1 min-w-[140px]`}>
              <Icon name="play" className="w-5 h-5" />
              Riprendi
            </button>
          ) : (
            <button type="button" onClick={onPause} className={`${BTN_GHOST} !min-h-[48px] flex-1 min-w-[140px]`}>
              <Icon name="pause" className="w-5 h-5" />
              Pausa
            </button>
          )}
          <button type="button" onClick={onFinishAndSave} className={`${BTN_PRIMARY} !min-h-[48px] flex-1 min-w-[170px]`}>
            <Icon name="check" className="w-5 h-5" />
            Termina ({minutiSalvabili}′)
          </button>
        </div>

        {/* Azioni rapide sul nodo senza uscire dal Focus */}
        {sfida && materia && (
          <div className="w-full max-w-xl pt-4 border-t border-line space-y-3">
            <p className="text-[11px] uppercase tracking-[0.14em] text-slate-500 font-semibold">
              Registrazione rapida dal leggio
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onQuickExercise();
                  flash('+1 esercizio registrato');
                }}
                className={`${BTN_GHOST} !min-h-[44px]`}
              >
                <Icon name="grid" className="w-4 h-4 text-cyan-300" />
                +1 Esercizio
              </button>
              {openFonte && (
                <button
                  type="button"
                  onClick={() => {
                    onQuickPage(effectiveSrc.owner.id, effectiveSrc.owner.fonti, openFonte.id);
                    flash('+1 pagina snellita');
                  }}
                  className={`${BTN_GHOST} !min-h-[44px]`}
                >
                  <Icon name="flask" className="w-4 h-4 text-accent" />
                  +1 Pagina snellita
                </button>
              )}
              {onQuickStudyPage && studyTarget > 0 && studyDone < studyTarget && (
                <button
                  type="button"
                  onClick={() => {
                    onQuickStudyPage();
                    flash('+1 pagina studiata');
                  }}
                  className={`${BTN_GHOST} !min-h-[44px]`}
                >
                  <Icon name="book" className="w-4 h-4 text-secondary" />
                  +1 Pagina studiata ({studyDone}/{studyTarget})
                </button>
              )}
              <button
                type="button"
                aria-expanded={noteOpen}
                onClick={() => setNoteOpen((v) => !v)}
                className={`${BTN_GHOST} !min-h-[44px]`}
              >
                <Icon name="pin" className="w-4 h-4 text-accent" />
                Segna dubbio / errore
              </button>
              {onDecomposeNode && (
                <button
                  type="button"
                  aria-expanded={helpDrawerOpen}
                  onClick={() => setHelpDrawerOpen((v) => !v)}
                  className={`${BTN_GHOST} !min-h-[44px]`}
                >
                  <Icon name="sparkles" className="w-4 h-4 text-secondary" />
                  Aiuto Anti-Blocco
                </button>
              )}
              {pinnedNodeReminders.length > 0 && (
                <button
                  type="button"
                  aria-expanded={remindersOpen}
                  onClick={() => setRemindersOpen((v) => !v)}
                  className={`${BTN_GHOST} !min-h-[44px]`}
                >
                  <Icon name="note" className="w-4 h-4 text-secondary" />
                  Promemoria ({pinnedNodeReminders.length})
                </button>
              )}
            </div>

            {pulseFeedback && <p className="text-xs font-medium text-emerald-300">{pulseFeedback}</p>}

            {helpDrawerOpen && onDecomposeNode && (
              <div className="ds-well p-3.5 text-left max-w-md mx-auto space-y-2">
                <p className="text-xs font-semibold text-white">Ti sei bloccato su questo punto?</p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  K.A.R.E.N. può dividere subito il capitolo in micro-step da 10–15 min così non devi tenere tutto in testa.
                </p>
                <button
                  type="button"
                  disabled={decomposing}
                  onClick={async () => {
                    setDecomposing(true);
                    await onDecomposeNode(materia, sfida);
                    setDecomposing(false);
                    setHelpDrawerOpen(false);
                    flash('Micro-step aggiornati');
                  }}
                  className={`${BTN_SECONDARY} ${BTN_SM}`}
                >
                  <Icon name="sparkles" className={`w-3.5 h-3.5 ${decomposing ? 'animate-spin' : ''}`} />
                  {decomposing ? 'Scomposizione…' : 'Genera micro-step'}
                </button>
              </div>
            )}

            {remindersOpen && pinnedNodeReminders.length > 0 && (
              <div className="ds-well p-3.5 text-left max-w-md mx-auto space-y-1.5">
                <p className="ds-eyebrow text-accent">Da non dimenticare su questo argomento</p>
                <ul className="space-y-1 text-xs text-slate-200 leading-relaxed">
                  {pinnedNodeReminders.map((r) => (
                    <li key={r.id} className="flex items-start gap-2">
                      <span className="text-accent font-bold">·</span>
                      <MathText text={r.text} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {noteOpen && (
              <form
                className="flex items-center gap-2 max-w-md mx-auto pt-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!noteText.trim()) return;
                  onAddReminder(noteText.trim());
                  setNoteText('');
                  setNoteOpen(false);
                  flash('Nota d’esame salvata');
                }}
              >
                <input
                  type="text"
                  maxLength={240}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Cosa non devi dimenticare all’esame?"
                  autoFocus
                  className={INPUT_SM}
                />
                <button type="submit" disabled={!noteText.trim()} className={`${BTN_DANGER} !bg-primary !text-white !border-primary ${BTN_SM} shrink-0`}>
                  Salva
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Footer anti-rimuginio + shortcut discreti */}
      <div className="max-w-3xl w-full mx-auto space-y-3 pt-4">
        <div className="flex flex-wrap items-center justify-center gap-2">
          {onParkThought && (
            <button
              type="button"
              onClick={() => {
                setParkOpen((v) => !v);
                setNoteOpen(false);
              }}
              className={`${BTN_GHOST} ${BTN_SM}`}
            >
              <Icon name="note" className="w-3.5 h-3.5 text-amber-300" />
              Parcheggia pensiero (P)
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setBreathPhaseIdx(0);
              setBreathOpen((v) => !v);
            }}
            className={`${BTN_GHOST} ${BTN_SM}`}
          >
            <Icon name="bolt" className="w-3.5 h-3.5 text-cyan-300" />
            {breathOpen ? 'Chiudi Reset' : 'Reset Respiro 90s'}
          </button>
          {onToggleNoise && (
            <button type="button" onClick={onToggleNoise} className={`${BTN_GHOST} ${BTN_SM} ${noiseActive ? '!border-cyan-400/50 !text-cyan-200' : ''}`}>
              <Icon name="wave" className="w-3.5 h-3.5" />
              {noiseActive ? 'Brown Noise ON' : 'Suono Calmo'}
            </button>
          )}
          {onCompassionateExit && (
            <button type="button" onClick={onCompassionateExit} className={`${BTN_GHOST} ${BTN_SM} text-slate-400 hover:text-emerald-300`}>
              Chiudi per sovraccarico (0 penalità)
            </button>
          )}
        </div>

        {breathOpen && (
          <div className="flex flex-col items-center gap-2 py-2">
            <div
              className="w-24 h-24 rounded-full border border-cyan-400/50 bg-cyan-500/15 flex items-center justify-center text-center px-2 transition-transform ease-in-out"
              style={{
                transform: `scale(${BREATH_PHASES[breathPhaseIdx].scale})`,
                transitionDuration: `${BREATH_PHASES[breathPhaseIdx].ms}ms`
              }}
            >
              <span className="text-[11px] font-medium text-cyan-100 leading-tight">
                {BREATH_PHASES[breathPhaseIdx].label}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">Sospiro Fisiologico · continua finché senti calare la tensione.</p>
          </div>
        )}

        {parkOpen && onParkThought && (
          <form
            className="max-w-lg mx-auto rounded-xl border border-amber-400/30 bg-amber-500/[0.06] p-3 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!parkText.trim()) return;
              onParkThought({ thoughtText: parkText.trim(), category: parkCategory, linkedContext: sfida?.nome || materia?.nome || null });
              setParkText('');
              setParkOpen(false);
              flash('Parcheggiato per stasera — torna sul foglio');
            }}
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={600}
                autoFocus
                value={parkText}
                onChange={(e) => setParkText(e.target.value)}
                placeholder="Scarica il pensiero intrusivo qui e riprendi lo studio..."
                className={INPUT_SM}
              />
              <button type="submit" disabled={!parkText.trim()} className={`${BTN_PRIMARY} ${BTN_SM} shrink-0`}>
                Parcheggia
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'esame', label: 'Esame' },
                { id: 'progetto', label: 'Progetto' },
                { id: 'personale', label: 'Personale' },
                { id: 'urgenza_falsa', label: 'Urgenza falsa' }
              ].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setParkCategory(c.id)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                    parkCategory === c.id ? 'border-amber-400/60 bg-amber-500/20 text-amber-200' : 'border-line text-slate-400'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </form>
        )}

        <p className="text-center text-xs text-slate-500 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 max-w-4xl mx-auto">
          <span>Il timer continua anche se chiudi questa vista</span>
          <span className="whitespace-nowrap">· <span className="ds-kbd">Spazio</span> pausa/riprendi</span>
          {topicQueue.length >= 2 && (
            <span className="whitespace-nowrap">· <span className="ds-kbd">T</span> cambia argomento</span>
          )}
          <span className="whitespace-nowrap">· <span className="ds-kbd">P</span> parcheggia pensiero</span>
          <span className="whitespace-nowrap">· <span className="ds-kbd">Esc</span> esci</span>
        </p>
      </div>
    </div>,
    document.body
  );
}
