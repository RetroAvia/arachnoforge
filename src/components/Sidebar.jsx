import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icons.jsx';
import { useOverlayLayer } from './Modal.jsx';
import { useArachnoForge, useFocusTimerContext } from '../context/ArachnoForgeContext.jsx';
import { useKarenBrain } from '../context/KarenBrainContext.jsx';
import { ROUTES, CORE_PILLARS, PILLARS, getPillarForRoute, getRouteMeta } from '../hooks/useArachnoForgeRouter.js';
import { formatInt } from '../utils/format.js';
import { formatClock } from '../utils/dateUtils.js';
import { openCommandPalette, shortcutLabel } from './CommandPalette.jsx';

/**
 * Registro compatibile di tutte le 10 rotte (usato da DocumentTitle e test V53).
 * Le chiavi restano 1..9, 0 in sincronia con CommandPalette.jsx.
 */
const NAV_ITEMS = [
  { route: ROUTES.MISSION_CONTROL, label: 'Oggi', subtitle: 'Focus & prossimo passo', icon: 'target', key: '1', group: 'core' },
  { route: ROUTES.QUADRANT_HUB, label: 'Materie · Argomenti & Risorse', subtitle: 'Argomenti, risorse & FSRS', icon: 'web', key: '2', group: 'core' },
  { route: ROUTES.PIANO, label: 'Piano · Tabella di Marcia', subtitle: 'Piano giorno per giorno', icon: 'trendUp', key: '3', group: 'core' },
  { route: ROUTES.CAMPUS, label: 'Piano · Lezioni & Appelli', subtitle: 'Orario, appelli & calendario', icon: 'calendar', key: '4', group: 'core' },
  { route: ROUTES.BOSS_FIGHT, label: 'Materie · Simulatore Esami', subtitle: 'Simulazioni a tempo', icon: 'crosshair', key: '5', group: 'core' },
  { route: ROUTES.STAR_LOG, label: 'Analisi · Storico & Bilancio', subtitle: 'Sessioni, XP & S/T/E/R', icon: 'newspaper', key: '6', group: 'core' },
  { route: ROUTES.ARMORY, label: 'Analisi · Traguardi & Suit', subtitle: 'Trofei, temi & badge', icon: 'flask', key: '7', group: 'core' },
  { route: ROUTES.MULTIVERSE_SIMULATOR, label: 'Piano · Scenari What-If', subtitle: 'Media & simulazioni', icon: 'multiverse', key: '8', group: 'core' },
  { route: ROUTES.SUIT_TELEMETRY, label: 'Analisi · Readiness & Energia', subtitle: 'Sonno & recupero', icon: 'heart', key: '9', group: 'core' },
  { route: ROUTES.CORE_CONFIG, label: 'Impostazioni', subtitle: 'Cloud, Anki, Calendar & AI', icon: 'chip', key: '0', group: 'sistema' }
];

export { NAV_ITEMS };

const SETTINGS_PILLAR = PILLARS.find((p) => p.id === 'impostazioni') || {
  id: 'impostazioni',
  label: 'Impostazioni',
  subtitle: 'Cloud, Anki, Calendar & AI',
  icon: 'chip',
  defaultRoute: ROUTES.CORE_CONFIG,
  key: '5'
};

const TRAJECTORY_META = {
  GREEN: { label: 'In linea', dot: 'bg-emerald-400', text: 'text-emerald-300' },
  YELLOW: { label: 'Attenzione', dot: 'bg-accent', text: 'text-accent' },
  RED: { label: 'Critica', dot: 'bg-primary', text: 'text-primary' }
};

const SYNC_META = {
  loading: { icon: 'cloud', label: 'Sincronizzazione…', tone: 'text-slate-400', spin: true },
  syncing: { icon: 'cloud', label: 'Salvataggio…', tone: 'text-slate-400', spin: true },
  error: { icon: 'cloudOff', label: 'Non salvato', tone: 'text-primary', blink: true },
  offline: { icon: 'wifiOff', label: 'Offline (locale)', tone: 'text-accent' },
  conflict: { icon: 'alertTriangle', label: 'Conflitto sync', tone: 'text-accent', blink: true }
};

