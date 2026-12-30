import React, { useEffect, useRef, Suspense } from 'react';
import { ArachnoForgeProvider, useArachnoForge } from './context/ArachnoForgeContext.jsx';
import { KarenBrainProvider, useKarenBrain } from './context/KarenBrainContext.jsx';
import { readinessBand, isBriefingReadinessKnown } from './services/karenEngine/useSuitTelemetry.js';
import { useAuthContext } from './context/AuthContext.jsx';
import { useArachnoForgeRouter, ROUTES } from './hooks/useArachnoForgeRouter.js';
import Sidebar from './components/Sidebar.jsx';
import CyberToastStack from './components/CyberToast.jsx';
import PageErrorBoundary from './components/PageErrorBoundary.jsx';
import BootScreen from './components/BootScreen.jsx';
import MaxCarnageBanner from './components/MaxCarnageBanner.jsx';
import CommandPalette from './components/CommandPalette.jsx';
import { NAV_ITEMS } from './components/Sidebar.jsx';
import { useFocusTimerContext } from './context/ArachnoForgeContext.jsx';
import { formatClock } from './utils/dateUtils.js';
import { APP_BG } from './utils/designSystem.js';
import { lazyPage } from './utils/lazyPage.js';

// V34.3 — Code-splitting per rotta (risolve il warning Vite/Vercel "Some
// chunks are larger than 500 kB after minification"): ognuna delle 7
// pagine viene scaricata SOLO al primo accesso a quella rotta, invece di
// finire tutte nell'unico bundle iniziale — bundle di primo caricamento
// molto più leggero, decisivo su rete mobile. `PageErrorBoundary` +
// `Suspense` (vedi Shell più sotto) restano gli unici due punti che
// reagiscono rispettivamente a un errore di rendering o al breve
// caricamento del chunk.
// V40.1 — `lazyPage` aggiunge `preload()`: vedi utils/lazyPage.js e il
// precaricamento in sottofondo nella Shell.
const MissionControl = lazyPage(() => import('./pages/MissionControl.jsx'));
const QuadrantHub = lazyPage(() => import('./pages/QuadrantHub.jsx'));
const Campus = lazyPage(() => import('./pages/Campus.jsx'));
const SessionPlan = lazyPage(() => import('./pages/SessionPlan.jsx'));
const BossFight = lazyPage(() => import('./pages/BossFight.jsx'));
const StarLog = lazyPage(() => import('./pages/StarLog.jsx'));
const Armory = lazyPage(() => import('./pages/Armory.jsx'));
const CoreConfig = lazyPage(() => import('./pages/CoreConfig.jsx'));
const MultiverseSimulator = lazyPage(() => import('./pages/MultiverseSimulator.jsx'));
const SuitTelemetryView = lazyPage(() => import('./modules/suit-telemetry/SuitTelemetryView.jsx'));
const NexusGate = lazyPage(() => import('./components/NexusGate.jsx'));
const PasswordDialog = lazyPage(() => import('./components/PasswordDialog.jsx'));
const FormularyDrawer = lazyPage(() => import('./components/FormularyDrawer.jsx'));

function FormularyHost() {
  const [open, setOpen] = React.useState(false);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener('af:open-formulary', onOpen);
    return () => window.removeEventListener('af:open-formulary', onOpen);
  }, []);
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <FormularyDrawer open={open} onClose={() => setOpen(false)} />
    </Suspense>
  );
}

// Ordine del precaricamento: prima le pagine più usate.
const PAGINE_DA_PRECARICARE = [
  MissionControl,
  QuadrantHub,
  SessionPlan,
  Campus,
  StarLog,
  CoreConfig,
  Armory,
  MultiverseSimulator,
  BossFight,
  SuitTelemetryView
];

/**
 * V40.1 — Scarica in sottofondo tutte le pagine, una alla volta e solo
 * quando il browser è libero, qualche secondo dopo l'avvio. Serve a due
 * cose: aprire una pagina diventa istantaneo, e un deploy uscito mentre
 * l'app è aperta non può più rompere la navigazione (i file della
 * versione vecchia sono già in memoria).
 */
function usePrecaricaPagine() {
  useEffect(() => {
    let annullato = false;
    let timer = null;
    let idleId = null;
    const haIdle = typeof window.requestIdleCallback === 'function';
    const prossima = (i) => {
      if (annullato || i >= PAGINE_DA_PRECARICARE.length) return;
      const esegui = () => {
        idleId = null;
        if (annullato) return;
        PAGINE_DA_PRECARICARE[i].preload().then(() => prossima(i + 1));
      };
      if (haIdle) idleId = window.requestIdleCallback(esegui, { timeout: 4000 });
      else timer = setTimeout(esegui, 200);
    };
    timer = setTimeout(() => prossima(0), 2500);
    return () => {
      annullato = true;
      if (timer) clearTimeout(timer);
      if (idleId != null && haIdle) window.cancelIdleCallback(idleId);
    };
  }, []);
}

