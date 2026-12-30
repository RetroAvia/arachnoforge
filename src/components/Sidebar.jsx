import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './Icons.jsx';
import { useOverlayLayer } from './Modal.jsx';
import { useArachnoForge, useFocusTimerContext } from '../context/ArachnoForgeContext.jsx';
import { useKarenBrain } from '../context/KarenBrainContext.jsx';
import { ROUTES } from '../hooks/useArachnoForgeRouter.js';
import { SCHEMA_VERSION } from '../data/defaultSchema.js';
import { APP_VERSION } from '../utils/appVersion.js';
import { formatInt } from '../utils/format.js';
import { formatClock } from '../utils/dateUtils.js';
import { openCommandPalette, shortcutLabel } from './CommandPalette.jsx';

/**
 * V41 — Sidebar "premium": tre blocchi con un compito ciascuno.
 *  1. Marchio + ricerca rapida (Ctrl K).
 *  2. Il profilo di gioco, sempre in vista: livello, rango, XP, streak,
 *     Stamina, Tech Token e scudi — la gamification resta in primo piano.
 *  3. La navigazione, una riga per voce, con i contatori che contano.
 * In fondo lo stato del sistema (Cloud, fase di studio, traiettoria) in
 * una sola riga compatta, invece di quattro chip impilati sotto al logo.
 */
const NAV_ITEMS = [
  { route: ROUTES.MISSION_CONTROL, label: 'Stark-Web Terminal', subtitle: 'Focus & Quota di oggi', icon: 'terminal', key: '1', group: 'studio' },
  { route: ROUTES.QUADRANT_HUB, label: 'The Web-Matrix', subtitle: 'Materie, appunti & FSRS', icon: 'web', key: '2', group: 'studio' },
  // V42 — il piano della sessione, giorno per giorno.
  { route: ROUTES.PIANO, label: 'Web-Swing Route', subtitle: 'Tabella di marcia', icon: 'trendUp', key: '3', group: 'studio' },
  { route: ROUTES.CAMPUS, label: 'Empire State University', subtitle: 'Lezioni, appelli & calendario', icon: 'calendar', key: '4', group: 'studio' },
  { route: ROUTES.BOSS_FIGHT, label: 'Sinister Six Simulator', subtitle: 'Simulazione esame a tempo', icon: 'crosshair', key: '5', group: 'esame' },
  { route: ROUTES.STAR_LOG, label: 'Daily Bugle Archives', subtitle: 'Storico sessioni & XP', icon: 'newspaper', key: '6', group: 'esame' },
  { route: ROUTES.ARMORY, label: 'Suit Lab & Trophies', subtitle: 'Traguardi & badge', icon: 'flask', key: '7', group: 'esame' },
  { route: ROUTES.MULTIVERSE_SIMULATOR, label: 'Multiverse Simulator', subtitle: 'Proiezioni & what-if', icon: 'multiverse', key: '8', group: 'esame' },
  { route: ROUTES.SUIT_TELEMETRY, label: 'Suit Telemetry', subtitle: 'Sonno, recupero & readiness', icon: 'heart', key: '9', group: 'sistema' },
  { route: ROUTES.CORE_CONFIG, label: 'Karen OS Settings', subtitle: 'Cloud, backup & Gemini AI', icon: 'chip', key: '0', group: 'sistema' }
];

const NAV_GROUPS = [
  { id: 'studio', label: 'Studio & Piano' },
  { id: 'esame', label: 'Esame & Analisi' },
  { id: 'sistema', label: 'Sistema' }
];

export { NAV_ITEMS };

const TRAJECTORY_META = {
  GREEN: { label: 'In linea', dot: 'bg-emerald-400', text: 'text-emerald-300' },
  YELLOW: { label: 'Attenzione', dot: 'bg-accent', text: 'text-accent' },
  RED: { label: 'Critica', dot: 'bg-primary', text: 'text-primary' }
};

