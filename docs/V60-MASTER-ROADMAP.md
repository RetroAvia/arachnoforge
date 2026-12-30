# ArachnoForge V60 "Next" — Master Blueprint & Roadmap

> **Cos'è**: Master Blueprint e roadmap architetturale in 6 Milestone di ArachnoForge V60 "Next" (Focus OS progressivo, estetica Aerospace Instrument, motore anti-procrastinazione, Palestra Esercizi, Grafo Carriera e refactor performance).

## 1. Diagnosi Iniziale (Stato V55 → Perché Serve la V60)

- **Punti di forza da preservare**: i motori matematici puri in `src/utils/` (`studyPlanner.js`, `sintesiEngine.js`, `calibration.js`, `spiderSense.js`, `googleCalendar.js`, `ankiBridge.js`, `starLogAnalytics.js`) sono modulari, testati (**811 unit test verdi**) e senza dipendenze circolari. Anche il sync Cloud Supabase, MFA TOTP e l'architettura Edge Functions (`karen-oracle`, `google-calendar-bridge`, `os-bridge`) sono solidi.
- **Debito strutturale (effetto "grande bozza mai sbocciata")**:
  - **10 pagine in sidebar** con sovrapposizioni cognitive (*Route* / *Campus* / *Multiverse* e *StarLog* / *Telemetry* / *Armory*).
  - **6 file monolitici** tra `1.298` e `1.589` righe (`QuadrantHub.jsx`, `CoreConfig.jsx`, `StarLog.jsx`, `NodeDetailPanel.jsx`, `MissionControl.jsx`, `Campus.jsx`).
  - **Context globale pesante**: `useArachnoDerived.js` (`551` righe) ricalcola gran parte delle metriche derivate in blocco, incluso un `nowTick` periodico.
  - **Bundle & CSS stratificati**: `index.js` iniziale ~`322 KB`, CSS totale ~`114 KB` ricco di patch/override per Paper Lab.
- **Cause reali di procrastinazione (analisi cartella UNI)**:
  - Materiali universitari reali dispersi tra PDF monolitici (`Fondamenti di Fisica` 165 MB, `Analisi 1` 80 MB, 4 volumi `Marcellini-Sbordone`), decine di PDF UUID in GoodNotes e `.gdoc` su Drive.
  - Assenza di un **puntatore chirurgico** al prossimo micro-passo ("quale file e quale pagina apro adesso?").
  - Sovraccarico visivo in Home (15+ strip/widget/badge) e meccaniche punitive che alimentano senso di colpa e attrito iniziale.

---

## 2. Le 11 Decisioni Architetturali & UX Bloccate (`/grill-me`)

| # | Area | Decisione V60 |
|---|---|---|
| 1 | **Modello Mentale** | **Focus OS progressivo**: Home `Oggi` ultra-pulita centrata su 1 sola azione immediata a zero attrito; potenza profonda nelle viste secondarie. |
| 2 | **Estetica & Linguaggio** | **Precision Tech con DNA Arachno sottile** — Concept A **"Aerospace Instrument" (Linear × Flight Deck)**: superfici opache stratificate a 3 livelli, hairline `1px`, tipografia geometrica + mono tabulare `.ds-num`, un solo accento dominante per schermata, etichette UI chiare in italiano. |
| 3 | **Architettura Navigazione** | **4 Pilastri Core + Impostazioni + `Ctrl+K`**: `Oggi` · `Materie` (*Argomenti & Risorse*, *Simulatore Esami*) · `Piano & Calendario` (*Tabella di Marcia*, *Lezioni & Appelli*, *Scenari What-If*) · `Analisi & Energia` (*Storico & Bilancio*, *Readiness & Energia*, *Traguardi & Suit*) · `Impostazioni`. |
| 4 | **Motore Anti-Procrastinazione** | **Ignition 5 Minuti** (0 decisioni) + **Sblocca Blocco / Friction Triage** (Noia / Difficoltà / Paralisi / Stanchezza) + **Modalità Tunnel** (anti-dispersione) + **Rituale Chiusura Serale 30s** ("Domani riparto da ___"). |
| 5 | **Ponte Materiali UNI** | **Solo metadati leggeri**: nome file/libro + intervallo pagine + prossimo passo chirurgico (zero PDF viewer pesante, zero OAuth Drive). |
| 6 | **Gamification Snella** | **3 Pilastri ad alta dopamina e zero colpa**: (1) Momentum/Streak flessibile (anche 5 min di Ignition salvano il ritmo), (2) Livello/XP + Missioni micro-vittorie, (3) Trofei & sblocchi estetici (Suit/suoni). Ritiro progressivo di Stamina punitiva, Blood Pact, Carnage clutter e Token complessi. |
| 7 | **Nuove Feature Core** | **K.A.R.E.N. Scompositore** (3–6 micro-step da 10–15 min) · **Palestra Esercizi & Quaderno Errori** (4 livelli autonomia + Checklist Pre-Esame 48h) · **Piano Interattivo + What-If Live** · **Chiusura Serale → Ignition** · **Grafo Interattivo Carriera & Argomenti**. |
| 8 | **Dispositivi Target** | **Desktop-first + iPad Split View Companion** (affiancato a GoodNotes via CSS Container Queries `@container stage`) + **Mobile rapido** (Bottom Nav `44px+`). |
| 9 | **Sistema Temi** | **4 temi su token semantici nativi**: Dark Obsidian (`classic`, default), Paper Lab (`paper`), Symbiote (`symbiote`), 2099 (`2099`). |
| 10 | **Strategia Ingegneristica** | Evoluzione strutturale **in-place** in 6 Milestone, 100% retrocompatibile coi dati Supabase esistenti (`schema 16.0.0 → 17.0.0` opzionale/additivo). |
| 11 | **Strategia Git** | Branch dedicato **`v60-next`** con `main` sempre stabile e intatto; merge su `main` solo a Milestone verificata. |