function PageSwitch({ currentPage }) {
  switch (currentPage) {
    case ROUTES.QUADRANT_HUB:
      return <QuadrantHub />;
    case ROUTES.CAMPUS:
      return <Campus />;
    case ROUTES.PIANO:
      return <SessionPlan />;
    case ROUTES.BOSS_FIGHT:
      return <BossFight />;
    case ROUTES.STAR_LOG:
      return <StarLog />;
    case ROUTES.ARMORY:
      return <Armory />;
    case ROUTES.MULTIVERSE_SIMULATOR:
      return <MultiverseSimulator />;
    case ROUTES.SUIT_TELEMETRY:
      return <SuitTelemetryView />;
    case ROUTES.CORE_CONFIG:
      return <CoreConfig />;
    case ROUTES.MISSION_CONTROL:
    default:
      return <MissionControl />;
  }
}

/** Fallback leggero durante il caricamento del chunk di una pagina — mai il
 * BootScreen a schermo intero (quello resta riservato al boot di sessione/
 * Cloud Sync): qui basta un piccolo respiro visivo coerente con l'HUD, la
 * Sidebar e il resto della Shell restano sempre visibili e interattivi. */
function PageLoadingFallback() {
  return (
    <div className="flex items-center justify-center py-24" role="status" aria-label="Caricamento della pagina">
      <span className="w-8 h-8 rounded-full border-2 border-[var(--af-track-strong)] border-t-secondary animate-spin" />
    </div>
  );
}

/**
 * V41 — Il titolo della scheda del browser dice cosa sta succedendo:
 * con il timer in corso mostra il countdown (utile su PC, con l'app in
 * una scheda dietro alle slide o al PDF), altrimenti la sezione aperta.
 * Nessuna UI: vive qui perché è l'unico punto che conosce sia la rotta sia
 * il timer.
 */
const PAGE_TITLES = new Map(NAV_ITEMS.map((i) => [i.route, i.label]));
function DocumentTitle({ currentPage }) {
  const timer = useFocusTimerContext();
  const page = PAGE_TITLES.get(currentPage) || 'Stark-Web Terminal';
  let title = `${page} · ArachnoForge`;
  if (timer.status === 'FOCUS') title = `▶ ${formatClock(timer.remainingSeconds)} ${timer.isOverdriveActive ? 'Overdrive' : 'Focus'} · ArachnoForge`;
  else if (timer.status === 'BREAK') title = `● ${formatClock(timer.remainingSeconds)} Pausa · ArachnoForge`;
  else if (timer.status === 'PAUSED')
    title = `⏸ ${formatClock(timer.remainingSeconds)} ${timer.blockMode === 'BREAK' ? 'Pausa sospesa' : 'In pausa'} · ArachnoForge`;
  else if (timer.awaitingDebrief) title = `✓ Sessione da salvare · ArachnoForge`;
  useEffect(() => {
    document.title = title;
  }, [title]);
  return null;
}

/**
 * V35.0 — K.A.R.E.N. Daily Brain: componente-ponte SENZA UI propria fra
 * KarenBrainContext (telemetria biometrica, compartimenti stagni) e
 * ArachnoForgeContext (Cloud State) — l'UNICO punto in cui i due mondi si
 * toccano, e solo per il bookkeeping della Sala Trofei ("Aderenza alla
 * Readiness Biometrica"): un dispatch silenzioso al giorno quando il
 * briefing odierno diventa disponibile, dedup lato reducer
 * (lastReadinessLogDateKey). Nessuna tabella biometrica viene letta o
 * scritta da ArachnoForgeContext, nessun campo di `user_data` viene letto
 * o scritto da KarenBrainContext — l'isolamento resta strutturale, il
 * ponte vive qui, nella UI.
 */
