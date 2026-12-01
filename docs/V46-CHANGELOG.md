# ArachnoForge V46.0.0 — Upgrade Personale Ingegneria Aerospaziale

## 1. Architettura, Ordine & Schema `15.0.0`
- **Modularizzazione Reducer & Context**:
  - `src/state/reducer.js` snellito e organizzato in handler di dominio (`src/state/handlers/{materieHandlers,sfideHandlers,campusHandlers,focusHandlers,profileHandlers}.js`, `src/state/reducerShared.js`, `src/state/v46Handlers.js`).
  - `src/context/useArachnoDerived.js` estratto da `ArachnoForgeContext.jsx`.
  - Documentazione tecnica aggiornata in `docs/ARCHITECTURE.md`.
- **Retrocompatibilità Schema `15.0.0`** (`src/data/defaultSchema.js`):
  - Migrazione automatica e non distruttiva sui salvataggi esistenti per `suit: 'paper'`, `recoveryDayKey`, `bossCountOwnStudio`, `relatedNodes`, `examReminders`, e `errorTags` opzionali su `esercizi`.

## 2. "Nodi Vivi & Comunicanti" (`src/utils/nodeGraph.js`)
- **Zero Doppio Conteggio Boss ↔ Figli**: i nodi contenitore (`isContainerBoss`) non sommano più le proprie ore teoriche sopra a quelle dei sotto-argomenti in `sintesiEngine`, `materiaMeta`, `studyPlanner` e `NodeDossierCard` (salvo opt-in esplicito `bossCountOwnStudio`).
- **Ereditarietà & Avanzamento Fonti Padre ↔ Figli**: se un sotto-argomento non ha fonti proprie, eredita quelle del Boss (`resolveEffectiveSources`) e permette di snellire pagine / aggiornare appunti direttamente dal dettaglio del figlio, dal `DebriefModal` e da `FocusZenOverlay`, aggiornando il Boss in tempo reale.
- **Azioni 1-Clic Capitolo Boss**: `Distribuisci risorse ai figli` e `Accorpa tutto sul Boss` con supporto Undo immediato.
- **Rollup Capitolo**: la card del Boss nello Skill Tree e il Dossier aggregano ore Focus complessive (proprie + figli), avanzamento fonti, esercizi svolti/target e stato memoria FSRS.
- **Rete tra Nodi & Backlink**: collegamenti trasversali dentro e tra materie (`relatedNodes`) con indice inverso automatico (`buildBacklinkIndex`, "Richiamato da") e salto 1-clic.

## 3. Estetica "Calm Precision", PC & iPad Air 11" + Paper Lab
- **Split-Pane Adattivo (`QuadrantHub` + `NodeDetailPanel`)**: su Desktop (`1440×900`) e iPad Air 11" landscape (`1180×820`, `>= 1024px`) il dettaglio argomento vive in un pannello laterale sticky con 3 tab puliti (`Panoramica & Pratica`, `Appunti & Formule`, `Fonti & Rete`); sotto i 1024 px (iPad portrait `820×1180` e mobile) usa un `Drawer` ampio e scorrevole.
- **Toolbar Skill Tree**: ricerca istantanea, filtri (`Tutti`, `Da studiare`, `In corso`, `Ostici`, `Senza es.`) e controlli `Espandi tutto` / `Comprimi tutto`.
- **NoteViewer 2.0 con KaTeX (`MathText.jsx`)**: rendering nativo di formule inline `$...$` e blocco `$$...$$` con interruttore interattivo **Copri formule** per active recall.
- **Tema Chiaro `Paper Lab`** (`CoreConfig.jsx`, `body[data-theme='paper']` in `src/index.css`): tema ad alto contrasto e superficie leggera per studio diurno / iPad.
- **Modalità Focus Zen Full-Screen (`FocusZenOverlay.jsx`)**: vista pulita da leggio con cronometro, `+1 Esercizio`, `+1 Pagina snellita` (anche su fonti ereditate dal Boss) e `+ Nota d'esame`.

## 4. Note d'Esame, Quaderno Errori & Autopilot (`src/utils/errorNotebook.js`)
- **Da ricordare & Errori (`ExamRemindersPanel.jsx`)**: bacheca per materia con Checklist Pre-Scritto, tagging errori (`IPOTESI`, `SEGNO`, `UNITA`, `IMPOSTAZIONE`, `CALCOLO`) in `DebriefModal` ed `EserciziLogger`, note fissabili, spuntabili e collegate ai nodi.
- **Giornata No / Ricalibra & Exam Sprint Shield (`MissionControl`, `SessionPlan`)**: toggle 1-clic al 35% di capacità giornaliera senza rovinare il piano, avviso sprint sotto i 7 giorni dall'esame e barra collassabile "Da ricordare oggi".

## 5. V46.1 — Rifiniture Full-Stack, iPad Air 11" & Seconda Passata Ordine
- **Sessione Manuale allineata ai "Nodi Vivi"** (`ManualSessionModal.jsx`, `v45Handlers.js`): supporto diretto alle fonti ereditate dal Boss (`sourceOwnerId`), tagging errori negli esercizi offline (`errorTags`) e nota rapida d'esame (`examReminderText`), con Undo completo.
- **K.A.R.E.N. Orale & Dossier V46** (`OralExamModal.jsx`, `dossierPatch.js`): le interrogazioni orali e il Dossier Strategico includono ora collegamenti tra nodi/backlink, promemoria attivi e errori ricorrenti degli esercizi, con rendering KaTeX anche dentro domande e punti chiave dell'orale.
- **Ergonomia iPad Air 11" & PWA**: Screen Wake Lock automatico in Focus Zen (`FocusZenOverlay.jsx`), sincronizzazione dinamica di `theme-color`/`color-scheme` per `Paper Lab` in `App.jsx`, etichette tipo-fonte leggibili (`ForgiaAppunti.jsx`) e navigazione da tastiera nello Split-Pane (`/`, `↑`/`↓`, `Esc`).
- **Foglio Pre-Esame Esportabile** (`examSheetExport.js`, `ExamRemindersPanel.jsx`): pulsante **Stampa / PDF** e **Copia Markdown** con errori ricorrenti, note critiche ed estratto formule dai nodi.
- **Modularizzazione UI & Context**: estratti `useArachnoActions.js`, `MissionHeroCards.jsx`, `MateriaFormModal.jsx`, `SfidaFormModal.jsx`, `CorePrimitives.jsx` e `AppearanceSection.jsx`.