---

## 3. Roadmap Operativa — 6 Milestone

### Milestone 1 — Foundation: Design System "Aerospace Instrument" & Shell 4+1 *(COMPLETATA — `47684a2`)*
- **Obiettivo**: dare subito maturità estetica, contrasto nativo e navigazione ultra-chiara senza rompere alcuna feature o test esistente.
- **File target**:
  - `index.html`, `src/styles/tokens.css`, `src/styles/components.css`, `src/styles/paper-theme.css`, `src/styles/utilities.css`
  - `src/hooks/useArachnoForgeRouter.js` (`PILLARS`, `getPillarForRoute`, `getRouteMeta`, alias italiani)
  - `src/components/PillarSubNav.jsx` (nuovo — WAI-ARIA arrow keys + contatori)
  - `src/components/Sidebar.jsx` (sidebar `248px` a 4+1 pilastri, `MomentumCard` pulita, header mobile compatto, Bottom Nav mobile)
  - `src/components/CommandPalette.jsx`, `src/components/CommandPaletteDialog.jsx`, `src/components/PageHeader.jsx`, `src/App.jsx`
  - `src/hooks/useArachnoForgeRouter.test.js` (nuovi unit test)
- **Criteri di verifica**: `npm run check` exit `0` (0 errori ESLint, tutti i test verdi incl. `v53.test.js` e nuovi test router, build Vite pulita), verifica token Dark Obsidian / Paper Lab / Symbiote / 2099 e safe-area Bottom Nav mobile.

### Milestone 2 — Performance & State Engine *(COMPLETATA — `7ea35de`)*
- **Obiettivo**: velocizzare il runtime, eliminare re-render superflui e preparare lo schema dati V60.
- **Interventi**:
  - Spezzare `useArachnoDerived.js` (`551` righe) in slice/selettori granulari (`useStudyPlanSlice`, `useCampusSlice`, `useAnalyticsSlice`, `useMomentumSlice`), rimuovendo `nowTick` globale in favore di tick localizzati dove realmente necessario.
  - Ottimizzare `usePrecaricaPagine()` in `App.jsx`: precaricare solo le rotte primarie vicine anziché tutte le 10 pagine in blocco.
  - Tagliare il peso di `index.js` e riorganizzare gli import lazy di modali/utility pesanti.
  - Migrazione additiva **schema `16.0.0 → 17.0.0`** (`defaultSchema.js`) retrocompatibile con Supabase:
    - `sfida.nextStepHint` (stringa breve: es. *"Marcellini-Sbordone · pp. 84–92"*)
    - `sfida.microSteps[]` (`{ id, label, estMin, done }`)
    - `sfida.exerciseTypes[]` (`{ id, name, autonomy: 'BLOCKED'|'AIDED'|'SOLO'|'TIMED', lastPracticedAt }`)
    - `profile.eveningShutdown` (`{ dateKey, nextAction, materiaId, sfidaId, mood }`)
    - `profile.momentum` (calcolo flessibile anti-colpa: anche 5 min salvano il ritmo)
- **Criteri di verifica**: test migrazione `16 → 17` idempotente, `npm run check` verde, riduzione misurabile di re-render e chunk iniziale.

### Milestone 3 — Nuova Home "Oggi" Anti-Procrastinazione *(COMPLETATA — `66b33d7`)*
- **Obiettivo**: abbattere la frizione di avvio a zero e decomporre `MissionControl.jsx` (`1.403` righe → moduli `< 250` righe).
- **Nuovi moduli (`src/pages/today/`)**:
  - `TodayView.jsx` (shell leggera) + `IgnitionHeroCard.jsx` (1 solo bottone gigante **Avvio 5 Minuti** + prossimo passo chirurgico).
  - `FrictionTriageModal.jsx` (**Sblocca Blocco**: Noia → 10m esercizi; Difficoltà → spezza in micro-step con K.A.R.E.N.; Paralisi → scegli il primo passo da 5m; Stanchezza → modalità recupero protettiva).
  - `TunnelFocusOverlay.jsx` (**Modalità Tunnel** ottimizzata anche per **iPad Split View** `@container stage`: solo timer, checklist 3–6 micro-step, cattura rapida dubbio/errore e puntatore risorsa).
  - `EveningShutdownModal.jsx` (**Rituale Chiusura Serale 30s**: salva in 1 riga da dove ripartire domani → alimenta automaticamente `IgnitionHeroCard`).