const SYNCED_META = {
  cloud: { icon: 'cloudCheck', label: 'Cloud attivo', tone: 'text-emerald-300' },
  guest: { icon: 'user', label: 'Ospite locale', tone: 'text-slate-400' },
  sandbox: { icon: 'chip', label: 'Sandbox locale', tone: 'text-fuchsia-300' }
};

function getSyncMeta(syncStatus, storageMode) {
  if (syncStatus === 'synced') return SYNCED_META[storageMode] || SYNCED_META.cloud;
  return SYNC_META[syncStatus] || SYNC_META.loading;
}

const READINESS_META = {
  OTTIMALE: { label: 'Readiness ottimale', tone: 'text-emerald-300', dot: 'bg-emerald-400' },
  ATTENZIONE: { label: 'Readiness in attenzione', tone: 'text-accent', dot: 'bg-accent' },
  CRITICO: { label: 'Readiness critico', tone: 'text-primary', dot: 'bg-primary' }
};

/**
 * Pillola live isolata del Tactical Timer: legge `useFocusTimerContext()` qui
 * così solo questo widget ri-renderizza al tick 1 Hz, mai l'intera Sidebar.
 */
function SidebarTimerPill({ currentPage, navigate, materie, compact = false, onNavigate = null }) {
  const timer = useFocusTimerContext();
  const active =
    timer.status === 'FOCUS' || timer.status === 'BREAK' || timer.status === 'PAUSED' || timer.awaitingDebrief;
  if (!active || currentPage === ROUTES.MISSION_CONTROL) return null;

  const isBreak = timer.status === 'BREAK' || (timer.status === 'PAUSED' && timer.blockMode === 'BREAK');
  const isPaused = timer.status === 'PAUSED';
  const isDone = timer.status === 'IDLE' && timer.awaitingDebrief;
  const activeMat = (Array.isArray(materie) ? materie : []).find(
    (m) => m && m.id === (timer.activeFocusMateriaId || timer.pendingFocusMateriaId)
  );
  const activeNode =
    activeMat && Array.isArray(activeMat.sfide)
      ? activeMat.sfide.find((s) => s && s.id === (timer.activeFocusSfidaId || timer.pendingFocusSfidaId))
      : null;

  const dotClass = isDone ? 'bg-emerald-400' : isBreak ? 'bg-secondary' : isPaused ? 'bg-accent' : 'bg-primary animate-pulse';
  const borderClass = isDone
    ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200'
    : isBreak
    ? 'border-secondary/40 bg-secondary/10 text-secondary'
    : isPaused
    ? 'border-accent/40 bg-accent/10 text-accent'
    : 'border-primary/40 bg-primary/10 text-fg';

  const handleClick = () => {
    navigate(ROUTES.MISSION_CONTROL);
    if (onNavigate) onNavigate();
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 h-8 text-[11px] font-mono font-semibold ds-num shrink-0 transition-colors ${borderClass}`}
        aria-label="Torna al timer attivo"
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
        {isDone ? `${timer.pendingFocusMinutes}′` : formatClock(timer.remainingSeconds)}
      </button>
    );
  }

  const canToggleRun = timer.status === 'FOCUS' || timer.status === 'BREAK' || timer.status === 'PAUSED';
  const handleToggleRun = (e) => {
    e.stopPropagation();
    if (isPaused) timer.resume();
    else timer.pause();
  };

  return (
    <div className={`mx-3 mt-2.5 rounded-lg border flex items-center gap-1 pr-1 transition-colors ${borderClass}`}>
      <button
        type="button"
        onClick={handleClick}
        className="flex-1 min-w-0 px-2.5 py-2 flex items-center gap-2 text-left hover:brightness-110 transition-opacity"
        title="Torna al timer attivo"
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
        <span className="min-w-0 flex-1">
          <span className="block text-[10px] font-semibold uppercase tracking-[0.07em] leading-none">
            {isDone ? 'Da salvare' : isBreak ? 'Pausa' : isPaused ? 'In pausa' : 'Focus live'}
          </span>
          <span className="block text-[11.5px] text-fg-muted truncate mt-1">
            {activeNode?.nome || activeMat?.nome || 'Focus rapido'}
          </span>
        </span>
        <span className="font-mono text-xs font-semibold ds-num shrink-0">
          {isDone ? `${timer.pendingFocusMinutes}′` : formatClock(timer.remainingSeconds)}
        </span>
      </button>
      {canToggleRun && (
        <button
          type="button"
          onClick={handleToggleRun}
          className="w-7 h-7 rounded-md flex items-center justify-center shrink-0 text-fg-muted hover:text-fg hover:bg-white/[0.06] transition-colors"
          aria-label={isPaused ? 'Riprendi timer' : 'Metti in pausa timer'}
          title={isPaused ? 'Riprendi' : 'Pausa'}
        >
          <Icon name={isPaused ? 'play' : 'pause'} className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

/**
 * V60 — Card Momentum & Livello ultra-essenziale (zero Stamina punitiva,
 * zero Token, zero Carnage nella navigazione principale).
 */
function MomentumCard({ profile, derived }) {
  const xpPct = Math.max(0, Math.min(100, derived.xpPct ?? 0));
  const streakDays = derived.streak ? derived.streak.streak : profile.streak || 0;
  const activeToday = Boolean(derived.streak?.validaOggi);
  const atRisk = Boolean(derived.streak?.aRischio);

  return (
    <div className="mx-3 rounded-[10px] border border-line bg-surface/80 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center justify-center rounded-md bg-secondary/15 border border-secondary/25 px-1.5 py-0.5 text-[11px] font-mono font-semibold text-secondary ds-num shrink-0">
            Lv {profile.level}
          </span>
          <span className="text-[12px] font-medium text-fg-muted truncate">
            {derived.rankTitle || 'In percorso'}
          </span>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-mono font-semibold ds-num shrink-0 border ${
            atRisk
              ? 'border-accent/40 bg-accent/10 text-accent'
              : activeToday
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-line bg-panel text-fg-muted'
          }`}
          title="Momentum: giorni consecutivi di ritmo attivo"
        >
          <Icon name="flame" className="w-3 h-3" />
          {streakDays}
        </span>
      </div>

      <div className="mt-2.5">
        <div
          className="h-1.5 rounded-full bg-[var(--af-track)] overflow-hidden"
          role="progressbar"
          aria-valuenow={xpPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Avanzamento del livello"
        >
          <span
            className="block h-full rounded-full bg-secondary transition-[width] duration-500"
            style={{ width: `${xpPct}%` }}
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[10.5px] font-mono text-fg-subtle ds-num">
          <span>
            {formatInt(profile.currentXp)} / {formatInt(derived.xpNeeded)} XP
          </span>
          <span>{xpPct}%</span>
        </div>
      </div>
    </div>
  );
}

