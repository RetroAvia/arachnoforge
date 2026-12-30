# ArachnoForge V60 "Next" — Changelog

> **Cos'è**: Changelog completo del rilascio ArachnoForge V60 "Next" (Milestone 1–6), evoluzione strutturale e anti-procrastinazione retrocompatibile con Supabase (`schema 16.0.0 → 17.0.0`).

## Riepilogo per Milestone

### Milestone 1 — Aerospace Instrument Design System & Shell 4+1 (`47684a2`)
- Nuovo linguaggio visivo **Aerospace Instrument** (`src/styles/tokens.css`, `components.css`, `paper-theme.css`, `utilities.css`): 3 livelli di superficie opaca, hairline `1px`, tipografia geometrica + mono tabulare `.ds-num`, Container Queries `@container stage` per iPad Split View.
- Navigazione riorganizzata nei **4 Pilastri Core + Impostazioni + `Ctrl+K`**: `Oggi`, `Materie` (*Argomenti*, *Simulatore Esami*), `Piano & Calendario` (*Tabella di Marcia*, *Lezioni & Appelli*, *Scenari What-If*), `Analisi & Energia` (*Storico & Bilancio*, *Readiness & Energia*, *Traguardi & Suit*), `Impostazioni`.
- Nuovi componenti shell: `PillarSubNav.jsx` (WAI-ARIA arrow keys + badge), `Sidebar.jsx` compatta con Bottom Nav mobile e safe-area.
- Alias rotte italiani nel router (`oggi`, `esami`, `calendario`, `analisi`, `energia`, `traguardi`, `profilo`), preservando integralmente tutte le 10 rotte legacy e gli shortcut `Alt+1..0`.

### Milestone 2 — Performance & State Engine + Schema `17.0.0` (`7ea35de`)
- Migrazione additiva e idempotente **schema `16.0.0 → 17.0.0`** in `src/data/defaultSchema.js`:
  - `sfida.nextStepHint`, `sfida.resourceRef`, `sfida.microSteps[]`, `sfida.exerciseTypes[]`
  - `profile.eveningShutdown`, `profile.lastIgnitionDateKey`, `profile.ignitionsCompleted`
- **Momentum flessibile 5 minuti** in `src/utils/streakEngine.js` (`IGNITION_MIN_MINUTES = 5`, `ignitionSavedToday`, `momentumProtected`), preservando `STREAK_DAY_MIN_MINUTES = 25`.
- Nuovi handler puri in `src/state/v60Handlers.js` (`SAVE_EVENING_SHUTDOWN`, `SET_SFIDA_MICRO_STEPS`, `TOGGLE_SFIDA_MICRO_STEP`, `UPDATE_SFIDA_POINTER`, `UPSERT_EXERCISE_TYPE`, `DELETE_EXERCISE_TYPE`, `LOG_IGNITION_COMPLETE`) esposti in `useArachnoActions.js`.
- Refactor di `src/context/useArachnoDerived.js` in 3 hook dedicati (`src/context/derived/{useCalendarDerived,usePlannerDerived,useProgressionDerived}.js`) con tick temporale adattivo (60s solo se visibile e necessario, altrimenti 5 min).
- Precaricamento mirato in `src/App.jsx` sulle sole 3 pagine primarie (`MissionControl`, `QuadrantHub`, `SessionPlan`).

### Milestone 3 — Nuova Home "Oggi" Anti-Procrastinazione (`66b33d7`)
- Motore puro `src/utils/antiProcrastination.js` (`resolveZeroDecisionTarget`, `buildFrictionPrescription`) con test dedicati.
- Nuovi moduli in `src/pages/today/`:
  - `IgnitionHeroCard.jsx`: 1 CTA primaria **Avvio 5 Minuti**, puntatore chirurgico modificabile inline, pillola Momentum e barra progresso odierna.
  - `FrictionTriageModal.jsx`: triage rapido su 4 blocchi (*Mi scoccio* / *Troppo difficile* / *Non so da dove iniziare* / *Sono stanco*) con integrazione **K.A.R.E.N. Scompositore**.
  - `EveningShutdownModal.jsx`: rituale serale 30s (*"Domani riparto da..."*) che alimenta automaticamente la card Ignition del giorno dopo.