- **Criteri di verifica**: flusso completo *Ignition 5m → Prosegui/Ferma senza colpa*, *Sblocca Blocco*, *Modalità Tunnel* su `390×844` e split `420px`, zero regressioni salvataggio timer/debrief.

### Milestone 4 — Materie 2.0, Palestra Esercizi & K.A.R.E.N. Scompositore *(COMPLETATA — `0389b2e`)*
- **Obiettivo**: rendere ogni materia un centro operativo pulito e decomporre `QuadrantHub.jsx` (`1.589` righe) e `NodeDetailPanel.jsx` (`1.305` righe).
- **Nuovi moduli**:
  - `src/utils/exerciseGym.js` (motore puro + test): livelli di autonomia (`Bloccato / Con aiuto / Autonomo / Sotto tempo`), priorità tipologie esercizi per esame e **Checklist Pre-Esame 48h** unificata col Quaderno Errori.
  - `src/pages/materie/ExerciseGymPanel.jsx` & `NodeResourcePointer.jsx` (solo metadati leggeri: libro/file + intervallo pagine + `nextStepHint`).
  - **K.A.R.E.N. Scompositore** (`supabase/functions/karen-oracle/` + client fallback locale): spezza un capitolo complesso in 3–6 micro-step da 10–15 min (`Teoria base → Dimostrazione → 2 esercizi`) salvati in `sfida.microSteps[]`.
  - Integrazione fluida della sub-tab **Simulatore Esami** (`BossFight`) con collegamento diretto alle tipologie di esercizi e agli errori della materia.
- **Criteri di verifica**: `npm run check` + `npm run test:edge`, test puri su `exerciseGym.js`, contrasto Paper Lab perfetto su liste grandi (100+ nodi).

### Milestone 5 — Piano Interattivo, What-If Live & Grafo Carriera *(COMPLETATA)*
- **Obiettivo**: fondere `SessionPlan`, `Campus` e `MultiverseSimulator` in un'esperienza coerente di pianificazione visiva.
- **Nuovi moduli**:
  - Timeline settimanale/mensile unificata (lezioni + impegni Google Calendar + blocchi studio ALAP/EDF) con controlli **What-If Live** (sposta appello o ore/giorno → ricalcolo immediato senza cambiare pagina).
  - **Grafo Interattivo SVG/Canvas** zoomabile e cliccabile (`src/components/graphs/DependencyGraph.jsx`):
    - Vista propedeuticità ufficiali Vanvitelli (percorsi critici, nodi bloccati/sbloccabili).
    - Vista mappa capitoli della singola materia.
- **Criteri di verifica**: `npm run check`, fluidità pan/zoom 60fps desktop + touch iPad, coerenza numerica con `studyPlanner.js` e `vanvitelliCourseMap.js`.

### Milestone 6 — Analisi & Energia, Gamification Snella & Polish Finale *(COMPLETATA)*
- **Obiettivo**: chiudere la trasformazione V60 rimuovendo il debito legacy residuo.
- **Interventi**:
  - Unificazione visiva di `StarLog`, `SuitTelemetry` e `Armory` sotto il design system Aerospace Instrument.
  - Ritiro completo delle penalità punitive in UI/logica (Stamina che dimezza XP, Blood Pact, Carnage overlay, economia Token complessa) mantenendo **solo** Momentum anti-colpa, XP/Missioni micro-vittorie e Trofei/sblocchi estetici Suit.
  - Audit finale CSS (rimozione override obsoleti da `paper-theme.css` e `utilities.css`), accessibilità WCAG AA/Focus Trap/IME e check performance/bundle.
- **Criteri di verifica**: `npm run check` + `npm run test:edge`, audit visivo completo su Dark Obsidian, Paper Lab, Symbiote, 2099, iPad Split View e Mobile `390×844`, merge controllato su `main`.

---

## 4. Invarianti Tecnici Non Negoziabili
1. **Retrocompatibilità Dati**: nessuna migrazione distruttiva su Supabase; tutti i campi V60 sono opzionali con fallback sicuri in `defaultSchema.js`.
2. **DAG Motori Puri**: `src/utils/` resta privo di React e di dipendenze circolari.
3. **Zero Emoji Grezze in UI**: esclusivamente `<Icon name="..." />` da `src/components/Icons.jsx`.
4. **Accessibilità Overlay**: ogni modale, drawer o overlay fullscreen usa `useOverlayLayer` (scroll-lock, focus trap WAI-ARIA, `Esc` in pila).
5. **Temi Semantici**: evitare colori chiari fissi; verificare sempre Dark Obsidian e Paper Lab insieme.
6. **ESLint `no-use-before-define`**: definire costanti e helper sempre prima del loro utilizzo.
