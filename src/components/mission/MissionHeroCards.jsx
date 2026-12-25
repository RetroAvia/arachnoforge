import React from 'react';
import { Icon } from '../Icons.jsx';
import { WORK_MODE_META } from '../../utils/sintesiEngine.js';
import { GIORNI } from '../../utils/campusEngine.js';
import { goTo, ROUTES } from '../../hooks/useArachnoForgeRouter.js';
import { formatHoursMinutes } from '../../utils/dateUtils.js';
import { formatTopicElapsed } from '../../utils/multiTopicSession.js';
import { minutiLabel } from '../../utils/format.js';
import { BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST, BTN_LG, BADGE } from '../../utils/designSystem.js';

const MODE_SEGMENTS = [
  { key: 'SINTESI', label: 'Sintesi', bar: 'bg-accent', text: 'text-accent' },
  { key: 'STUDIO', label: 'Studio', bar: 'bg-secondary', text: 'text-secondary' },
  { key: 'ESERCIZI', label: 'Esercizi', bar: 'bg-cyan-400', text: 'text-cyan-300' },
  { key: 'RIPASSO', label: 'Ripasso', bar: 'bg-emerald-400', text: 'text-emerald-300' }
];

function ModeBalanceBar({ byMode }) {
  if (!byMode) return null;
  const active = MODE_SEGMENTS.map((s) => ({ ...s, min: Math.max(0, Math.round(Number(byMode[s.key]) || 0)) })).filter((s) => s.min > 0);
  const total = active.reduce((sum, s) => sum + s.min, 0);
  if (total <= 0) return null;
  return (
    <div className="space-y-1.5 pt-2">
      <div className="flex h-1.5 w-full rounded-full overflow-hidden bg-[var(--af-track)] gap-px" aria-hidden="true">
        {active.map((s) => (
          <span key={s.key} className={`h-full ${s.bar}`} style={{ width: `${(s.min / total) * 100}%` }} title={`${s.label}: ${minutiLabel(s.min)}`} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] ds-num">
        {active.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1 text-slate-400">
            <span className={`w-1.5 h-1.5 rounded-full ${s.bar}`} aria-hidden="true" />
            <span>{s.label}</span>
            <span className={`font-semibold ${s.text}`}>{minutiLabel(s.min)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Lezioni di oggi sopra "ADESSO" in modalità Lezioni.
 */
export function CampusStrip({ campus }) {
  if (!campus || campus.fase !== 'LEZIONI') return null;
  const oggi = campus.lezioniOggi || [];
  const prossima = campus.prossima;
  if (oggi.length === 0 && !prossima) return null;
  return (
    <button
      type="button"
      onClick={() => goTo(ROUTES.CAMPUS)}
      className="group w-full text-left rounded-xl border border-line bg-panel/70 hover:bg-panel-2 hover:border-line-strong transition-colors px-4 py-3 flex items-center gap-3.5"
    >
      <span className="ds-icon-tile text-cyan-300">
        <Icon name="calendar" className="w-[18px] h-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 flex-wrap">
          <span className="ds-eyebrow !text-cyan-300/90">Lezioni{campus.settimana ? ` · settimana ${campus.settimana}` : ''}</span>
          {campus.lezioniInCoda > 0 && (
            <span className="ds-badge ds-badge-amber">
              {campus.lezioniInCoda === 1 ? '1 lezione da sistemare' : `${campus.lezioniInCoda} lezioni da sistemare`}
            </span>
          )}
        </span>
        <span className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-sm">
          {oggi.length === 0 ? (
            <span className="text-slate-400">
              Oggi niente lezioni.
              {prossima
                ? ` Prossima: ${prossima.materia.nome}, ${prossima.giorniDistanza === 1 ? 'domani' : GIORNI[prossima.giorno].toLowerCase()} alle ${prossima.inizio}.`
                : ''}
            </span>
          ) : (
            oggi.map((l) => (
              <span
                key={l.id}
                className={`flex items-center gap-1.5 ${l.stato === 'IN_CORSO' ? 'text-cyan-200 font-semibold' : l.stato === 'FINITA' ? 'text-slate-500' : 'text-slate-300'}`}
              >
                {l.stato === 'IN_CORSO' && <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 animate-pulse" />}
                <span className="ds-num text-slate-500">{l.inizio}</span>
                {l.materia.nome}
              </span>
            ))
          )}
        </span>
      </span>
      <Icon name="chevronRight" className="w-4 h-4 text-slate-500 group-hover:text-slate-300 shrink-0" />
    </button>
  );
}

/**
 * Card primaria "ADESSO": decisione del momento e barra di avanzamento di oggi.
 */
export function NowCard({ seq, minutes, plan, todayMinutesByMode = null, onStart, onStartShort, onOpenDetails, detailsOpen, staminaCost, onCloseDay, dayClosed, anticipo, onAnticipa }) {
  const target = seq?.current || null;
  const next = seq?.next || null;
  const modo = target?.intent && WORK_MODE_META[target.intent] ? WORK_MODE_META[target.intent] : null;
  const minuti = target?.minutes || minutes;
  const targetH = plan?.targetHours || 0;
  const doneH = plan?.doneHours || 0;
  const pct = targetH > 0 ? Math.min(100, Math.round((doneH / targetH) * 100)) : 0;
  const inRitardo = Number(plan?.lateHours) >= 0.5;
  const badgeTone = target?.badgeTone === 'red' ? BADGE.red : target?.badgeTone === 'amber' ? BADGE.amber : target?.kind === 'PIANO_IERI' ? BADGE.violet : BADGE.slate;

  let corpo;
  if (target) {
    corpo = (
      <>
        <h2 className="text-[22px] sm:text-[26px] font-bold text-white tracking-tight leading-tight mt-2 break-words">{target.argomento}</h2>
        <p className="text-sm text-slate-400 mt-1">{target.materia}</p>
      </>
    );
  } else if (seq?.doneForToday) {
    corpo = (
      <>
        <h2 className="text-[22px] font-bold text-white tracking-tight leading-tight mt-2">Obiettivo di oggi raggiunto</h2>
        <p className="text-sm text-slate-400 mt-1">
          {anticipo
            ? `Se hai ancora energia puoi anticipare ${anticipo.nome}, che il piano mette domani. Altrimenti chiudi la giornata e fissa il primo blocco di domani.`
            : 'Chiudi la giornata e fissa il primo blocco di domani: domattina basta un click.'}
        </p>
      </>
    );
  } else if (seq?.restDay) {
    corpo = (
      <>
        <h2 className="text-[22px] font-bold text-white tracking-tight leading-tight mt-2">Giorno di riposo</h2>
        <p className="text-sm text-slate-400 mt-1">Il piano oggi non ti chiede niente: recuperare fa parte del piano. Se ti va, un blocco libero non guasta.</p>
      </>
    );
  } else {
    corpo = (
      <>
        <h2 className="text-[22px] font-bold text-white tracking-tight leading-tight mt-2">Nessun bersaglio attivo</h2>
        <p className="text-sm text-slate-400 mt-1">
          Apri una materia nel Web-Matrix e dalle un appello in calendario: il piano sceglierà da solo cosa viene prima.
        </p>
      </>
    );
  }

  return (
    <div className="ds-card-hero !p-0 flex flex-col">
      <div className="p-5 sm:p-6 flex flex-col gap-4 flex-1">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="ds-eyebrow !text-primary flex items-center gap-1.5 flex-wrap">
              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
              Adesso
              {target?.badge && <span className={`${badgeTone} !normal-case !tracking-normal ml-1`}>{target.badge}</span>}
            </p>
            {corpo}
          </div>
          {target && (
            <div className="text-right shrink-0 ds-well px-3.5 py-2.5">
              <p className="text-2xl font-bold ds-num text-white leading-none">{minuti}′</p>
              <p className="text-[11px] text-slate-500 mt-1">blocco</p>
            </div>
          )}
        </div>

        {target && modo && (
          <p className="text-sm flex items-start gap-2">
            <Icon name={modo.icon} className={`w-4 h-4 mt-0.5 shrink-0 ${modo.color}`} />
            <span className={`font-semibold ${modo.color}`}>{target.kind === 'FINALE' ? 'Ripasso finale' : modo.label}</span>
          </p>
        )}
        {target?.rationale && <p className="text-sm text-slate-300 leading-relaxed">{target.rationale}</p>}
        {target?.metodo && (
          <p className="text-sm text-secondary leading-relaxed border-l-2 border-secondary/50 pl-3">
            {target.daKaren && <span className="font-semibold">K.A.R.E.N.: </span>}
            {target.metodo}
          </p>
        )}

        {next && (
          <p className="text-sm text-slate-400 flex items-start gap-2.5">
            <span className="ds-badge ds-badge-slate !text-[11px] shrink-0">Poi</span>
            <span className="min-w-0 pt-0.5">
              <span className="text-slate-200">{next.breve}</span>
              {next.oreOggi > 0 && (
                <span className="text-slate-500">
                  {' '}
                  · {formatHoursMinutes(next.oreOggi)} {next.etichettaOre || (next.kind === 'RIPASSI' ? 'di ripassi' : 'oggi')}
                </span>
              )}
              {next.dopoGliEsami && <span className="text-slate-500"> · col tempo che gli esami lasciano libero</span>}
            </span>
          </p>
        )}
      </div>

      <div className="px-5 sm:px-6 py-4 border-t border-line bg-surface/50 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap">
          {target ? (
            <>
              <button type="button" onClick={onStart} className={`${BTN_PRIMARY} ${BTN_LG}`} title="Avvia il blocco (Spazio)">
                <Icon name="play" className="w-4 h-4" />
                Avvia su questo
              </button>
              {minuti > 10 && (
                <button type="button" onClick={onStartShort} className={BTN_GHOST} title="Parti con 5 minuti: il difficile è cominciare. Poi decidi se continuare.">
                  <Icon name="bolt" className="w-4 h-4" />
                  Solo 5 minuti
                </button>
              )}
            </>
          ) : seq?.doneForToday ? (
            <>
              {anticipo && (
                <button type="button" onClick={onAnticipa} className={`${BTN_SECONDARY} ${BTN_LG}`}>
                  <Icon name="arrowRight" className="w-4 h-4" />
                  Anticipa {anticipo.nome}
                </button>
              )}
              {onCloseDay && (
                <button type="button" onClick={onCloseDay} className={anticipo ? BTN_GHOST : `${BTN_PRIMARY} ${BTN_LG}`}>
                  <Icon name={dayClosed ? 'check' : 'moon'} className="w-4 h-4" />
                  {dayClosed ? 'Giornata chiusa' : 'Chiudi la giornata'}
                </button>
              )}
            </>
          ) : (
            <button type="button" onClick={onStart} className={`${BTN_PRIMARY} ${BTN_LG}`}>
              <Icon name="play" className="w-4 h-4" />
              Avvia Focus
            </button>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-500">
          {Number.isFinite(staminaCost) && (target || !seq?.doneForToday) && <span className="ds-num">−{staminaCost} Stamina</span>}
          <button type="button" onClick={onOpenDetails} className="ds-btn ds-btn-quiet ds-btn-sm !px-2" aria-expanded={detailsOpen}>
            <Icon name={detailsOpen ? 'chevronUp' : 'chevronDown'} className="w-3.5 h-3.5" />
            {detailsOpen ? 'Nascondi piano' : 'Briefing e piano'}
            <span className="ds-kbd ml-0.5">D</span>
          </button>
        </div>
      </div>

      {targetH > 0 && (
        <div className={`px-5 sm:px-6 py-3 border-t text-xs ${plan.overCapacity || inRitardo ? 'border-primary/25 bg-primary/[0.05]' : 'border-line'}`}>
          <div className="flex items-center justify-between gap-3 flex-wrap text-slate-400">
            <span className="flex items-center gap-2">
              <Icon name="clock" className="w-3.5 h-3.5 shrink-0" />
              <span>
                Oggi fatto <span className="font-semibold text-slate-100 ds-num">{formatHoursMinutes(doneH)}</span> di{' '}
                <span className="font-semibold text-slate-100 ds-num">{formatHoursMinutes(targetH)}</span> previste
                {plan.reviews?.targetCount > 0 ? ` · ripassi ${plan.reviews.done || 0}/${plan.reviews.targetCount}` : ''}
              </span>
            </span>
            {inRitardo ? (
              <span className="font-medium text-primary">piano in ritardo di {formatHoursMinutes(plan.lateHours)}</span>
            ) : plan.overCapacity ? (
              <span className="font-medium text-primary">{formatHoursMinutes(plan.deficitHours)} slittano a domani</span>
            ) : plan.loadAdjustmentPct < 0 ? (
              <span className="text-accent">capacità ridotta del {Math.abs(plan.loadAdjustmentPct)}% da K.A.R.E.N.</span>
            ) : null}
          </div>
          <div className="ds-progress mt-2">
            <span className={pct >= 100 ? 'bg-emerald-400' : 'bg-primary'} style={{ width: `${pct}%` }} />
          </div>
          <ModeBalanceBar byMode={todayMinutesByMode} />
        </div>
      )}
    </div>
  );
}

/**
 * La sessione in corso, al posto di "ADESSO" mentre il timer gira.
 */
export function SessionCard({
  timer,
  TIMER_STATUS,
  activeMateria,
  activeSfida,
  modoConsigliato,
  minutiSalvabili,
  onOpenDetails,
  detailsOpen,
  topicQueue = [],
  allMateriaNodes = [],
  liveTopicSeconds = {},
  onSwitchTopic = null
}) {
  const running = timer.status === TIMER_STATUS.FOCUS;
  const breakPaused = timer.status === TIMER_STATUS.PAUSED && timer.blockMode === 'BREAK';
  const paused = timer.status === TIMER_STATUS.PAUSED && !breakPaused;
  const onBreak = timer.status === TIMER_STATUS.BREAK || breakPaused;
  const label = breakPaused
    ? 'Pausa sospesa'
    : onBreak
    ? 'Pausa'
    : paused
    ? 'In pausa'
    : timer.awaitingDebrief && timer.status === TIMER_STATUS.IDLE
    ? 'Blocco completato'
    : timer.isOverdriveActive
    ? 'Overdrive'
    : 'Focus in corso';
  const tone = onBreak ? 'text-secondary' : paused ? 'text-accent' : 'text-primary';
  const showTopicBar = !onBreak && activeMateria && topicQueue.length >= 2 && typeof onSwitchTopic === 'function';
  const nodesById = showTopicBar ? new Map(allMateriaNodes.map((n) => [n.id, n])) : null;
  return (
    <div className="ds-card-hero flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className={`ds-eyebrow flex items-center gap-1.5 !text-current ${tone}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${onBreak ? 'bg-secondary' : paused ? 'bg-accent' : 'bg-primary'} ${running ? 'animate-pulse' : ''}`} />
            {label}
          </p>
          <h2 className="text-[22px] sm:text-[26px] font-bold text-white tracking-tight leading-tight mt-2 break-words">
            {activeSfida ? activeSfida.nome : activeMateria ? activeMateria.nome : 'Focus generico'}
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            {activeSfida && activeMateria ? activeMateria.nome : activeMateria ? 'Tutta la materia' : 'Nessuna materia collegata'}
          </p>
        </div>
        {(timer.pendingFocusMinutes > 0 || minutiSalvabili > 0) && (
          <div className="text-right shrink-0 ds-well px-3.5 py-2.5">
            <p className="text-2xl font-bold ds-num text-white leading-none">{minutiSalvabili}′</p>
            <p className="text-[11px] text-slate-500 mt-1">già fatti</p>
          </div>
        )}
      </div>
      {showTopicBar && (
        <div className="space-y-2 pt-2 border-t border-line">
          <p className="ds-eyebrow flex items-center gap-1.5">
            <Icon name="swap" className="w-3.5 h-3.5 text-secondary" />
            Cambio argomento live
          </p>
          <div className="flex flex-wrap gap-1.5">
            {topicQueue.map((id) => {
              const node = nodesById.get(id);
              if (!node) return null;
              const isActive = activeSfida?.id === id;
              const elapsed = Number(liveTopicSeconds?.[id]) || 0;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSwitchTopic(id)}
                  className={`af-topic-pill ${isActive ? 'af-topic-pill-active' : ''}`}
                >
                  {isActive && <span className={`w-1.5 h-1.5 rounded-full bg-primary shrink-0 ${running ? 'animate-pulse' : ''}`} />}
                  <span className="truncate max-w-[160px]">{node.nome}</span>
                  <span className="font-mono text-[11px] opacity-80 ds-num shrink-0">{formatTopicElapsed(elapsed)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {modoConsigliato && (
        <p className="text-sm text-slate-300 flex items-start gap-2">
          <Icon name={WORK_MODE_META[modoConsigliato].icon} className={`w-4 h-4 mt-0.5 shrink-0 ${WORK_MODE_META[modoConsigliato].color}`} />
          <span>
            <span className={`font-semibold ${WORK_MODE_META[modoConsigliato].color}`}>{WORK_MODE_META[modoConsigliato].label}</span>
            {WORK_MODE_META[modoConsigliato].hint ? ` — ${WORK_MODE_META[modoConsigliato].hint}` : ''}
          </span>
        </p>
      )}
      <div className="flex items-center gap-2.5 flex-wrap">
        <button type="button" onClick={onOpenDetails} className={BTN_GHOST}>
          <Icon name={detailsOpen ? 'chevronUp' : 'chevronDown'} className="w-4 h-4" />
          {detailsOpen ? 'Nascondi briefing e quota' : 'Briefing e quota'}
        </button>
        <span className="text-xs text-slate-500 flex items-center gap-1">
          <span className="ds-kbd">Spazio</span> pausa · <span className="ds-kbd">Esc</span> Sensory Zero
        </span>
      </div>
    </div>
  );
}