- **Modalità Tunnel** potenziata in `src/components/mission/FocusZenOverlay.jsx`: puntatore risorsa, checklist micro-step interattiva, 1-tap *Segna dubbio / errore*, banner completamento Ignition 5m (*Continua +20m* vs *Fermati · Momentum salvo*), drawer *Aiuto Anti-Blocco K.A.R.E.N.*
- Rimosse le avvertenze ESLint residue in `MissionControl.jsx`.

### Milestone 4 — Materie 2.0, Palestra Esercizi & K.A.R.E.N. Scompositore (`0389b2e`)
- `src/utils/karenDecomposer.js` (+ test): scompone capitoli difficili in 4–6 micro-step da 10–15 min via Gemini BYOK con fallback locale STEM offline sempre funzionante.
- `src/utils/exerciseGym.js` (+ test): copertura per materia sui 4 livelli di autonomia (`Bloccato`, `Con aiuto`, `Autonomo`, `Sotto tempo`), `masteryPct`, `weakTypes` e **Checklist Pre-Esame 48h** esportabile in Markdown per GoodNotes.
- Nuovi componenti in `src/pages/quadrant-hub/`: `NodeResourcePointer.jsx` (puntatore UNI leggero + micro-step) ed `ExerciseGymPanel.jsx`.
- Collegamento diretto della scheda **Simulatore Esami** (`BossFight.jsx`) ai punti deboli della Palestra Esercizi e agli errori ricorrenti.
- Zero errori e zero warning ESLint su tutto il repository.

### Milestone 5 — What-If Live & Grafi Interattivi Carriera/Argomenti
- `src/utils/dependencyGraph.js` (+ test): layout deterministico per la **Mappa Carriera Vanvitelli** (stati `PASSED`/`IN_PROGRESS`/`UNLOCKED`/`BLOCKED` + critical path) e la **Mappa Argomenti** della singola materia (`parentId` + `relatedNodes`).
- `src/components/graphs/DependencyGraph.jsx`: grafo SVG interattivo con pan (drag), zoom (`+`/`-`/`Adatta`/`Ctrl+Rotella`), highlight dipendenze, accessibilità tastiera e compatibilità Dark Obsidian / Paper Lab.
- `src/components/planner/WhatIfLiveBar.jsx`: simulatore live in `SessionPlan.jsx` per regolare ore/giorno e spostare date d'esame in tempo reale usando `computeDailyPlan`.
- Integrazione della Mappa Carriera in `SessionPlan.jsx` e `MultiverseSimulator.jsx`, e della tab **Mappa** in `QuadrantHub.jsx`.

### Milestone 6 — Gamification Snella, Coerenza Analisi & Release `60.0.0`
- Rimozione degli elementi punitivi in UI: rimosso `MaxCarnageBanner`, `af-carnage-overlay` e `af-fatigued` da `App.jsx`; aggiornati `StaminaBar.jsx` (*Energia & capacità cognitiva*) e `StreakCard.jsx` (*Momentum flessibile*).
- Aggiunto switch rapido dei **4 temi Suit** (`Dark Obsidian`, `Paper Lab`, `Symbiote`, `2099`) in `Armory.jsx` senza blocchi punitivi.
- Uniformati i titoli italiani Aerospace Instrument su `StarLog.jsx` (*Analisi & Storico*), `SuitTelemetryView.jsx` (*Readiness & Energia*), `Campus.jsx` (*Lezioni & Appelli*), `Armory.jsx` (*Traguardi & Suit*), `CoreConfig.jsx` (*Impostazioni*), `SessionPlan.jsx` (*Piano & Calendario*), `MultiverseSimulator.jsx` (*Scenari What-If & Media*), `BossFight.jsx` (*Simulatore Esami*).
- Version bump `package.json` → **`60.0.0`** (Service Worker `af-v60.0.0`).
