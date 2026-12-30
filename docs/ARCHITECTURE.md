# ArachnoForge V55 — Architettura della Codebase

> **Cos'è**: Mappa architetturale di ArachnoForge (struttura cartelle, DAG dei motori puri e invarianti chiave). Vedi `docs/V55-CHANGELOG.md` per l'ultimo upgrade di contrasto Paper Lab, accessibilità overlay/tab, code-splitting modali, analytics S/T/E/R e orizzonti Route.

## 1. Struttura delle Cartelle (`src/` & `supabase/`)

| Cartella | Responsabilità |
|---|---|
| `src/data/` | Schema dati e migrazioni (`defaultSchema.js`, schema `16.0.0`), piano Vanvitelli (`vanvitelliCourseMap.js`), Skill Tree passivo (`techTree.js`), Trofei (`trophies.js`), Tecniche (`studyTechniques.js`). |
| `src/state/` | Dispatcher puro (`reducer.js`), helper condivisi (`reducerShared.js`) e handler modulari in `handlers/` (`materieHandlers.js`, `sfideHandlers.js`, `campusHandlers.js`, `focusHandlers.js`, `profileHandlers.js`), oltre a `v45Handlers.js`, `v46Handlers.js` e `v47Handlers.js`. |
| `src/context/` | Stato globale, sync Cloud/Guest/Sandbox (`useCloudSync.js`), `ArachnoForgeContext.jsx` + `TimerProvider` isolato, azioni stabili (`useArachnoActions.js`), derivati modulari (`useArachnoDerived.js`), autenticazione (`AuthContext.jsx`) e telemetria K.A.R.E.N. (`KarenBrainContext.jsx`). |
| `src/styles/` | Design tokens, componenti `@layer components`, utility `.af-*` e tema chiaro `paper-theme.css` importati da `src/index.css`. |
| `src/utils/` | Motori puri senza React e senza side-effect (FSRS `spiderSense.js`, calibrazione `calibration.js`, bilancio S/T/E `sintesiEngine.js`, grafo nodi `nodeGraph.js`, quaderno errori `errorNotebook.js`, esportazione pre-esame `examSheetExport.js`, planner globale ALAP/EDF `studyPlanner.js`, analytics & orizzonti Route `starLogAnalytics.js`, Google Calendar `googleCalendar.js`, scanner KaTeX `mathTokenizer.js`, Dossier & Patch `dossierPatch.js`). |
| `src/components/` | Componenti riutilizzabili di shell e modali (`Sidebar.jsx`, `Modal.jsx` con scroll lock, `Drawer.jsx`, `Dropdown.jsx`, `MathText.jsx` con caricamento pigro KaTeX, `CommandPalette.jsx` + `CommandPaletteDialog.jsx` lazy, `DebriefModal.jsx`, `ManualSessionModal.jsx`, `mission/FocusZenOverlay.jsx`, `mission/MissionHeroCards.jsx`, `mission/DailyPatrolCard.jsx`, `mission/DailyProtocolsCard.jsx`, `mission/CalendarAgendaStrip.jsx`). |
| `src/pages/` | Pagine dell'app e sottomoduli coesi (`MissionControl.jsx`, `QuadrantHub.jsx` + `pages/quadrant-hub/`, `SessionPlan.jsx`, `Campus.jsx`, `BossFight.jsx`, `StarLog.jsx`, `Armory.jsx`, `MultiverseSimulator.jsx`, `CoreConfig.jsx` + `pages/core-config/` con `GoogleCalendarSection.jsx`). |
| `src/services/` | Client AI & Cloud (`karenEngine/useSuitTelemetry.js`, `geminiByokClient.js`, `googleCalendarClient.js`). |
| `supabase/functions/` | Edge Functions Deno (`karen-oracle/` modulata in `_shared.ts`, `_briefing.ts`, `_quiz_oral.ts`, `_weekly.ts` + barrel `_logic.ts`, e `google-calendar-bridge/` con `_logic.ts` + `_logic.test.ts` isolati). |
| `supabase/migrations/` | Migrazioni SQL idempotenti in ordine cronologico (`20260101000001_...` – `20260101000009_...`). |
| `.github/workflows/` | Pipeline CI GitHub Actions (`ci.yml`: ESLint, Node test, Deno Edge test, Vite build). |
| `docs/google-calendar/` | Codice sorgente del bridge personale Google Apps Script (`ArachnoForgeCalendarBridge.gs`) e guida setup in `docs/GOOGLE-CALENDAR-SETUP.md`. |

