# ArachnoForge V45 — Stark-Web OS V45: Sessioni Manuali, Ripartizione a 3 Vie, Telemetria Nodi & Intelligence Bridge

Aggiornamento maggiore architetturale, funzionale ed estetico (schema `14.0.0`, cache PWA `af-v45-1`).

---

## 1. Fix & Affidabilità

- **HashRouter & Query Sandbox (`/#/...?sandbox=1`)**:
  - `parseHashRoute()` in `src/hooks/useArachnoForgeRouter.js` separa correttamente i parametri di query prima di validare la rotta.
  - `isSandboxInLocation()` + latch in `sessionStorage` in `src/utils/adminOverride.js` rilevano `?sandbox=1` anche dentro `window.location.hash` e mantengono la modalità Sandbox durante la navigazione.
- **Boss Fight (`src/pages/BossFight.jsx`)**:
  - Risolta la closure stantia di `remainingSeconds` allo scadere del timer passando esplicitamente `remainingOverride = 0` dal tick, con calcolo live da `endTimestampRef` e guardia anti-doppia chiusura `roundSettledRef`.

---

## 2. Registrazione Sessioni Manuali & Timer Studio / Ripasso

- **Sessioni Manuali / Offline (`ManualSessionModal.jsx`, `LOG_MANUAL_SESSION` / `UNDO_MANUAL_SESSION`)**:
  - Registrazione a posteriori da **Mission Control**, **Star Log** e **Command Palette** (`Studio`, `Sintesi`, `Esercizi`, `Ripasso`).
  - Assegna XP standard e aggiorna i contatori del nodo (`focusMinutes`, `focusMinutesStudio`, `minutiEsercizi`, `pagineSnellite`, `esercizi`), la quota di oggi se la data coincide con oggi, e ricalcola in sicurezza lo streak retroattivo, con flag `manual: true` in `starLog` e senza moltiplicatori live (Flow State / Overdrive / Spider-Sense). Undo immediato dal toast.
