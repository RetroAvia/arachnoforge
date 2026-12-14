# ArachnoForge V48.0.0 — Studio a Pagine, Zero Penalita Tempo Stimato & Ripartizione Boss ↔ Sotto-Argomenti

## 1. Tracking Pagine di Teoria (`pagineStudiate`) & Zero Seat-Time Penalty
- **Nuovo campo `pagineStudiate` (`src/utils/skillTree.js`, `src/data/defaultSchema.js`)**:
  - Traccia l'avanzamento reale delle pagine di teoria studiate sui nodi (retro-compatibile con i salvataggi V47: i nodi già `COMPLETED` ereditano le proprie `pagineAppunti`, quelli aperti partono da `0`).
  - Un nodo con `pagineStudiate > 0` entra automaticamente nello stato `IN_PROGRESS`.
- **Residuo basato sull'output reale (`src/utils/sintesiEngine.js`)**:
  - Quando il nodo ha pagine di teoria assegnate (`pagineStudioTarget > 0`) e `pagineStudiate > 0`, `oreStudioResidueNette` scala in proporzione alle pagine mancanti e **scende a `0` appena tutte le pagine sono coperte (`teoriaPagineCompletate`)**, eliminando le finte ore residue se si studia più velocemente della stima iniziale.
- **Exam Readiness & Calibrazione (`src/utils/examReadiness.js`, `src/utils/calibration.js`)**:
  - `computeExamReadiness` esclude i nodi Boss contenitore (`isContainerBoss`) dalla copertura per evitare doppi conteggi e misura la copertura dei nodi aperti con pagine usando `pagineStudiate / pagineStudioTarget`.
  - `computePagesPerHour` apprende il ritmo reale (pagine/ora) anche dalle singole sessioni `STUDIO` registrate nello `starLog`.
- **Telemetria & "Adesso" (`src/utils/nodeTelemetry.js`, `src/utils/nowTarget.js`, `src/pages/StarLog.jsx`)**:
  - `computeNodeTelemetry` riconosce `pagineStudiate > 0` come lavoro avviato e mostra le pagine residue in `readyGapText`.
  - `pickNode` riconosce i nodi avviati anche tramite `pagineStudiate > 0` e privilegia quelli con pagine ancora aperte.
  - `StarLog` mostra `+N pag.` e il numero di sotto-argomenti ripartiti nelle voci della cronologia.

## 2. Ripartizione Automatica Boss → Sotto-Argomenti
- **`allocateSessionAcrossChildren` & `computeBossRollup` (`src/utils/nodeGraph.js`)**:
  - Ripartisce esattamente i minuti di una sessione avviata sul Boss sui sotto-argomenti lavorati in proporzione alle pagine studiate (o in parti uguali per i nodi senza pagine), evitando che il tempo resti bloccato sul contenitore Boss.
  - `computeBossRollup` aggrega `pagineStudiate / pagineStudioTarget` dei sotto-argomenti senza doppio conteggio.
  - `planDistributeBossToChildren` distribuisce anche le `pagineAppunti` residue dal Boss ai figli (`v46Handlers.js`).
- **Reducer & Timer (`useFocusTimer.js`, `focusHandlers.js`, `sfideHandlers.js`, `v45Handlers.js`, `MissionControl.jsx`)**:
  - Inoltro completo dal timer al reducer di `pagineStudiate`, `bossAllocations`, `sourceOwnerId`, `errorTags` ed `examReminderText`.
  - Supporto completo di `pagineStudiate` e `bossAllocations` sia nelle sessioni live (`FOCUS_COMPLETED`) sia in quelle manuali (`LOG_MANUAL_SESSION` / `DELETE_MANUAL_SESSION` con rollback integrale).

## 3. Interfaccia Web-Matrix, Debriefing & Focus Zen
- **`DebriefModal.jsx` & `ManualSessionModal.jsx`**: input pagine di teoria su nodo singolo (con pulsanti rapidi `+1`, `+2`, `+5`, `Tutte` e chiusura 1-clic a pagine coperte) e ripartizione per sotto-argomento quando la sessione è su un Boss.
- **`FocusZenOverlay.jsx`**: contatore `Teoria: X/Y pag.` e pulsante touch `+1 Pagina studiata` dal leggio.
- **`SkillTreeNodes.jsx`, `NodeDossierCard.jsx`, `ForgiaAppunti.jsx`, `NodeDetailPanel.jsx`, `QuadrantHub.jsx`**:
  - Pill `X/Y pag.` su sotto-argomenti e rollup Boss (senza duplicare i badge propri sui Boss).
  - Barra rapida **Avanzamento teoria** nel pannello dettaglio e avvio Focus diretto sul prossimo sotto-argomento aperto dai Boss bloccati.

## 4. V48.0.1 & V48.1.0 — Rollup Esatto Boss ↔ Figli & Integrazione Pagine ↔ FSRS Spider-Sense
- **V48.0.1 (`sintesiEngine.js`, `QuadrantHub.jsx`, `NodeDetailPanel.jsx`)**:
  - `pagineStudioTarget` usa le pagine reali (`pagineAppunti`) senza lasciarsi gonfiare da `pagineAppuntiPreviste` stantie su nodi senza fonti; aggiunto elenco cliccabile dei sotto-argomenti nella Panoramica del Boss.
- **V48.1.0 (`DebriefModal.jsx`, `ManualSessionModal.jsx`, `NodeDetailPanel.jsx`, `SkillTreeNodes.jsx`, `NodeDossierCard.jsx`)**:
  - **Auto-suggerimento chiusura prima passata**: raggiungendo il 100% delle pagine in `STUDIO` (sia nel Debriefing sia nella Sessione Manuale, su nodo singolo o sui figli di un Boss), la chiusura per avviare FSRS Spider-Sense viene proposta già attiva con la data reale del 1° ripasso (sempre disattivabile con un tap).
  - **Nessun argomento nel limbo**: badge `Avvia ripassi` sulle righe con 100% pagine ancora `IN_PROGRESS`, CTA diretta **Avvia ripassi (Completa)** nel pannello dettaglio e avviso di richiamo nel Dossier dopo 4+ giorni di fermo su pagine parziali.
