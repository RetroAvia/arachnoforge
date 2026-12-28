import React from 'react';
import { Icon } from '../Icons.jsx';
import Dropdown from '../Dropdown.jsx';
import { WORK_MODE, WORK_MODE_META } from '../../utils/sintesiEngine.js';
import { formatClock } from '../../utils/dateUtils.js';
import { formatTopicElapsed } from '../../utils/multiTopicSession.js';
import { DIFFICULTY, DIFFICULTY_META } from '../../utils/xpEngine.js';
import { BTN_PRIMARY, BTN_SECONDARY, BTN_AMBER, BTN_GHOST, BTN_DANGER, INPUT, BADGE } from '../../utils/designSystem.js';

/**
 * Tactical Timer Card — anello SVG 1 Hz, selezione materia/argomento/coda,
 * durata rapida e controlli durante Focus / Pausa / Awaiting Debrief.
 */
export default function TacticalTimerCard({
  timer,
  TIMER_STATUS,
  idle,
  focusInPausa,
  spiderSenseTensionActive,
  spiderSenseUnlockActive,
  activeSkillChips,
  displayedBlockMinutes,
  effectiveWorkMode,
  autoWorkMode,
  effectiveFocusMinutes,
  effectiveShortBreakMinutes,
  effectiveBlockMinutes,
  calibratedReviewMinutes,
  karenAdaptiveTimerActive,
  karenFocusDirective,
  onOpenSensoryZero,
  selectedMateriaId,
  onMateriaChange,
  materiaOptions,
  selectedMateria,
  selectedSfidaId,
  onSfidaChange,
  sfidaOptions,
  selectedSfida,
  multiTopicEnabled,
  studiableNodes,
  completedNodes,
  topicQueuePickerOpen,
  setTopicQueuePickerOpen,
  selectedTopicQueue,
  setSelectedTopicQueue,
  topicQueueFilter,
  setTopicQueueFilter,
  toggleTopicInQueue,
  setManualWorkModeOverride,
  quickDurationPresets,
  quickDurationMin,
  setQuickDurationMin,
  onStartFocus,
  previewStaminaCost,
  onOpenManualModal,
  onOpenBridgeModal,
  onContinue,
  onEndAndSave,
  onOverdrive,
  onTakeBreak,
  activeMateria,
  activeSfida,
  activeTopicQueueDisplay,
  activeMateriaNodesById,
  liveTopicSeconds,
  liveRemainingNodesToAdd,
  liveAddTopicOpen,
  setLiveAddTopicOpen,
  onSwitchTopicLive,
  onAddAndSwitchTopicLive,
  onInterrupt,
  minutiSalvabili,
  onOpenZen
}) {
  const progressPct = timer.totalSeconds > 0 ? ((timer.totalSeconds - timer.remainingSeconds) / timer.totalSeconds) * 100 : 0;

  const ringColor =
    timer.status === TIMER_STATUS.FOCUS
      ? 'text-primary'
      : timer.status === TIMER_STATUS.BREAK
      ? 'text-secondary'
      : 'text-slate-500';

  const timerHaloColor =
    timer.status === TIMER_STATUS.FOCUS
      ? 'rgb(var(--af-attack-rgb) / 0.14)'
      : timer.status === TIMER_STATUS.BREAK
      ? 'rgb(var(--af-refuel-rgb) / 0.14)'
      : 'rgb(100 116 139 / 0.12)';

  const timerGradientStops =
    timer.status === TIMER_STATUS.FOCUS
      ? ['rgb(var(--af-attack-rgb))', 'rgb(var(--af-decay-rgb))']
      : timer.status === TIMER_STATUS.BREAK
      ? ['rgb(var(--af-refuel-rgb))', 'rgb(var(--af-refuel-dark-rgb))']
      : ['rgb(100 116 139)', 'rgb(51 65 85)'];

  const circumference = 2 * Math.PI * 118;
  const dashOffset = circumference - (progressPct / 100) * circumference;
  const ringAngleRad = (Math.min(100, Math.max(0, progressPct)) / 100) * 2 * Math.PI;
  const capX = 130 + 118 * Math.cos(ringAngleRad);
  const capY = 130 + 118 * Math.sin(ringAngleRad);

  return (
    <div
      className={`ds-card-hero flex flex-col items-center ${spiderSenseTensionActive ? 'af-spidersense-pulse' : ''} ${
        spiderSenseUnlockActive ? 'af-spidersense-unlock' : ''
      }`}
    >
      <div className="flex items-center justify-between w-full mb-2">
        <span className="flex items-center gap-2">
          <span className="ds-eyebrow">Tactical Timer</span>
          {spiderSenseTensionActive && (
            <span className={BADGE.blue}>
              <Icon name="radar" className="w-3 h-3" />
              Spider-Sense
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={onOpenSensoryZero}
          className="ds-btn ds-btn-quiet ds-btn-sm !px-2"
          title="Sensory Zero: solo il countdown, a tutto schermo (Esc)"
        >
          <Icon name="eye" className="w-4 h-4" />
          Sensory Zero
        </button>
      </div>

      {activeSkillChips.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2">
          {activeSkillChips.map((label) => (
            <span key={label} className={BADGE.violet}>
              <Icon name="chip" className="w-3 h-3" />
              {label}
            </span>
          ))}
        </div>
      )}

      <div className="relative w-56 h-56 sm:w-60 sm:h-60 flex items-center justify-center my-2">
        <div
          className="pointer-events-none absolute inset-4 rounded-full opacity-55"
          style={{
            background: `radial-gradient(circle, ${timerHaloColor} 0%, transparent 68%)`
          }}
          aria-hidden="true"
        />
        <svg className="w-full h-full -rotate-90" viewBox="0 0 260 260">
          <defs>
            <linearGradient id="timerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={timerGradientStops[0]} />
              <stop offset="100%" stopColor={timerGradientStops[1]} />
            </linearGradient>
          </defs>
          <circle
            cx="130"
            cy="130"
            r="125"
            fill="none"
            className="af-timer-ticks"
            strokeWidth="2"
            strokeDasharray="1.5 11.5"
          />
          <circle cx="130" cy="130" r="118" fill="none" className="af-timer-track" strokeWidth="9" />
          <circle
            cx="130"
            cy="130"
            r="118"
            fill="none"
            stroke="url(#timerGrad)"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className={ringColor}
            style={{ transition: 'stroke-dashoffset 0.35s linear' }}
          />
          {!idle && progressPct > 0.5 && (
            <g>
              <circle cx={capX} cy={capY} r="7" fill={timerGradientStops[1]} opacity="0.28" />
              <circle cx={capX} cy={capY} r="3.8" className="af-timer-cap" />
            </g>
          )}
        </svg>
        <div className="absolute flex flex-col items-center">
          <p className="text-[44px] sm:text-5xl font-mono font-semibold ds-num text-white leading-none">
            {idle ? formatClock(Math.round((Number(displayedBlockMinutes) || 25) * 60)) : formatClock(timer.remainingSeconds)}
          </p>
          <p className="text-xs font-semibold text-slate-400 mt-3 uppercase tracking-[0.12em]">
            {timer.status === TIMER_STATUS.FOCUS && (timer.isOverdriveActive ? 'Overdrive' : 'Focus')}
            {timer.status === TIMER_STATUS.BREAK && 'Pausa'}
            {timer.status === TIMER_STATUS.PAUSED && (timer.blockMode === 'BREAK' ? 'Pausa sospesa' : 'In pausa')}
            {timer.status === TIMER_STATUS.IDLE && (timer.awaitingDebrief ? 'Blocco finito' : effectiveWorkMode === WORK_MODE.RIPASSO ? 'Ripasso breve' : 'Pronto')}
          </p>
          {!idle && activeTopicQueueDisplay.length >= 2 && (
            <span className="mt-1.5 text-[10px] font-medium text-secondary ds-num">
              {Math.max(1, activeTopicQueueDisplay.indexOf(activeSfida?.id || '') + 1)}/{activeTopicQueueDisplay.length} argomenti
            </span>
          )}
        </div>
      </div>

      {karenAdaptiveTimerActive && timer.status === TIMER_STATUS.IDLE && effectiveWorkMode !== WORK_MODE.RIPASSO && (
        <span className={`${BADGE.blue} mb-1`}>
          <Icon name="chip" className="w-3 h-3" />
          Preset K.A.R.E.N.: {karenFocusDirective.preset_label || `${effectiveFocusMinutes}/${effectiveShortBreakMinutes}`}
        </span>
      )}

      {idle && (
        <div className="w-full mt-3 space-y-2.5">
          {timer.sessionElsewhere && (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-secondary/30 bg-secondary/[0.07] px-3 py-2.5 text-[13px] text-slate-300 leading-relaxed">
              <Icon name="layers" className="w-4 h-4 shrink-0 mt-0.5 text-secondary" />
              <span>
                Hai una sessione di Focus aperta in un’altra finestra di ArachnoForge. Continua lì, oppure chiudila: qui riprendo il blocco da
                solo.
              </span>
            </p>
          )}
          <Dropdown value={selectedMateriaId} onChange={onMateriaChange} options={materiaOptions} placeholder="Focus generico (nessuna materia)" ariaLabel="Materia" />
          {selectedMateria && (
            <div className="space-y-2">
              <Dropdown
                value={selectedSfidaId}
                onChange={onSfidaChange}
                options={sfidaOptions}
                placeholder="Tutta la materia (nessun nodo specifico)"
                ariaLabel="Argomento"
              />
              {multiTopicEnabled && studiableNodes.length + completedNodes.length >= 2 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setTopicQueuePickerOpen((v) => !v)}
                      aria-expanded={topicQueuePickerOpen}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                        selectedTopicQueue.length >= 2
                          ? 'border-secondary/50 bg-secondary/10 text-secondary font-medium'
                          : 'border-line bg-surface text-slate-300 hover:border-line-strong hover:text-white'
                      }`}
                    >
                      <Icon name="swap" className="w-3.5 h-3.5" />
                      {selectedTopicQueue.length >= 2 ? `Coda: ${selectedTopicQueue.length} argomenti` : 'Più argomenti nella sessione'}
                    </button>
                    {selectedTopicQueue.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedTopicQueue([])}
                        className="text-[11px] text-slate-500 hover:text-slate-300"
                      >
                        Svuota coda
                      </button>
                    )}
                  </div>
                  {topicQueuePickerOpen && (() => {
                    const allPickable = [...studiableNodes, ...completedNodes];
                    const qFilter = topicQueueFilter.trim().toLowerCase();
                    const visible = qFilter
                      ? allPickable.filter((n) => (n.nome || '').toLowerCase().includes(qFilter))
                      : allPickable;
                    return (
                      <div className="rounded-xl border border-line bg-surface p-2.5 space-y-2">
                        {allPickable.length > 8 && (
                          <input
                            type="text"
                            value={topicQueueFilter}
                            onChange={(e) => setTopicQueueFilter(e.target.value)}
                            placeholder="Filtra argomenti…"
                            className={`${INPUT} ds-input-sm !py-1.5 !text-xs`}
                          />
                        )}
                        <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto af-scroll">
                          {visible.map((n) => {
                            const idx = selectedTopicQueue.indexOf(n.id);
                            const checked = idx >= 0;
                            const isDone = n.status === 'COMPLETED';
                            return (
                              <button
                                key={n.id}
                                type="button"
                                aria-pressed={checked}
                                onClick={() => toggleTopicInQueue(n.id)}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                                  checked
                                    ? 'border-secondary/60 bg-secondary/15 text-white font-medium'
                                    : 'border-line bg-panel text-slate-300 hover:border-line-strong'
                                }`}
                              >
                                {checked && (
                                  <span className="w-4 h-4 rounded-full bg-secondary text-slate-950 text-[10px] font-bold flex items-center justify-center ds-num">
                                    {idx + 1}
                                  </span>
                                )}
                                <span className="truncate max-w-[170px]">{n.nome}</span>
                                {isDone && <span className="text-[10px] text-emerald-300">Ripasso</span>}
                              </button>
                            );
                          })}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Seleziona 2 o più argomenti: li cambierai con un clic mentre scorre il timer, e K.A.R.E.N. misurerà i minuti esatti di ciascuno.
                        </p>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
          <div className="ds-segmented w-full !grid grid-cols-2 sm:grid-cols-4 gap-1" role="group" aria-label="Modalità blocco">
            {[WORK_MODE.SINTESI, WORK_MODE.STUDIO, WORK_MODE.ESERCIZI, WORK_MODE.RIPASSO].map((m) => {
              const meta = WORK_MODE_META[m];
              const active = effectiveWorkMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setManualWorkModeOverride(m === autoWorkMode ? null : m)}
                  className={`ds-segmented-btn !px-1.5 !py-1.5 !text-[11px] ${active ? 'is-active' : ''}`}
                  title={meta.full}
                >
                  <Icon name={meta.icon} className={`w-3 h-3 shrink-0 ${active ? meta.color : 'text-slate-500'}`} />
                  <span className="truncate">{meta.label}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-center gap-1.5 flex-wrap" role="group" aria-label="Durata rapida">
            {quickDurationPresets.map((mins) => {
              const isSelected = displayedBlockMinutes === mins;
              const isDefault = Math.round(Number(effectiveBlockMinutes) || 25) === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setQuickDurationMin(isDefault ? null : quickDurationMin === mins ? null : mins)}
                  className={`ds-duration-pill ${isSelected ? 'ds-duration-pill-active' : ''}`}
                  title={isDefault ? `Durata predefinita (${mins} min)` : `Imposta blocco rapido da ${mins} min`}
                >
                  {mins}′
                </button>
              );
            })}
          </div>
          <button type="button" onClick={onStartFocus} className={`w-full ${BTN_PRIMARY}`}>
            <Icon name="play" className="w-4 h-4" />
            {effectiveWorkMode === WORK_MODE.RIPASSO ? `Avvia Ripasso · ${displayedBlockMinutes} min` : `Avvia Focus · ${displayedBlockMinutes} min`}
            <span className="opacity-75 font-medium">· −{previewStaminaCost} Stamina</span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenManualModal}
              className="ds-btn ds-btn-ghost ds-btn-sm !px-2 !text-[12px] !gap-1.5 justify-center whitespace-nowrap"
              title="Registra a posteriori una sessione sui libri o senza timer"
            >
              <Icon name="clock" className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>Sessione manuale</span>
            </button>
            <button
              type="button"
              onClick={onOpenBridgeModal}
              className="ds-btn ds-btn-ghost ds-btn-sm !px-2 !text-[12px] !gap-1.5 justify-center whitespace-nowrap"
              title="Esporta Dossier accademico per Claude/ChatGPT/Gemini o analizza con BYOK"
            >
              <Icon name="sparkles" className="w-3.5 h-3.5 text-secondary shrink-0" />
              <span>Bridge AI</span>
            </button>
          </div>
          {selectedSfida && (
            <p className={`text-xs text-center ${selectedSfida.status === 'COMPLETED' ? 'text-emerald-300' : DIFFICULTY_META[selectedSfida.difficulty].color}`}>
              {selectedSfida.status === 'COMPLETED'
                ? `Argomento già completato · ripasso breve calibrato (${calibratedReviewMinutes} min)`
                : `Nodo ${DIFFICULTY_META[selectedSfida.difficulty].label}${selectedSfida.difficulty === DIFFICULTY.HARD ? ' — più Stamina, +30% XP' : ''}`}
            </p>
          )}
        </div>
      )}

      {timer.awaitingDebrief && (
        <div className="w-full mt-3 space-y-2.5">
          <p className="text-xs text-center text-slate-400">
            Sessione in sospeso: <span className="font-semibold text-white ds-num">{timer.pendingFocusMinutes} min</span>
            {timer.pendingFocusOverdrive ? ' · Overdrive' : ''} — non ancora salvata
          </p>
          {timer.status !== TIMER_STATUS.IDLE && (
            <p className="text-xs text-center text-slate-500">Un blocco è ancora in corso: “Termina e salva” lo ferma e aggiunge i suoi minuti interi.</p>
          )}
          {timer.status === TIMER_STATUS.IDLE && timer.pendingFocusMinutes > 0 && timer.pendingFocusMinutes <= 10 && (
            <button type="button" onClick={onContinue} className={`w-full ${BTN_PRIMARY}`}>
              <Icon name="play" className="w-4 h-4" />
              Il difficile è fatto: continua · {effectiveFocusMinutes} min
            </button>
          )}
          <button
            type="button"
            onClick={onEndAndSave}
            className={`w-full ${timer.status === TIMER_STATUS.IDLE && timer.pendingFocusMinutes > 0 && timer.pendingFocusMinutes <= 10 ? BTN_GHOST : BTN_PRIMARY}`}
          >
            <Icon name="check" className="w-4 h-4" />
            Termina sessione e salva
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" onClick={onOverdrive} className={BTN_AMBER}>
              <Icon name="bolt" className="w-4 h-4" />
              Overdrive ×1,5
            </button>
            <button type="button" onClick={() => onTakeBreak(false)} className={BTN_SECONDARY}>
              <Icon name="pause" className="w-4 h-4" />
              Pausa {effectiveShortBreakMinutes}′
            </button>
          </div>
        </div>
      )}

      {(timer.status === TIMER_STATUS.FOCUS || focusInPausa) && (
        <div className="w-full mt-3 space-y-2.5">
          {multiTopicEnabled && activeMateria && (activeTopicQueueDisplay.length >= 2 || liveRemainingNodesToAdd.length > 0) && (
            <div className="rounded-xl border border-line bg-surface/80 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="ds-eyebrow flex items-center gap-1.5">
                  <Icon name="swap" className="w-3.5 h-3.5 text-secondary" />
                  Argomento attivo
                </p>
                {liveRemainingNodesToAdd.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLiveAddTopicOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-secondary hover:text-white transition-colors"
                  >
                    <Icon name="plusCircle" className="w-3.5 h-3.5" />
                    Aggiungi
                  </button>
                )}
              </div>
              {activeTopicQueueDisplay.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeTopicQueueDisplay.map((id) => {
                    const node = activeMateriaNodesById.get(id);
                    if (!node) return null;
                    const isActive = activeSfida?.id === id;
                    const elapsed = Number(liveTopicSeconds?.[id]) || 0;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onSwitchTopicLive(id)}
                        className={`af-topic-pill ${isActive ? 'af-topic-pill-active' : ''}`}
                      >
                        {isActive && (
                          <span className={`w-1.5 h-1.5 rounded-full bg-primary shrink-0 ${timer.status === TIMER_STATUS.FOCUS ? 'animate-pulse' : ''}`} />
                        )}
                        <span className="truncate max-w-[140px]">{node.nome}</span>
                        <span className="font-mono text-[10px] opacity-80 ds-num shrink-0">{formatTopicElapsed(elapsed)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {activeTopicQueueDisplay.length >= 2 && (() => {
                const segs = activeTopicQueueDisplay.map((id, i) => ({
                  id,
                  sec: Math.max(0, Number(liveTopicSeconds?.[id]) || 0),
                  color: i % 3 === 0 ? 'bg-primary' : i % 3 === 1 ? 'bg-secondary' : 'bg-accent'
                }));
                const totalSec = segs.reduce((s, x) => s + x.sec, 0);
                if (totalSec <= 0) return null;
                return (
                  <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-white/[0.06]" aria-hidden="true">
                    {segs.map((seg) => (
                      <span
                        key={seg.id}
                        className={`${seg.color} h-full transition-all duration-500`}
                        style={{ width: `${(seg.sec / totalSec) * 100}%` }}
                      />
                    ))}
                  </div>
                );
              })()}
              {liveAddTopicOpen && liveRemainingNodesToAdd.length > 0 && (
                <div className="pt-1.5 border-t border-line flex flex-wrap gap-1.5 max-h-32 overflow-y-auto af-scroll">
                  {liveRemainingNodesToAdd.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => onAddAndSwitchTopicLive(n.id)}
                      className="rounded-full border border-line bg-panel px-2.5 py-1 text-[11px] text-slate-200 hover:border-secondary/60 hover:text-secondary transition-colors"
                    >
                      {n.nome}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            {timer.status === TIMER_STATUS.FOCUS ? (
              <button type="button" onClick={timer.pause} className={BTN_GHOST}>
                <Icon name="pause" className="w-4 h-4" />
                Pausa
              </button>
            ) : (
              <button type="button" onClick={timer.resume} className={BTN_SECONDARY}>
                <Icon name="play" className="w-4 h-4" />
                Riprendi
              </button>
            )}
            <button type="button" onClick={onInterrupt} className={BTN_DANGER}>
              <Icon name="stop" className="w-4 h-4" />
              Interrompi
            </button>
            {!timer.awaitingDebrief && minutiSalvabili > 0 && (
              <button type="button" onClick={onEndAndSave} className={`${BTN_GHOST} col-span-2`}>
                <Icon name="check" className="w-4 h-4 text-emerald-400" />
                Termina e salva ({minutiSalvabili} min)
              </button>
            )}
            <button type="button" onClick={onOpenZen} className={`${BTN_GHOST} col-span-2`}>
              <Icon name="maximize" className="w-4 h-4 text-secondary" />
              Modalità Zen (leggio iPad)
            </button>
          </div>
        </div>
      )}

      {(timer.status === TIMER_STATUS.BREAK || (timer.status === TIMER_STATUS.PAUSED && timer.blockMode === 'BREAK')) && (
        <div className="w-full mt-3 space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            {timer.status === TIMER_STATUS.BREAK ? (
              <button type="button" onClick={timer.pause} className={BTN_GHOST}>
                <Icon name="pause" className="w-4 h-4" />
                Sospendi
              </button>
            ) : (
              <button type="button" onClick={timer.resume} className={BTN_SECONDARY}>
                <Icon name="play" className="w-4 h-4" />
                Riprendi
              </button>
            )}
            <button type="button" onClick={timer.interruptFocus} className={BTN_GHOST}>
              <Icon name="arrowRight" className="w-4 h-4" />
              Salta la pausa
            </button>
          </div>
          {timer.status === TIMER_STATUS.BREAK && <p className="text-xs text-slate-500 text-center">La pausa termina da sola, con un rintocco.</p>}
        </div>
      )}
    </div>
  );
}
