# ArachnoForge V54 — "Apex Command & Tactile Intelligence"

> **Cos'è**: Changelog della release V54 di ArachnoForge — upgrade completo di estetica Paper Lab, grafici interattivi, ergonomia per alberi da 100+ nodi, accessibilità degli overlay, View Transitions native e modernizzazione ES2023.

## 1. Contrasto Paper Lab & Design Tokens
- **Nuovi token `--af-track` / `--af-track-strong`** in `tokens.css` e `paper-theme.css`: anelli XP (`Sidebar`), `Ring` (`StarLog`) e `ScoreRing` (`ExamReadiness`) ora hanno tracce nitide sia in Dark che in Paper Lab.
- **Testi pastello & controlli nativi**: override Paper Lab per `text-cyan-50/100`, `text-violet-50/200`, `text-amber-50/100`, `text-emerald-50`, `text-rose-50/200`, `text-sky-50/200`, `text-lime-50/200`, `text-fuchsia-50/200`, `.af-lesson-block` (blocchi orario `Campus.jsx`), `.af-heatmap-ring` e `color-scheme: light` su `input[type='date']`/`input[type='time']`.
- **Mini-HUD Suit Previews (`AppearanceSection.jsx`)**: le card dei 4 costumi mostrano un'anteprima reale della superficie, barra header e accenti primario/secondario al posto dei due pallini statici.

## 2. Navigazione Fluida & Performance
- **Same-Document View Transitions (`useArachnoForgeRouter.js`, `utilities.css`, `App.jsx`)**: cross-fade e micro-lift nativo tra pagine via `document.startViewTransition` + `flushSync`, rispettando `prefers-reduced-motion` e `data-effects="lite"`, con routing automatico del focus su `<main id="af-stage">` per accessibilità.
- **`content-visibility: auto` (`.af-cv-card`)**: applicato alle `ParentModuleCard` sotto la piega (`idx >= 6`) in `QuadrantHub.jsx` per mantenere fluidi alberi da 100–140+ nodi.

## 3. Stark-Web Terminal, Overlay & Command Palette
- **Bilancio modalità del giorno (`MissionHeroCards.jsx`, `TodayPanel.jsx`)**: barra proporzionale e conteggi inline di `Sintesi / Studio / Esercizi / Ripasso` basati su `derived.todayMinutesByMode`.
- **Focus Trap & Scroll Lock condivisi**: integrato `useOverlayLayer` in `CommandPaletteDialog.jsx` e `FocusZenOverlay.jsx`.
- **Nuovi comandi rapidi (`CommandPaletteDialog.jsx`, `uiIntents.js`)**: toggle `Giornata No (35%)`, `Chiudi la giornata e pianifica domani` (`INTENT.OPEN_CLOSE_DAY`) e `Avvia Simulazione Sinister Six`.
- **`ManualSessionModal.jsx`**: sostituiti i 3 `<select>` nativi con il componente `Dropdown` custom.

## 4. Web-Matrix, StarLog, Web-Swing Route, Multiverse & Settings
- **Web-Matrix (`nowTarget.js`, `MateriaHeader.jsx`, `MateriaList.jsx`, `QuadrantHub.jsx`)**:
  - helper puro `recommendMateriaNextStep(materia, todayKey)` + barra **"Consigliato ora"** con `Apri scheda` e `Avvia Focus` in 1 clic;
  - toggle `Tutte / Attive` persistito e filtro testuale nell'elenco materie (`totalCount >= 8`);
  - nuovi filtri `Da ripassare` e `Con appunti` con contatore corrispondenze nello Skill Tree.
- **Daily Bugle Archives (`StarLog.jsx`)**:
  - fix griglia FSRS a 4 pulsanti in `Radar Spider-Sense` riutilizzando `ReviewButtons` con anteprima intervalli reali;
  - Heatmap 53 settimane cliccabile/toccabile con filtro diretto della `Cronologia` per data.
- **Web-Swing Route (`SessionPlan.jsx`)**: righe giornaliere espandibili con dettaglio per materia (`Sintesi / Studio / Esercizi / Ripasso finale`) e link rapido al Web-Matrix; materie `senzaData` trasformate in chip cliccabili.
- **Multiverse Simulator (`MultiverseSimulator.jsx`)**: scrubber interattivo (hover, click, tastiera) sopra `GradeHistoryChart` con data, esami, media e delta dal punto precedente.
- **Karen OS Settings (`CoreConfig.jsx`)**: barra rapida orizzontale sticky `.af-tab-strip` sotto `1200px` per saltare istantaneamente alle 11 sezioni.

## 5. Modernizzazione Web Platform (ES2023+)
- Aggiornati `eslint.config.js` (`ecmaVersion: 2024`) e `vite.config.js` (`build.target: 'es2022'`).
- Sostituito `AbortController + setTimeout` con `AbortSignal.timeout(timeoutMs)` in `src/services/ankiClient.js`.
- Aggiunte guardie IME (`e.isComposing || e.keyCode === 229`) sui listener `Enter` in `GoogleCalendarSection.jsx`, `CoreConfig.jsx` e `CommandPaletteDialog.jsx`.
- Sostituiti `[...arr].sort()` / `[...list].reverse().find()` con `.toSorted()` e `.findLast()` in 15 file sorgente.
- Aggiunta suite di test `src/utils/v54.test.js` (`recommendMateriaNextStep`, `INTENT.OPEN_CLOSE_DAY` e immutabilità/determinismo).