const SYNC_META = {
  loading: { icon: 'cloud', label: 'Sincronizzazione…', tone: 'text-slate-400', spin: true },
  syncing: { icon: 'cloud', label: 'Salvataggio…', tone: 'text-slate-400', spin: true },
  error: { icon: 'cloudOff', label: 'Non salvato — nuovo tentativo a breve', tone: 'text-primary', blink: true },
  offline: { icon: 'wifiOff', label: 'Offline — salvato su questo dispositivo', tone: 'text-accent' },
  conflict: { icon: 'alertTriangle', label: 'Conflitto da risolvere', tone: 'text-accent', blink: true }
};
const SYNCED_META = {
  cloud: { icon: 'cloudCheck', label: 'Sincronizzato col Nexus', tone: 'text-emerald-300' },
  guest: { icon: 'user', label: 'Modalità Ospite · solo locale', tone: 'text-slate-400' },
  sandbox: { icon: 'chip', label: 'Sandbox Admin · solo locale', tone: 'text-fuchsia-300' }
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
 * V50 — Pillola live isolata del Tactical Timer nella Sidebar (e nell'header mobile):
 * legge `useFocusTimerContext()` qui dentro così solo questo piccolo componente
 * ri-renderizza al tick 1 Hz, mai l'intera Sidebar.
 */
function SidebarTimerPill({ currentPage, navigate, materie, compact = false, onNavigate = null }) {
  const timer = useFocusTimerContext();
  const active =
    timer.status === 'FOCUS' || timer.status === 'BREAK' || timer.status === 'PAUSED' || timer.awaitingDebrief;
  if (!active || currentPage === ROUTES.MISSION_CONTROL) return null;

  const isBreak = timer.status === 'BREAK' || (timer.status === 'PAUSED' && timer.blockMode === 'BREAK');
  const isPaused = timer.status === 'PAUSED';
  const isDone = timer.status === 'IDLE' && timer.awaitingDebrief;
  const activeMat = (Array.isArray(materie) ? materie : []).find((m) => m && m.id === (timer.activeFocusMateriaId || timer.pendingFocusMateriaId));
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
    : 'border-primary/45 bg-primary/10 text-slate-100';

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
        aria-label="Torna al Tactical Timer"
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
    <div
      className={`mx-3 mt-2 w-[calc(100%-1.5rem)] rounded-xl border flex items-center gap-1.5 pr-1.5 transition-all ${borderClass}`}
    >
      <button
        type="button"
        onClick={handleClick}
        className="flex-1 min-w-0 px-3 py-2 flex items-center gap-2.5 text-left hover:brightness-110 transition-opacity"
        title="Torna al Tactical Timer"
      >
        <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.08em] leading-none">
            {isDone ? 'Da salvare' : isBreak ? 'Pausa' : isPaused ? 'In pausa' : timer.isOverdriveActive ? 'Overdrive' : 'Focus live'}
          </span>
          <span className="block text-xs text-slate-300 truncate mt-1">
            {activeNode?.nome || activeMat?.nome || 'Focus generico'}
          </span>
        </span>
        <span className="font-mono text-sm font-bold ds-num shrink-0">
          {isDone ? `${timer.pendingFocusMinutes}′` : formatClock(timer.remainingSeconds)}
        </span>
      </button>
      {canToggleRun && (
        <button
          type="button"
          onClick={handleToggleRun}
          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-slate-200 hover:bg-white/10 transition-colors"
          aria-label={isPaused ? 'Riprendi timer' : 'Metti in pausa timer'}
          title={isPaused ? 'Riprendi' : 'Pausa'}
        >
          <Icon name={isPaused ? 'play' : 'pause'} className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

function ProfileCard({ profile, derived }) {
  const rankMeta = derived.rankMeta || { textClass: 'text-slate-300' };
  const xpPct = derived.xpPct ?? 0;
  const initial = (profile.username || 'C').trim().charAt(0).toUpperCase() || 'C';
  const stamina = Math.max(0, Math.min(100, Math.round(Number(profile.stamina) || 0)));
  const staminaTone = stamina < 20 ? 'bg-primary' : stamina < 50 ? 'bg-accent' : 'bg-secondary';
  // Anello del livello attorno all'iniziale: la percentuale di XP del
  // livello corrente, in un colpo d'occhio.
  const ring = `conic-gradient(rgb(var(--af-refuel-rgb)) ${xpPct * 3.6}deg, var(--af-track) 0deg)`;
  return (
    <div className="mx-3 rounded-xl border border-line bg-panel/75 p-3.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]">
      <div className="flex items-center gap-3">
        <div className="relative w-11 h-11 shrink-0 rounded-full p-[2px]" style={{ background: ring }} aria-hidden="true">
          <div className="w-full h-full rounded-full bg-panel-2 flex items-center justify-center text-[15px] font-bold text-white">
            {initial}
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-white truncate">{profile.username || 'Cadetto'}</p>
            <span className="shrink-0 rounded-md bg-secondary/15 border border-secondary/25 px-1.5 py-0.5 text-[11px] font-bold text-secondary ds-num">
              Lv {profile.level}
            </span>
          </div>
          <p className={`text-xs font-semibold truncate mt-0.5 ${rankMeta.textClass}`}>{derived.rankTitle}</p>
        </div>
      </div>

      <div className="mt-3">
        <div className="ds-progress" role="progressbar" aria-valuenow={xpPct} aria-valuemin={0} aria-valuemax={100} aria-label="Avanzamento del livello">
          <span className="bg-secondary" style={{ width: `${xpPct}%` }} />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 ds-num">
          <span>
            {formatInt(profile.currentXp)} / {formatInt(derived.xpNeeded)} XP
          </span>
          <span>{xpPct}%</span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <div
          className={`rounded-lg bg-surface border px-2 py-1.5 ${derived.streak?.aRischio ? 'border-accent/50' : 'border-line'}`}
          title={
            derived.streak
              ? `Serie di studio: giorni con almeno 25 minuti di Focus. ${derived.streak.validaOggi ? 'Oggi conta già.' : `Oggi mancano ${derived.streak.minutiMancanti} minuti.`} Riposi liberi questa settimana: ${derived.streak.riposiRimasti}/${derived.streak.riposiSettimana}.`
              : 'Serie di studio'
          }
        >
          <p className="flex items-center gap-1 text-[13px] font-bold text-accent ds-num">
            <Icon name="flame" className="w-3.5 h-3.5" />
            {derived.streak ? derived.streak.streak : profile.streak}
            {derived.streak?.validaOggi && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 ml-0.5" aria-hidden="true" />}
          </p>
          <p className="text-[10px] text-slate-500 leading-tight">serie</p>
        </div>
        <div className="rounded-lg bg-surface border border-line px-2 py-1.5" title="Tech Token: si spendono nello Skill Tree della Suit Lab">
          <p className="flex items-center gap-1 text-[13px] font-bold text-amber-200 ds-num">
            <Icon name="chip" className="w-3.5 h-3.5" />
            {profile.techTokens || 0}
          </p>
          <p className="text-[10px] text-slate-500 leading-tight">token</p>
        </div>
        <div className="rounded-lg bg-surface border border-line px-2 py-1.5" title="Stamina mentale: sotto il 20% gli XP vengono dimezzati">
          <p className="flex items-center gap-1 text-[13px] font-bold text-slate-100 ds-num">
            <Icon name="drop" className="w-3.5 h-3.5 text-secondary" />
            {stamina}%
          </p>
          <div className="mt-1 h-1 rounded-full bg-[var(--af-track)] overflow-hidden">
            <div className={`h-full rounded-full ${staminaTone}`} style={{ width: `${stamina}%` }} />
          </div>
        </div>
      </div>

      {profile.streakShields > 0 && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-cyan-300/90" title="Gli scudi coprono i giorni saltati oltre i riposi della settimana, senza spezzare la serie.">
          <Icon name="shield" className="w-3.5 h-3.5" />
          {profile.streakShields === 1 ? '1 Streak Shield pronto' : `${profile.streakShields} Streak Shield pronti`}
        </p>
      )}
    </div>
  );
}

/**
 * V41 — La barra laterale resta fissa solo da 1024 px in su. Prima si
 * agganciava già a 768: su tablet e finestre strette del PC i suoi 272 px
 * lasciavano al contenuto meno spazio che su un telefono, e le pagine
 * pensate per "schermo largo" si schiacciavano. Sotto i 1024 px è un
 * pannello che si apre dal pulsante in alto a sinistra.
 */
const DOCKED_QUERY = '(min-width: 1024px)';

function useDocked() {
  const [docked, setDocked] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(DOCKED_QUERY).matches : true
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

  // Allargando la finestra il pannello aperto diventa la barra fissa.
  useEffect(() => {
    if (docked) setMobileOpen(false);
  }, [docked]);

  // Pila modale condivisa: scroll-lock, focus trap WAI-ARIA ed Esc su mobile.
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

  const handleNavigate = (route) => {
    navigate(route);
    setMobileOpen(false);
  };

  const activeItem = NAV_ITEMS.find((x) => x.route === currentPage) || NAV_ITEMS[0];

  return (
    <>
      {/* Barra superiore mobile fissa: evita che l'hamburger si sovrapponga alle card */}
      <header className="lg:hidden fixed top-0 inset-x-0 z-40 h-14 px-3.5 flex items-center justify-between gap-2 bg-app/95 backdrop-blur-xl border-b border-line">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="w-10 h-10 -ml-1 flex items-center justify-center rounded-xl text-slate-200 hover:bg-white/[0.06] transition-colors shrink-0"
            aria-label="Apri menu"
          >
            <Icon name="menu" className="w-5 h-5" />
          </button>
          <div className="w-6 h-6 rounded-md bg-[rgb(var(--af-attack-solid-rgb))] flex items-center justify-center text-white shrink-0">
            <Icon name="web" className="w-3.5 h-3.5" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate leading-tight">{activeItem.label}</p>
            <p className="text-[10px] text-slate-400 truncate leading-none">{activeItem.subtitle}</p>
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
            className="w-9 h-9 flex items-center justify-center rounded-lg border border-line bg-panel/70 text-slate-300 hover:text-white hover:border-line-strong transition-colors"
            title={isPaperTheme ? 'Passa a tema scuro' : 'Passa a Paper Lab (chiaro)'}
            aria-label={isPaperTheme ? 'Passa a tema scuro' : 'Passa a Paper Lab (chiaro)'}
          >
            <Icon name={isPaperTheme ? 'moon' : 'sun'} className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => openCommandPalette()}
            className="w-9 h-9 flex items-center justify-center rounded-lg border border-line bg-panel/70 text-slate-300 hover:text-white hover:border-line-strong transition-colors"
            aria-label="Cerca o vai a"
          >
            <Icon name="search" className="w-4 h-4" />
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 bg-black/60 backdrop-blur-[2px] z-40" onClick={() => setMobileOpen(false)} />
      )}

      <aside
        ref={asideRef}
        className={`fixed lg:sticky top-0 left-0 h-[100dvh] w-[272px] shrink-0 z-50 bg-app/95 lg:bg-[rgb(var(--af-bg-rgb)/0.6)] backdrop-blur-xl border-r border-line flex flex-col transition-transform duration-300 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0`}
        aria-label="Navigazione principale"
        // Chiuso fuori schermo: non raggiungibile col Tab né dai lettori di schermo.
        inert={!docked && !mobileOpen ? '' : undefined}
        aria-hidden={!docked && !mobileOpen ? true : undefined}
      >
        {/* 1. Marchio */}
        <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[rgb(var(--af-attack-solid-rgb))] flex items-center justify-center text-white shadow-primary-glow shrink-0">
              <Icon name="web" className="w-[18px] h-[18px]" strokeWidth={1.9} />
            </div>
            <div className="min-w-0">
              <p className="text-[15px] font-bold tracking-tight text-white leading-none">ArachnoForge</p>
              <p className="text-[11px] text-slate-500 mt-1 leading-none">K.A.R.E.N. OS · v{APP_VERSION || SCHEMA_VERSION}</p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden ds-icon-btn"
            aria-label="Chiudi menu"
          >
            <Icon name="close" className="w-5 h-5" />
          </button>
        </div>

        {/* Ricerca rapida / palette comandi + Formulario KaTeX */}
        <div className="px-3 pb-2.5 space-y-1.5">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              openCommandPalette();
            }}
            className="w-full flex items-center gap-2.5 rounded-lg border border-line bg-panel/60 hover:bg-panel-2 hover:border-line-strong px-3 py-2 text-left text-[13px] text-slate-400 transition-colors"
          >
            <Icon name="search" className="w-4 h-4" />
            <span className="flex-1 truncate">Cerca o vai a…</span>
            <span className="ds-kbd">{shortcutLabel('K')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              window.dispatchEvent(new CustomEvent('af:open-formulary'));
            }}
            className="w-full flex items-center gap-2.5 rounded-lg border border-line bg-panel/40 hover:bg-panel-2 hover:border-secondary/40 px-3 py-1.5 text-left text-xs text-slate-300 transition-colors"
          >
            <Icon name="book" className="w-3.5 h-3.5 text-secondary" />
            <span className="flex-1 truncate">Formulario KaTeX</span>
          </button>
        </div>

        {/* 2. Profilo di gioco */}
        <ProfileCard profile={profile} derived={derived} />

        {/* V50 — Pillola live isolata del Tactical Timer quando sei su altre pagine */}
        <SidebarTimerPill
          currentPage={currentPage}
          navigate={navigate}
          materie={state.materie}
          onNavigate={() => setMobileOpen(false)}
        />

        {derived.isMaxCarnageActive && (
          <div className="af-carnage-pulse mx-3 mt-2 flex items-center gap-2 rounded-lg border border-primary/50 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary">
            <Icon name="skull" className="w-4 h-4" />
            Maximum Carnage attivo · XP ×2
          </div>
        )}
        {!derived.isMaxCarnageActive && derived.carnageCharges > 0 && (
          <button
            type="button"
            onClick={() => handleNavigate(ROUTES.MISSION_CONTROL)}
            className="mx-3 mt-2 w-[calc(100%-1.5rem)] flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/[0.06] px-3 py-2 text-xs font-semibold text-primary/90 hover:bg-primary/10 text-left"
            title="Una carica di Maximum Carnage: attivala da Mission Control quando hai davanti un blocco serio"
          >
            <Icon name="skull" className="w-4 h-4" />
            Carica del simbionte pronta
          </button>
        )}

        {/* 3. Navigazione raggruppata */}
        <nav className="flex-1 min-h-0 overflow-y-auto af-scroll px-3 pt-2.5 pb-2 space-y-2.5" aria-label="Sezioni">
          {NAV_GROUPS.map((grp) => {
            const items = NAV_ITEMS.filter((it) => it.group === grp.id);
            return (
              <div key={grp.id}>
                <p className="ds-eyebrow px-2.5 mb-1">{grp.label}</p>
                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const active = currentPage === item.route;
                    let counter = null;
                    if (item.route === ROUTES.CAMPUS && campus?.lezioniInCoda > 0) {
                      counter = (
                        <span
                          className="ml-auto shrink-0 min-w-[1.25rem] h-5 px-1.5 rounded-md bg-accent/15 text-accent text-[11px] font-bold flex items-center justify-center ds-num"
                          aria-label={campus.lezioniInCoda === 1 ? '1 lezione da sistemare' : `${campus.lezioniInCoda} lezioni da sistemare`}
                          title="Lezioni da sistemare"
                        >
                          {campus.lezioniInCoda}
                        </span>
                      );
                    } else if (item.route === ROUTES.QUADRANT_HUB && reviewsDue > 0) {
                      counter = (
                        <span
                          className="ml-auto shrink-0 min-w-[1.25rem] h-5 px-1.5 rounded-md bg-secondary/15 text-secondary text-[11px] font-bold flex items-center justify-center ds-num"
                          aria-label={reviewsDue === 1 ? '1 ripasso Spider-Sense in scadenza' : `${reviewsDue} ripassi Spider-Sense in scadenza`}
                          title="Ripassi Spider-Sense in scadenza"
                        >
                          {reviewsDue}
                        </span>
                      );
                    }
                    return (
                      <li key={item.route}>
                        <button
                          type="button"
                          onClick={() => handleNavigate(item.route)}
                          aria-current={active ? 'page' : undefined}
                          title={`${item.label} (Alt+${item.key})`}
                          className={`group relative w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-all ${
                            active
                              ? 'af-nav-item-active'
                              : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                          }`}
                        >
                          {active && (
                            <span
                              className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-primary shadow-[0_0_10px_rgb(var(--af-attack-rgb)/0.65)]"
                              aria-hidden="true"
                            />
                          )}
                          <Icon
                            name={item.icon}
                            className={`w-[17px] h-[17px] shrink-0 ${active ? 'text-primary' : 'text-slate-500 group-hover:text-slate-300'}`}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13.5px] font-medium truncate leading-tight">{item.label}</span>
                            <span className={`block text-[10.5px] truncate leading-tight ${active ? 'text-slate-300/80' : 'text-slate-500'}`}>
                              {item.subtitle}
                            </span>
                          </span>
                          {counter}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        {/* Stato del sistema */}
        <div className="border-t border-line px-4 py-3 space-y-1.5 text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <div className={`flex items-center gap-2 min-w-0 ${syncMeta.tone} ${syncMeta.blink ? 'af-sync-error' : ''}`}>
              <Icon name={syncMeta.icon} className={`w-4 h-4 shrink-0 ${syncMeta.spin ? 'af-cloud-syncing' : ''}`} />
              <span className="truncate">{syncMeta.label}</span>
            </div>
            <button
              type="button"
              onClick={toggleDayNightTheme}
              className="ds-icon-btn !w-7 !h-7 shrink-0"
              title={isPaperTheme ? 'Passa a tema scuro' : 'Passa a Paper Lab (chiaro)'}
              aria-label={isPaperTheme ? 'Passa a tema scuro' : 'Passa a Paper Lab (chiaro)'}
            >
              <Icon name={isPaperTheme ? 'moon' : 'sun'} className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 text-slate-500">
            {campus && (
              <span className="flex items-center gap-1.5 min-w-0">
                <Icon name={campus.fase === 'LEZIONI' ? 'calendar' : 'target'} className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {campus.fase === 'LEZIONI' ? `Lezioni${campus.settimana ? ` · sett. ${campus.settimana}` : ''}` : 'Sessione d’esame'}
                  {!campus.automatica && ' (manuale)'}
                </span>
              </span>
            )}
            <span className={`flex items-center gap-1.5 shrink-0 ${trajectory.text}`} title="Traiettoria degli esami dei prossimi 30 giorni, dal piano globale">
              <span className={`w-1.5 h-1.5 rounded-full ${trajectory.dot}`} />
              {trajectory.label}
            </span>
          </div>
          {/* V41 — senza la diagnostica di oggi il Readiness non è
              "ottimale": è da calcolare (prima si vedeva il valore di
              default come se fosse misurato). */}
          {showReadiness && (
            <div className={`flex items-center gap-2 ${karen.briefing && karen.readinessKnown ? readinessMeta.tone : 'text-slate-500'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${karen.briefing && karen.readinessKnown ? readinessMeta.dot : 'bg-slate-600'}`} />
              {!karen.briefing ? 'Readiness da calcolare oggi' : karen.readinessKnown ? readinessMeta.label : 'Readiness non misurata (pochi dati)'}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