---

## 2. DAG dei Motori Puri (Zero Dipendenze Circolari)

```
dateUtils.js / planningConstants.js
        │
        ├──▶ skillTree.js  (parentIdsSet, isContainerBoss, deriveNodeStatus)
        │          │
        │          ├──▶ sintesiEngine.js (nodeWorkBreakdown, materiaWorkBreakdown)
        │          │          │
        │          │          ├──▶ materiaMeta.js (computeRemainingHours)
        │          │          │
        │          │          └──▶ nodeGraph.js (resolveEffectiveSources, computeBossRollup,
        │          │                             planDistributeBossToChildren, buildBacklinkIndex)
        │          │
        │          └──▶ studyPlanner.js / quotaEngine.js (ALAP + EDF, recoveryDay, calendarBusyOf)
        │
        └──▶ googleCalendar.js (mergeTimeIntervals, computeCalendarBusyByDate,
                                buildCalendarBusyProvider, findFreeSlotsForDay,
                                buildCalendarExportPayload)
```

---

## 3. Invarianti Chiave V46–V47

1. **Zero doppio conteggio Boss ↔ Sotto-argomenti**:
   - Se un nodo ha almeno un figlio diretto (`parentIdsSet(sfide)`), `isContainerBoss(sfida, pSet)` è `true` a meno che l'utente attivi esplicitamente `sfida.bossCountOwnStudio = true`.
   - Un Boss contenitore conta sempre le **proprie fonti** (`fonti`) ed eventuali **esercizi target** (`eserciziMinimi`), mentre azzera le proprie `oreStimate` teoriche nei calcoli di `sintesiEngine`, `materiaMeta` e `studyPlanner` perché lo studio teorico vive nei sotto-argomenti.
2. **Ereditarietà fonti Padre → Figli (`resolveEffectiveSources`)**:
   - Se un sotto-argomento non ha fonti proprie, risale la catena `parentId` fino al Boss del capitolo.
   - `DebriefModal` / `FOCUS_COMPLETED`, `ManualSessionModal` e `NodeDetailPanel` (`UPDATE_INHERITED_FONTI`) aggiornano direttamente `sourceOwnerId` (il Boss), tenendo però i minuti di Focus sul sotto-argomento studiato (che risalgono nel rollup del Boss).
3. **Promemoria d'esame & Error Log**:
   - `sfida.examReminders[]` conserva note brevi (`text`, `pinned`, `done`), raccolte e filtrate da `errorNotebook.js`.
   - `sfida.esercizi[].errorTags[]` registra fino a 5 tag di errore per generare la Checklist Pre-Scritto.
4. **Autopilot Anti-Burnout**:
   - `settings.recoveryDayKey === todayKey` riduce la capacità pianificata odierna al **35%** (`computeStudyPlan({ recoveryDay: true })`) ridistribuendo il residuo sui giorni successivi.
5. **Google Calendar Bidirezionale senza scadenza token (V47)**:
   - **Import & Anti-Loop (`isEventExcluded`)**: esclude sempre gli eventi generati da ArachnoForge (`afManaged`, calendario `ArachnoForge · Studio`, tag `[AF_UID:`), oltre a calendari e parole chiave ignorate dall'utente.
   - **Capacità reale (`calibration.capacityForDate`)**: quando `settings.googleCalendar.subtractBusyFromCapacity` è attivo, gli impegni reali fusi senza doppio conteggio riducono la capacità del giorno in modo trasparente (`calendarDeductionHours`).
   - **Export idempotente (`buildCalendarExportPayload` + `ArachnoForgeCalendarBridge.gs`)**: crea e mantiene il calendario secondario dedicato `ArachnoForge · Studio`, incastrando blocchi studio negli slot liberi attorno agli impegni reali e alle lezioni Campus, più gli appelli scritto/orale, usando UID deterministici (`af_uid`).
