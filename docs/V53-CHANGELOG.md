# ArachnoForge V53 — "Obsidian Precision & Fluid Craft"

> **Cos'è**: Changelog della release V53 di ArachnoForge — upgrade completo di estetica, usabilità, reattività, accessibilità e performance emerso dall'audit dal vivo su Desktop (1440×900 & 1280×800), Paper Lab (tema chiaro) e Mobile (390×844).

## 1. Estetica, Tipografia & Tema Paper Lab
- **Critical Rendering Path**: rimosso `@import url(...)` render-blocking da `src/index.css` e sostituito con `preconnect` + `<link rel="stylesheet">` diretto in `index.html`; aggiornato `<meta name="color-scheme" content="dark light" />`.
- **Design System & Micro-polish (`tokens.css`, `components.css`, `paper-theme.css`)**:
  - `accent-color` globale sincronizzato con i token del costume attivo;
  - `scrollbar-color` standard con fallback legacy `@supports not (scrollbar-color: auto)` e nuova classe `.af-tab-strip` / `.af-scroll-hidden` per tab bar orizzontali senza scrollbar verticali;
  - `text-wrap: balance` su `.ds-h1`/`.ds-h2`, `text-wrap: pretty` su `.ds-subtitle`;
  - `.ds-card-hero` rifinita con `contain: layout style`, bordo ottico bicolore più nitido e transizione fluida; `.ds-card-interactive` con micro-lift tattile;
  - **Paper Lab (chiaro)** più nitido alla luce diurna: bordi `--af-line`/`--af-line-strong` rinforzati, `--af-fg-subtle` scurito (`#526074`), track anello timer, tacche e barre di progresso ad alto contrasto.
- **Grafici adaptivi Dark / Paper Lab**: `GradeHistoryChart` (`MultiverseSimulator.jsx`) e `ReadinessGauge` (`SuitTelemetryView.jsx`) usano variabili CSS e `.af-timer-track` al posto di colori scuri fissi.

## 2. Shell, Navigazione, Modali & Accessibilità
- **Scroll lock modale (`Modal.jsx`)**: contatore condiviso in `useOverlayLayer` che blocca lo scroll di `<main>` e `<body>` mentre almeno un overlay è aperto.
- **Alias hash amichevoli (`useArachnoForgeRouter.js`)**: supporto diretto per `#/route`, `#/settings`, `#/matrix`, `#/archives`, `#/trophies`, `#/telemetry`, `#/home`, `#/plan`, ecc., mantenendo il fallback sicuro per hash sconosciuti.
- **Scorciatoie `Alt+1…0` sequenziali**: riallineate all'ordine visivo esatto della Sidebar (`1` Terminal → `2` Web-Matrix → `3` Web-Swing Route → `4` Campus → `5` Sinister Six → `6` Archives → `7` Suit Lab → `8` Multiverse → `9` Telemetry → `0` Settings).
- **Sidebar più compatta su 1280×800** e **controllo Pausa/Riprendi inline** dentro `SidebarTimerPill` (senza `<button>` annidati).
- **Zero emoji grezze in UI**: sostituite `☕` in `DocumentTitle` e `🧊` nel picker materie.
- **Toast urgenti**: `role="alert"` sui toast `danger` (`CyberToast.jsx`).

## 3. Stark-Web Terminal (`MissionControl.jsx`) & Performance
- **Preset rapidi durata (`15′ / 25′ / 45′ / 60′` + default K.A.R.E.N.)** nel Tactical Timer idle, con anteprima countdown, costo Stamina e pulsante di avvio sincronizzati.
- **Layout 2 colonne bilanciato**: `DoomsdayClock` e `StreakCard` affiancati in griglia `md:grid-cols-2`, `DailyProtocolsCard` e `WebSlingChest` nella colonna destra — eliminato il vuoto verticale.
- **Isolamento re-render al tick 1 Hz**: estratti `DailyPatrolCard.jsx` e `DailyProtocolsCard.jsx` con `React.memo`; memoizzati `DoomsdayClock`, `StaminaBar`, `StreakCard`, `WebSlingChest` e `CalendarAgendaStrip`.
- **Zero troncamento a 1280×800** sui pulsanti `Sessione manuale` e `Bridge AI`.

## 4. Raffinamento Pagine Secondarie
- **The Web-Matrix (`QuadrantHub.jsx`)**: eliminata la quadrupla ridondanza in empty state sostituendola con un'unica hero card di onboarding a 3 passi con una sola CTA primaria.
- **Web-Swing Route (`SessionPlan.jsx`)**: `PageHeader` esteso con slot `stats` dedicato così titolo e sottotitolo restano nitidi su una riga; aggiunta CTA diretta nell'empty state.
- **Suit Lab & Trophies (`Armory.jsx`)**: sostituita la tab strip con `.af-tab-strip` (zero scrollbar verticali/orizzontali su mobile 390px) e hint `Blueprints` mai troncato.
- **Empire State University (`Campus.jsx`)**: rimosso il `truncate` dal sottotitolo della modalità `Automatica`.
- **Multiverse Simulator (`MultiverseSimulator.jsx`)**: spaziatura e colori del grafico uniformati + CTA verso Web-Matrix nell'empty state.
- **Suit Telemetry (`SuitTelemetryView.jsx`)**: CTA diretta `Vai al Nexus Gate (Accedi)` in Modalità Ospite.

## 5. Bundle Splitting
- Aggiornato `vite.config.js` con `manualChunks` funzionale che separa `vendor-react`, `vendor-supabase` e `af-engines` dal bundle principale `index`.