- **Gestione completa sessioni manuali**:
  - Possibilità di eliminare a posteriori qualunque sessione `Manuale` da [StarLog.jsx](file:///C:/Progetti/Arachnoforge%20-%20Copy/arachnoforge-build/src/pages/StarLog.jsx) (`DELETE_MANUAL_SESSION` con ripristino di XP, minuti e log esercizi + toast **Annulla**).
  - I ripassi manuali registrati su una data passata datano correttamente la memoria FSRS alla data della sessione (senza sovrascrivere eventuali ripassi più recenti).
- **Timer Automatico Studio vs Ripasso (`MissionControl.jsx`)**:
  - Il selettore del Tactical Timer ora include anche nodi `COMPLETED`: selezionando un nodo completato passa automaticamente in modalità **Ripasso breve** usando i minuti calibrati di `calibration.reviewMinutes`. Sui nodi attivi è disponibile una pillola rapida `Sintesi / Studio / Esercizi / Ripasso`.

---

## 3. Ripartizione 3 Vie, Esercizi Minimi & Calibrazione Ritmo

- **3 Pilastri in Web-Matrix e Planner (`sintesiEngine.js`, `studyPlanner.js`, `nowTarget.js`, `MateriaHeader.jsx`)**:
  - Scomposizione chiara tra **Sintesi (`S`)**, **Studio Teorico (`T`)** ed **Esercizi (`E`)**, con risalto visivo e pianificazione dedicata per le materie con `haProvaScritta`.
  - Migrazione idempotente schema **v14.0.0**: i minuti `ESERCIZI` vengono separati da `focusMinutesStudio` (`minutiEsercizi`) senza doppi conteggi.
- **AI Index Matrix & `eserciziMinimi` (`aiIndexParser.js`, `AiIndexMatrixModal.jsx`, `QuadrantHub.jsx`, `StudyTools.jsx`)**:
  - `buildAiIndexPrompt` richiede anche `eserciziMinimi` per gli argomenti con compiti/calcoli.
  - Campi dedicati in creazione/modifica nodo e barra di avanzamento target in `EserciziLogger` (somma di tutti i log esercizi del nodo).
- **Calibrazione Ritmo Esercizi & Bias Stime (`calibration.js`, `CoreConfig.jsx`)**:
  - Nuovo `computeExerciseMinutes(starLog)` globale e per materia (`exerciseMinutesByMateria`, min 3 campioni, default `15 min`).
  - Snapshot automatico di `oreEffettiveStudio` al completamento del nodo (`COMPLETE_SFIDA`) preservando `oreStimate` per `computeEstimateBias`.
  - Settima tessera di telemetria in `CoreConfig`: **Ritmo esercizi**.

---

## 4. Telemetria & Dossier Automatico del Nodo

- **Friction Automatica (`friction.js` — `computeNodeFriction`)**:
  - Incrocia esiti quiz, valutazione Spider-Sense, interruzioni timer, tentativi extra sui nodi e stabilità mnemonica FSRS senza input manuali.
- **Dossier Vivo (`nodeTelemetry.js`, `NodeDossierCard.jsx`, `SkillTreeNodes.jsx`)**:
  - Carta d'identità bento 2×2 nel dettaglio argomento (ore totali divise per Studio/Ripasso/Esercizi + confronto vs stima, Osticità automatica, Esercizi svolti/target, FSRS & Mastery) + micro-pillole discrete nelle righe dello Skill Tree.

---

## 5. K.A.R.E.N. Intelligence Bridge (Zero-API + Gemini BYOK)

- **Dossier & Patch (`dossierPatch.js`, `IntelligenceBridgeModal.jsx`, `APPLY_INTELLIGENCE_PATCH`)**:
  - Esporta/copia un *Dossier Accademico* completo da dare a Claude, ChatGPT o Gemini.
  - Importa patch strutturate `arachnoforge-patch-v1` con validazione rigorosa a **whitelist** (`update_node`, `add_node`, `append_note` che accoda senza sovrascrivere gli appunti, `update_materia`, `update_settings`, `set_tomorrow_plan`), anteprima con spunte per singola modifica, backup preventivo automatico `PRE_PATCH` su IndexedDB e pulsante **Annulla**.
- **BYOK Gemini Free Tier (`geminiByokClient.js`, `CoreConfig.jsx`)**:
  - Supporto opzionale per chiave API personale Google AI Studio salvata **solo in `localStorage`** (mai inclusa nello stato applicativo né negli export JSON) per analisi one-click diretta dal modale con badge del modello usato.
- **Allineamento Edge Function (`supabase/functions/karen-oracle/`)**:
  - `sanitizePlanContext` e prompt di `karen-oracle` ricevono ora anche `esercizi_hours` (`esercizi_oggi`) dal piano del giorno.
  - Rimosse le vecchie cartelle duplicate legacy fuori da `src/` e modularizzati i gestori V45 in `src/state/v45Handlers.js`.

---

## 6. Upgrade Estetico Stark-Web OS V45

- Rivisitazione grafica trasversale (`src/index.css`, `Sidebar.jsx`, `PageHeader.jsx`, `Modal.jsx`, `MissionControl.jsx`, `MateriaHeader.jsx`, `NodeDossierCard.jsx`, `CoreConfig.jsx`) con micro-griglia atmosferica, card hero speculari con padding coerente e bordo ottico bicolore, bento tile 2-righe ad alto contrasto, controlli segmentati a larghezza uniforme, badge di stato puliti e ring del timer con ghiera a tacche, compatibile con tutte e 4 le suit e con modalità `Effetti leggeri`.
- **Navigazione & App Shell**: sidebar raggruppata in 3 sezioni (`Studio & Piano`, `Esame & Analisi`, `Sistema`) con sottotitoli operativi, header sticky mobile (`h-14`) con anti-sovrapposizione in `App.jsx`, sostituzione del `<select>` BYOK in `CoreConfig.jsx` con `Dropdown` HUD e styling `select.ds-input` dedicato.

---

## 7. Anno/Semestre, Arricchimento Argomenti IA e K.A.R.E.N. Ingegneria Aerospaziale

- **Anno & Semestre per ogni Materia** (`vanvitelliCourseMap.js`, `defaultSchema.js`, `reducer.js`, `QuadrantHub.jsx`, `MateriaHeader.jsx`, `MateriaList.jsx`):
  - Selezione anno (`1°..5°`) e semestre (`1° sem.`, `2° sem.`, `Annuale`) anche per nuove materie o materie modificate; archiviazione automatica sotto la relativa sezione d'anno nel Web-Matrix.
- **Arricchisci Argomenti Esistenti con l'IA** (`aiEnrichNodes.js`, `AiEnrichNodesModal.jsx`, `v45Handlers.js`, `ArachnoForgeContext.jsx`):
  - Popolamento in blocco di `eserciziMinimi`, `oreStimate`, `difficulty`, `obiettivo` e `pagineAppuntiPreviste` su nodi pre-esistenti (via Gemini BYOK 1-clic o prompt esterno), con anteprima diff, guardia `Solo campi mancanti` e Undo atomico a 10 secondi.
- **Appunti, Quiz Flashcard & Orale Sprint** (`aiNotes.js`, `AiNotesModal.jsx`, `NoteViewer.jsx`, `StudyTools.jsx`, `OralExamModal.jsx`, `supabase/functions/karen-oracle/`):
  - Tre densità di appunti IA (`Scheda rapida` default, `Focus scritto`, `Completo orale`) e visualizzatore strutturato `NoteViewer` (box `Formulario`, rail `Trappole`, Q&A cliccabili espandibili).
  - Quiz nodo con modalità `Sprint 3` (default), vista `Flashcard` 1-alla-volta, pulsante `Da appunti` a **0 chiamate API** (`extractFlashQuestionsFromNotes`) e fallback Gemini BYOK.
  - Interrogazione orale con schermata di setup `Sprint · 3 domande` + `A voce (rapido)` predefiniti, selettore fino a 5 argomenti e fallback Gemini BYOK.
