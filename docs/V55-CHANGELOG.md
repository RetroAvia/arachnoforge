# ArachnoForge V55 — "Horizon Precision & Tactical Flow"

> **Cos'è**: Changelog della release V55.0.0 di ArachnoForge — completamento del contrasto Paper Lab, accessibilità overlay e tab WAI-ARIA, code-splitting modali e `NexusGate`, bilancio S/T/E/R in StarLog, orizzonti e viste modalità in Web-Swing Route e deep-jump da Command Palette.

## 1. Contrasto Paper Lab & Tipografia Anti-CLS
- **`font-size-adjust: from-font`** su `body` (`src/styles/tokens.css`) per stabilizzare il fallback dei font e azzerare CLS al caricamento.
- **Componenti tokenizzati (`src/styles/components.css`, `src/styles/paper-theme.css`)**:
  - `.ds-range` (tracce WebKit/Moz) e `.ds-switch` (stato off) usano ora `--af-track-strong` / `--af-line-strong` con override nitidi su Paper Lab;
  - corretto `:hover` dei pulsanti inattivi in `.ds-segmented` e `.ds-segmented-btn` (niente testo bianco su grigio chiaro);
  - aggiunta classe `.af-nav-item-active` per `Sidebar.jsx` con variante Paper Lab leggibile e indicatore non cromatico (underline inferiore WCAG 1.4.1) su `[role='tab'][aria-selected='true']`;
  - override Paper Lab per `.text-red-300`, `.ring-white/10`, `.border-white/[0.04..0.05]`, `.border-white/30`, `.hover:bg-white/[0.02..10]` e `.hover:text-slate-100..300`;
  - tokenizzati gli ultimi bordi/sfondi fissi in `App.jsx` (`PageLoadingFallback`), `MfaSecurityPanel.jsx` (secret TOTP), `Armory.jsx` (`TierConnector`), `SkillTreeNodes.jsx` (connettori albero e `SelectBox`) e `Campus.jsx` (griglia oraria).

## 2. Overlay, Drawer Mobile & Accessibilità WAI-ARIA
- **`Drawer.jsx`**: ora rispetta la prop `maxWidth` (prima bloccata a `max-w-md`), offrendo respiro reale a `NodeDetailPanel` su iPad portrait (`max-w-xl`).
- **`NodeDetailPanel.jsx`**: rimosso il titolo `<h3>` duplicato quando montato dentro il `Drawer` (`showCloseButton === false`) spostando `Modifica` accanto ai badge; aggiunta navigazione tastiera WAI-ARIA (`ArrowRight`/`ArrowLeft`/`Home`/`End`, roving `tabIndex`, `role="tabpanel"`).
- **`Sidebar.jsx` mobile & `Sensory Zero` (`MissionControl.jsx`)**: agganciati a `useOverlayLayer` per scroll-lock condiviso, focus trap e gestione `Esc` in pila (così `Esc` chiude prima la conferma `Blood Pact` e solo dopo esce da `Sensory Zero`).
- **`QuadrantHub.jsx`**: tablist `Vista materia` (`Skill Tree` / `Da ricordare`) con roving `tabIndex`, frecce/Home/End e `role="tabpanel"`.
- **`CoreConfig.jsx`**: aggiunta guardia IME (`isComposing || keyCode === 229`) su `annoInput`.

## 3. Code-Splitting Modali & Fix UX 1-Clic
- **`App.jsx`**: `NexusGate` caricato in lazy-loading (`lazyPage`) per alleggerire il boot degli utenti autenticati.
- **`MissionControl.jsx`**:
  - lazy-loading di `DebriefModal`, `FocusZenOverlay`, `CloseDayModal`, `ManualSessionModal` e `IntelligenceBridgeModal` (con preload automatico di `DebriefModal` e `FocusZenOverlay` appena un blocco è attivo, così il salvataggio funziona sempre anche offline);
  - fix del pulsante **"Avvia 30m Esercizi"** nel banner `Richiamo Esercizi`: ora avvia direttamente il timer `ESERCIZI` da 30 minuti in 1 clic.
- **`QuadrantHub.jsx`**: lazy-loading di `AiIndexMatrixModal`, `AiNotesModal`, `AiEnrichNodesModal`, `AnkiReviewModal`, `AnkiAddCardModal`, `OralExamModal`, `SimulazioneModal` e `RicostruisciModal`.

## 4. Analytics S/T/E/R, Web-Swing Route & Command Palette
- **Nuovo motore puro `src/utils/starLogAnalytics.js`** + suite unit test `src/utils/v55.test.js`:
  - `computeWorkModeBreakdown`: aggregazione `SINTESI / STUDIO / ESERCIZI / RIPASSO` (più legacy `UNSPECIFIED`) con alert `lowPracticeWarning` quando ci sono prove scritte entro 30 giorni e `< 20%` esercizi (`>= 120` min classificati);
  - `filterStarLogEntries`: filtro per modalità/tipo e ricerca testuale insensibile a maiuscole/accenti;
  - `resolveRouteHorizonDays`: calcolo dinamico orizzonte `7 gg` / `21 gg` / `Fino agli esami` (`21..120` gg).
- **`StarLog.jsx`**: aggiunto **Bilancio modalità** (`7 gg` / `30 gg`) in *The Weekly Bugle* + barra di ricerca e pillole filtro (`Tutti`, `Studio`, `Sintesi`, `Esercizi`, `Ripasso`, `Simulazioni`, `Manuali`) sopra la *Cronologia*.
- **`SessionPlan.jsx`**: selettore orizzonte (`7 gg` / `21 gg` / `Fino agli esami`), toggle colorazione barre (`Materie` / `Modalità`) e pulsante 1-clic **"Avvia Focus"** sulle card espandibili del giorno corrente.
- **`CommandPaletteDialog.jsx` & `uiIntents.js`**: nuovi intenti `ARMORY_OPEN_TAB` e `SETTINGS_SECTION` con scorciatoie dirette a `Suit Lab · Skill Tree`, `Suit Lab · Blueprints`, `Impostazioni · Calibrazione`, `Impostazioni · Anki FSRS` e `Impostazioni · Aspetto & Costumi`.