const DOCKED_QUERY = '(min-width: 1024px)';

function useDocked() {
  const [docked, setDocked] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(DOCKED_QUERY).matches
      : true
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(DOCKED_QUERY);
    const update = () => setDocked(mq.matches);
    update();
    if (mq.addEventListener) mq.addEventListener('change', update);
    else mq.addListener(update);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', update);
      else mq.removeListener(update);
    };
  }, []);
  return docked;
}

export default function Sidebar({ currentPage, navigate }) {
  const { state, actions, derived, sensoryZero, syncStatus, storageMode } = useArachnoForge();
  const karen = useKarenBrain();
  const [mobileOpen, setMobileOpen] = useState(false);
  const docked = useDocked();
  const isPaperTheme = state.settings?.suit === 'paper';
  const asideRef = useRef(null);
  const closeBtnRef = useRef(null);

  const toggleDayNightTheme = () => {
    if (isPaperTheme) {
      let lastDark = 'classic';
      try {
        const saved = localStorage.getItem('af_last_dark_suit');
        if (saved && saved !== 'paper') lastDark = saved;
      } catch {
        /* storage non disponibile */
      }
      actions.updateSettings({ suit: lastDark });
    } else {
      try {
        if (state.settings?.suit) localStorage.setItem('af_last_dark_suit', state.settings.suit);
      } catch {
        /* storage non disponibile */
      }
      actions.updateSettings({ suit: 'paper' });
    }
  };

  useEffect(() => {
    if (docked) setMobileOpen(false);
  }, [docked]);

  useOverlayLayer({
    open: !docked && mobileOpen,
    onClose: () => setMobileOpen(false),
    panelRef: asideRef,
    initialFocusRef: closeBtnRef,
    priority: 15
  });

  if (sensoryZero) return null;

  const { profile } = state;
  const syncMeta = getSyncMeta(syncStatus, storageMode);
  const readinessMeta = READINESS_META[karen.readinessBand] || READINESS_META.OTTIMALE;
  const showReadiness = karen.hasSession && !karen.loading;
  const trajectory = TRAJECTORY_META[derived.trajectory] || TRAJECTORY_META.GREEN;
  const campus = derived.campus;
  const reviewsDue = derived.upcomingReviews.length;
  const lezioniInCoda = campus?.lezioniInCoda || 0;

  const pillarBadges = {
    materie: reviewsDue,
    piano: lezioniInCoda
  };

  const activePillar = getPillarForRoute(currentPage);
  const routeMeta = getRouteMeta(currentPage);

  const handleNavigate = (route) => {
    navigate(route);
    setMobileOpen(false);
  };

  const settingsActive = activePillar.id === SETTINGS_PILLAR.id;

  return (
    <>
      {/* Header superiore mobile / iPad Split View */}
      <header className="lg:hidden fixed top-0 inset-x-0 z-40 h-14 px-3.5 flex items-center justify-between gap-2 bg-app/95 backdrop-blur-xl border-b border-line">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="w-9 h-9 -ml-1 flex items-center justify-center rounded-lg text-fg-muted hover:text-fg hover:bg-white/[0.06] transition-colors shrink-0"
            aria-label="Apri menu"
          >
            <Icon name="menu" className="w-5 h-5" />
          </button>
          <div className="w-6 h-6 rounded-md bg-[rgb(var(--af-attack-solid-rgb))] flex items-center justify-center text-white shrink-0">
            <Icon name="web" className="w-3.5 h-3.5" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <p className="text-[13.5px] font-semibold text-fg truncate leading-tight">
              {routeMeta.subTab ? routeMeta.subTab.label : activePillar.label}
            </p>
            <p className="text-[10.5px] text-fg-subtle truncate leading-none mt-0.5">
              {activePillar.label}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <SidebarTimerPill currentPage={currentPage} navigate={navigate} materie={state.materie} compact />
          <span
            className={`w-2 h-2 rounded-full ${trajectory.dot}`}
            title={`Traiettoria: ${trajectory.label}`}
            aria-label={`Traiettoria: ${trajectory.label}`}
          />
          <button
            type="button"
            onClick={toggleDayNightTheme}
            className="w-8 h-8 flex items-center justify-center rounded-lg border border-line bg-panel text-fg-muted hover:text-fg hover:border-line-strong transition-colors"
            title={isPaperTheme ? 'Passa a Obsidian (scuro)' : 'Passa a Paper Lab (chiaro)'}
            aria-label={isPaperTheme ? 'Passa a Obsidian (scuro)' : 'Passa a Paper Lab (chiaro)'}
          >
            <Icon name={isPaperTheme ? 'moon' : 'sun'} className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => openCommandPalette()}
            className="w-8 h-8 flex items-center justify-center rounded-lg border border-line bg-panel text-fg-muted hover:text-fg hover:border-line-strong transition-colors"
            aria-label="Cerca o vai a"
          >
            <Icon name="search" className="w-4 h-4" />
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/60 backdrop-blur-[2px] z-40"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        ref={asideRef}
        className={`fixed lg:sticky top-0 left-0 h-[100dvh] w-[248px] shrink-0 z-50 bg-app lg:bg-[rgb(var(--af-bg-rgb)/0.92)] border-r border-line flex flex-col transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0`}
        aria-label="Navigazione principale"
        inert={!docked && !mobileOpen ? '' : undefined}
        aria-hidden={!docked && !mobileOpen ? true : undefined}
      >
        {/* 1. Marchio */}
        <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3">
          <button
            type="button"
            onClick={() => handleNavigate(ROUTES.MISSION_CONTROL)}
            className="flex items-center gap-2.5 min-w-0 text-left group"
          >
            <div className="w-7 h-7 rounded-lg bg-[rgb(var(--af-attack-solid-rgb))] flex items-center justify-center text-white shrink-0">
              <Icon name="web" className="w-4 h-4" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-[14px] font-semibold tracking-tight text-fg leading-none">ArachnoForge</p>
                <span className="rounded px-1 py-[1px] text-[9.5px] font-mono font-semibold text-fg-subtle border border-line leading-none">
                  V60
                </span>
              </div>
              <p className="text-[10.5px] text-fg-subtle mt-1 leading-none truncate">Focus OS</p>
            </div>
          </button>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden ds-icon-btn"
            aria-label="Chiudi menu"
          >
            <Icon name="close" className="w-4 h-4" />
          </button>
        </div>

        {/* Ricerca rapida / Command Palette */}
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              openCommandPalette();
            }}
            className="w-full flex items-center gap-2 rounded-lg border border-line bg-surface hover:bg-panel hover:border-line-strong px-2.5 py-1.5 text-left text-[12.5px] text-fg-muted transition-colors"
          >
            <Icon name="search" className="w-3.5 h-3.5 text-fg-subtle shrink-0" />
            <span className="flex-1 truncate">Cerca o comando…</span>
            <span className="ds-kbd !h-5 !text-[10px]">{shortcutLabel('K')}</span>
          </button>
        </div>

        {/* 2. Momentum & Livello */}
        <MomentumCard profile={profile} derived={derived} />

        {/* Pillola live del timer */}
        <SidebarTimerPill
          currentPage={currentPage}
          navigate={navigate}
          materie={state.materie}
          onNavigate={() => setMobileOpen(false)}
        />

        {/* 3. I 4 Pilastri Core */}
        <nav className="flex-1 min-h-0 overflow-y-auto af-scroll px-3 pt-4 pb-2" aria-label="Pilastri principali">
          <p className="ds-eyebrow px-2.5 mb-2">Studio</p>
          <ul className="space-y-1">
            {CORE_PILLARS.map((pillar) => {
              const active = activePillar.id === pillar.id;
              const badgeCount = Number(pillarBadges[pillar.id]) || 0;
              return (
                <li key={pillar.id}>
                  <button
                    type="button"
                    onClick={() => handleNavigate(pillar.defaultRoute)}
                    aria-current={active ? 'page' : undefined}
                    title={`${pillar.label}`}
                    className={`group relative w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'af-nav-item-active'
                        : 'text-fg-muted hover:text-fg hover:bg-white/[0.04]'
                    }`}
                  >
                    {active && (
                      <span
                        className="absolute left-0 top-2 bottom-2 w-[2px] rounded-full bg-primary"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      name={pillar.icon}
                      className={`w-[17px] h-[17px] shrink-0 ${active ? 'text-primary' : 'text-fg-subtle group-hover:text-fg'}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-medium truncate leading-tight">{pillar.label}</span>
                      <span className={`block text-[11px] truncate leading-tight mt-0.5 ${active ? 'text-fg-muted' : 'text-fg-subtle'}`}>
                        {pillar.subtitle}
                      </span>
                    </span>
                    {badgeCount > 0 && (
                      <span
                        className="ml-auto shrink-0 min-w-[1.25rem] h-5 px-1.5 rounded-full bg-secondary/15 text-secondary text-[10.5px] font-semibold flex items-center justify-center ds-num"
                        title={pillar.id === 'materie' ? 'Ripassi in scadenza' : 'Lezioni da sistemare'}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* 4. Footer ancorato: Impostazioni + Stato Sistema */}
        <div className="border-t border-line p-3 space-y-2.5">
          <button
            type="button"
            onClick={() => handleNavigate(SETTINGS_PILLAR.defaultRoute)}
            aria-current={settingsActive ? 'page' : undefined}
            className={`group relative w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
              settingsActive
                ? 'af-nav-item-active'
                : 'text-fg-muted hover:text-fg hover:bg-white/[0.04]'
            }`}
          >
            {settingsActive && (
              <span
                className="absolute left-0 top-2 bottom-2 w-[2px] rounded-full bg-primary"
                aria-hidden="true"
              />
            )}
            <Icon
              name={SETTINGS_PILLAR.icon}
              className={`w-[16px] h-[16px] shrink-0 ${settingsActive ? 'text-primary' : 'text-fg-subtle group-hover:text-fg'}`}
            />
            <span className="min-w-0 flex-1 text-[13px] font-medium truncate">{SETTINGS_PILLAR.label}</span>
          </button>

          <div className="px-2 space-y-1.5 text-[11.5px]">
            <div className="flex items-center justify-between gap-2">
              <div className={`flex items-center gap-1.5 min-w-0 ${syncMeta.tone} ${syncMeta.blink ? 'af-sync-error' : ''}`}>
                <Icon name={syncMeta.icon} className={`w-3.5 h-3.5 shrink-0 ${syncMeta.spin ? 'af-cloud-syncing' : ''}`} />
                <span className="truncate">{syncMeta.label}</span>
              </div>
              <button
                type="button"
                onClick={toggleDayNightTheme}
                className="ds-icon-btn !w-7 !h-7 shrink-0"
                title={isPaperTheme ? 'Passa a Obsidian (scuro)' : 'Passa a Paper Lab (chiaro)'}
                aria-label={isPaperTheme ? 'Passa a Obsidian (scuro)' : 'Passa a Paper Lab (chiaro)'}
              >
                <Icon name={isPaperTheme ? 'moon' : 'sun'} className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 text-fg-subtle">
              <span className={`flex items-center gap-1.5 shrink-0 ${trajectory.text}`} title="Traiettoria piano esami (30 gg)">
                <span className={`w-1.5 h-1.5 rounded-full ${trajectory.dot}`} />
                {trajectory.label}
              </span>
              {showReadiness && (
                <span
                  className={`flex items-center gap-1.5 truncate ${karen.briefing && karen.readinessKnown ? readinessMeta.tone : 'text-fg-subtle'}`}
                  title={
                    !karen.briefing
                      ? 'Readiness da calcolare oggi'
                      : karen.readinessKnown
                      ? readinessMeta.label
                      : 'Readiness non misurata'
                  }
                >
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${karen.briefing && karen.readinessKnown ? readinessMeta.dot : 'bg-slate-600'}`} />
                  <span className="truncate">
                    {!karen.briefing ? 'N/D' : karen.readinessKnown ? karen.readinessBand.toLowerCase() : '—'}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Bottom Nav Mobile (< 768px) — 4 pilastri touch-friendly */}
      <nav className="af-bottom-nav" aria-label="Navigazione rapida mobile">
        {CORE_PILLARS.map((pillar) => {
          const active = activePillar.id === pillar.id;
          const badgeCount = Number(pillarBadges[pillar.id]) || 0;
          return (
            <button
              key={pillar.id}
              type="button"
              onClick={() => handleNavigate(pillar.defaultRoute)}
              aria-current={active ? 'page' : undefined}
              className="af-bottom-nav-item"
            >
              <span className="relative">
                <Icon
                  name={pillar.icon}
                  className={`w-[19px] h-[19px] ${active ? 'text-primary' : 'text-fg-subtle'}`}
                />
                {badgeCount > 0 && (
                  <span
                    className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-secondary"
                    aria-hidden="true"
                  />
                )}
              </span>
              <span className="truncate max-w-full">{pillar.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
