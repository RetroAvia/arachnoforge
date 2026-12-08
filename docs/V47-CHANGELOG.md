# ArachnoForge V47.0.0 — Integrazione Bidirezionale Google Calendar, Audit & Polish

## 1. Integrazione Bidirezionale Google Calendar (Zero Scadenza Token)
- **Architettura Personale Sicura**:
  - **Google Apps Script Bridge** (`docs/google-calendar/ArachnoForgeCalendarBridge.gs`): legato al tuo account Google senza client OAuth da rinnovare ogni settimana, protetto da segreto condiviso (`AF_SHARED_SECRET`).
  - **Supabase Edge Function** (`supabase/functions/google-calendar-bridge/`): autentica la sessione JWT Supabase + allowlist, custodisce `GCAL_APPS_SCRIPT_URL` e `GCAL_SHARED_SECRET` lato server, con logica pura testabile (`_logic.ts`, `_logic.test.ts`).
  - **Guida Setup 5 Minuti** (`docs/GOOGLE-CALENDAR-SETUP.md` + copia 1-clic in `Karen OS Settings › Google Calendar`).
- **Schema `16.0.0` Retro-Compatibile (`src/data/defaultSchema.js`)**:
  - Migrazione sicura e non distruttiva per `settings.googleCalendar` e cache locale `googleCalendar`, preservando al 100% ore, FSRS, appunti, esercizi e cronologia dai profili `<= 15.0.0`.
- **Import Intelligente & Planner (`src/utils/googleCalendar.js`, `calibration.js`, `studyPlanner.js`, `quotaEngine.js`)**:
  - Importa gli impegni dei prossimi 7–14 giorni mostrandoli in **Mission Control** (`CalendarAgendaStrip.jsx`) e nella timeline di **Web-Swing Route** (`SessionPlan.jsx`).
  - Interruttore opzionale **"Sottrai impegni dalla capacità di studio"** con peso configurabile (`50%`, `75%`, `100%`), gestione eventi "tutto il giorno" (`Ignora`, `50%`, `Occupato`), merge degli intervalli sovrapposti, ignoramento automatico eventi "Free" (`isBusy === false`), filtro calendari e parole chiave, e **guardia anti-loop** sul calendario `ArachnoForge · Studio`.
- **Export Idempotente su Calendario Secondario (`ArachnoForge · Studio`)**:
  - Crea e mantiene un calendario secondario dedicato senza toccare i calendari personali.
  - Incastra i blocchi studio di oggi + prossimi giorni negli **slot liberi** (`findFreeSlotsForDay`) attorno a impegni Google Calendar reali e lezioni Campus (con buffer di 15 min e pausa pranzo morbida 13:00–14:00), più tutti gli appelli d'esame (scritto e orale).
  - Riconciliazione idempotente per `af_uid` (zero duplicati), con controlli chiari in UI: **Sincronizza ora**, **Verifica connessione**, **Auto-sync leggera**, **Ricostruisci calendario** e **Pulisci eventi app**, oltre alla vista anteprima **"Incastro orario export"** in `Web-Swing Route`.

## 2. Audit Completo, Bug-Hunting & Upgrade "Senza Limiti"
- **Tema Chiaro `Paper Lab` rifinito (`tailwind.config.js`, `src/index.css`, `Sidebar.jsx`, `CommandPalette.jsx`)**:
  - Variabili CSS reali per `line`, `line-strong`, `fg`, `fg-muted`, `fg-subtle`; contrasto corretto per tutti i badge (`green`, `cyan`, `violet`, `amber`, `slate`), bottoni quiet/hover, barre progresso, bordi e testi secondari in modalità chiara.
  - Nuovo pulsante rapido **Giorno / Notte (`Paper Lab` ↔ ultima tuta scura)** nella Sidebar, nella barra mobile e nella Palette Comandi (`Ctrl K`).
- **Web-Swing Route (`SessionPlan.jsx`)**:
  - Risolto il bug per cui nei giorni con un esame le barre di studio pianificate venivano nascoste; ora mostra sia la bandierina d'esame sia eventuali ore di studio residue e gli impegni Calendar.
  - Aggiunto `SessionPlan` al precaricamento in background (`App.jsx`) e allineato `oggi` a `planInputs.todayKey` per il rollover a mezzanotte.
- **KaTeX & Active Recall (`mathTokenizer.js`, `MathText.jsx`)**:
  - Nuovo scanner dedicato che preserva `\$` letterale senza catturare formule successive e resetta lo stato `revealed` dei singoli blocchi quando si riattiva **"Copri formule"**.
- **Focus Zen & Flussi Critici (`FocusZenOverlay.jsx`, `MissionControl.jsx`, `DebriefModal.jsx`, `ManualSessionModal.jsx`, `v45Handlers.js`, `NodeDetailPanel.jsx`)**:
  - Scorciatoia `Spazio` (pausa/riprendi) e drawer inline **Promemoria nodo (con KaTeX)** dentro `FocusZenOverlay` per il leggio iPad.
  - Fix alone CSS del Tactical Timer (`rgb(var(--af-attack-rgb) / 0.14)`), coerenza fonti ereditate dal Boss in `modoConsigliato` e `DebriefModal` (anche con sole `pagineAppunti`), allineamento `FATIGUE_STAMINA_THRESHOLD` in `ManualSessionModal`/`v45Handlers`, rollback completo di `pagineAppunti` in `DELETE_MANUAL_SESSION`, e reset bozze in `NodeDetailPanel` al cambio argomento.