function KarenTrophyBridge() {
  const { briefing, todayStr } = useKarenBrain();
  const { actions } = useArachnoForge();

  useEffect(() => {
    if (!briefing || briefing.date !== todayStr) return;
    // V42 — un giorno senza dati sufficienti non è un giorno "ottimale".
    if (!isBriefingReadinessKnown(briefing)) return;
    actions.logReadinessSnapshot(todayStr, readinessBand(briefing.readiness_score));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [briefing, todayStr]);

  return null;
}

/**
 * V41 — Arrivo dal link "Password dimenticata?": la sessione è aperta,
 * ma senza una password nuova il prossimo accesso da un altro dispositivo
 * sarebbe di nuovo bloccato. La finestra si apre da sola; "Più tardi" la
 * chiude, e la password si cambia comunque dalle Impostazioni.
 */
function PasswordRecoveryPrompt() {
  const { passwordRecovery, endPasswordRecovery } = useAuthContext();
  const { pushToast } = useArachnoForge();
  if (!passwordRecovery) return null;
  return (
    <Suspense fallback={null}>
      <PasswordDialog
        open={passwordRecovery}
        mode="recovery"
        onClose={endPasswordRecovery}
        onSuccess={() => pushToast('Password aggiornata: usala dai prossimi accessi.', 'success')}
      />
    </Suspense>
  );
}

function Shell() {
  const { currentPage, navigate } = useArachnoForgeRouter();
  const { state, derived, toasts, dismissToast } = useArachnoForge();
  usePrecaricaPagine();

  // V16.0 True Theme Engine (Pillar 3): l'attributo vive su <body>, non
  // più su <html> — le variabili CSS del costume attivo (index.css,
  // [data-theme=...]) cascano comunque su tutto l'albero React sottostante.
  useEffect(() => {
    const suit = state.settings.suit || 'classic';
    const isPaper = suit === 'paper';
    document.body.dataset.theme = suit;
    document.documentElement.style.colorScheme = isPaper ? 'light' : 'dark';
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', isPaper ? '#f6f7f9' : '#0b0d14');
    const schemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (schemeMeta) schemeMeta.setAttribute('content', isPaper ? 'light' : 'dark');
    return () => {
      delete document.body.dataset.theme;
      document.documentElement.style.colorScheme = 'dark';
    };
  }, [state.settings.suit]);

  // V27.0 — Pillar 3 (Maximum Carnage Mode): stesso pattern del True Theme
  // Engine — [data-carnage] su <body> ritinteggia istantaneamente l'intera
  // app in nero/argento/rosso simbionte (vedi index.css), senza toccare
  // un solo componente esistente.
  useEffect(() => {
    if (derived.isMaxCarnageActive) {
      document.body.dataset.carnage = 'true';
    } else {
      delete document.body.dataset.carnage;
    }
    return () => {
      delete document.body.dataset.carnage;
    };
  }, [derived.isMaxCarnageActive]);

  // V36.0 — Effetti Leggeri: stesso identico pattern dei due attributi
  // qui sopra. [data-effects="lite"] su <body> spegne in blocco
  // backdrop-filter, grana, interferenza e animazioni cicliche (vedi
  // index.css) senza toccare un solo componente — su telefoni meno
  // recenti è la differenza fra un timer fluido e uno che scatta.
  useEffect(() => {
    if (state.settings.heavyEffects === false) {
      document.body.dataset.effects = 'lite';
    } else {
      delete document.body.dataset.effects;
    }
    return () => {
      delete document.body.dataset.effects;
    };
  }, [state.settings.heavyEffects]);

  const showInterference = derived.fatigued && !state.settings.calmMode;

  // V37.0 — Scroll-to-top al cambio pagina.
  //
  // Il contenitore che scorre NON è la finestra ma questo <main>
  // (`overflow-y-auto`, `h-[100dvh]`): cambiando rotta React sostituiva il
  // contenuto lasciando però `scrollTop` dov'era. Chi arrivava in fondo a
  // Star Log e apriva Web-Matrix atterrava a metà pagina, spesso su un
  // punto vuoto, con l'impressione che la pagina non si fosse caricata.
  // `behavior: 'auto'` (non 'smooth') perché una pagina nuova deve
  // cominciare dall'alto, non scorrervi davanti.
  const mainScrollRef = useRef(null);
  useEffect(() => {
    const mainEl = mainScrollRef.current;
    mainEl?.scrollTo({ top: 0, behavior: 'auto' });
    const active = document.activeElement;
    if (mainEl && (active === document.body || active === document.documentElement || mainEl.contains(active))) {
      mainEl.focus({ preventScroll: true });
    }
  }, [currentPage]);

  return (
    // V26.0 — "The Nexus Gate": ingresso in fade-in + blur-out (af-shell-fade-in,
    // vedi index.css) ogni volta che la Shell viene montata per la prima
    // volta dopo un login riuscito — la "porta che si apre sull'hub".
    // V34.3 — "100dvh" al posto di "100vh"/h-screen: sui browser mobili la
    // viewport unit classica include (o esclude, a seconda del motore)
    // l'ingombro reale della barra degli indirizzi in modo incoerente fra
    // orientamento verticale/orizzontale — sintomo tipico "funziona in
    // orizzontale, tagliato/traballante in verticale". La Dynamic Viewport
    // Height si ricalcola invece SEMPRE sullo spazio realmente visibile.
    <div className={`flex min-h-[100dvh] relative af-shell-fade-in ${APP_BG}`}>
      {/* V36.0 — la grana esiste solo quando gli effetti pesanti sono
          attivi: è un <div> fisso a schermo intero con una texture SVG,
          ripagato in fluidità appena lo si toglie. */}
      {/* V27.0 — Pillar 3: vignette simbionte a schermo intero, sopra ogni
          pagina ma sotto toast/modali — Feedback Sensoriale Completo. */}
      {derived.isMaxCarnageActive && <div className="af-carnage-overlay" />}
      {/* V39 — interferenza da fatica a livello di Shell (fixed), non più
          dentro <main>: prima copriva solo il primo schermo e scorreva
          via col contenuto. */}
      {showInterference && <div className="af-interference" />}
      <Sidebar currentPage={currentPage} navigate={navigate} />
      <main
        ref={mainScrollRef}
        tabIndex={-1}
        // V37.0 — il padding orizzontale e inferiore vive ora TUTTO in
        // `.af-viewport` (index.css) con `max(…, env(safe-area-*))`: due
        // fonti in conflitto azzeravano il gutter su ogni dispositivo
        // senza notch. Qui resta solo il padding superiore.
        className={`flex-1 min-w-0 h-[100dvh] overflow-y-auto af-viewport pt-4 lg:pt-8 transition-shadow duration-500 relative outline-none ${
          // V36.0 — vedi .af-fatigued in index.css: il segnale di fatica
          // resta (vignette + bordo interno) ma smette di desaturare e
          // scurire l'INTERA pagina, cioè di rendere più difficile leggere
          // proprio quando hai meno risorse per farlo.
          derived.fatigued ? 'af-fatigued' : ''
        }`}
      >
        <div className="max-w-[1320px] mx-auto pt-14 lg:pt-0">
          <KarenTrophyBridge />
          <MaxCarnageBanner />
          <PageErrorBoundary key={currentPage} onRecover={() => navigate(ROUTES.MISSION_CONTROL)}>
            <Suspense fallback={<PageLoadingFallback />}>
              <div id="af-stage" key={currentPage} className="af-page-enter">
                <PageSwitch currentPage={currentPage} />
              </div>
            </Suspense>
          </PageErrorBoundary>
        </div>
      </main>
      <CyberToastStack toasts={toasts} onDismiss={dismissToast} />
      <CommandPalette />
      <FormularyHost />
      <PasswordRecoveryPrompt />
      <DocumentTitle currentPage={currentPage} />
    </div>
  );
}

/**
 * V26.0 — "The Nexus Gate" (Pillar 2: Authentication Logic). App è ora il
 * "portiere" dell'intera esperienza:
 *   - sessione in bootstrap (`loading`)         -> BootScreen
 *   - nessuna sessione attiva (`session === null`) -> SOLO il NexusGate
 *   - sessione valida                            -> ArachnoForgeProvider + Shell
 * `key={session.user.id}` forza un ArachnoForgeProvider completamente
 * nuovo ad ogni cambio di utente (logout + login con account diverso):
 * nessuno stato/ref del provider precedente può mai sopravvivere e
 * "trapelare" nella sessione successiva.
 */
export default function App() {
  const { session, loading, isGuest, needsMfa } = useAuthContext();

  if (loading) {
    return <BootScreen message="Verifica dell’accesso in corso…" />;
  }

  // V28.1 — Pillar 2: Modalità Ospite monta lo stesso Provider di una
  // sessione reale (stessa Shell, stesse pagine) — cambia solo il backend
  // di persistenza scelto DENTRO ArachnoForgeProvider (vedi `storageMode`),
  // mai la logica di routing/gating qui.
  if ((!session && !isGuest) || needsMfa) {
    return (
      <Suspense fallback={<BootScreen message="Apertura del Nexus…" />}>
        <NexusGate />
      </Suspense>
    );
  }

  // V35.0 — K.A.R.E.N. Daily Brain: KarenBrainProvider monta come
  // ANTENATO di ArachnoForgeProvider (non il contrario) perché
  // ArachnoForgeContext.jsx legge `useKarenBrain()` per calcolare gli
  // "effective" minuti del Focus Timer Adattivo. Stesso `key` di
  // ArachnoForgeProvider: un cambio utente smonta e rimonta ENTRAMBI i
  // Provider, cosi' nessuno stato/telemetria del profilo precedente può
  // mai "trapelare" nella sessione successiva.
  return (
    <KarenBrainProvider key={session ? session.user.id : 'guest-local'}>
      <ArachnoForgeProvider key={session ? session.user.id : 'guest-local'}>
        <Shell />
      </ArachnoForgeProvider>
    </KarenBrainProvider>
  );
}
