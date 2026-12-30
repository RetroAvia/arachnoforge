# ArachnoForge V56.0.0 — Integrazione Notion Università

> **Cos'è questo file**: Riepilogo delle novità della release V56.0.0 di ArachnoForge.

## Novità Principali
- **Formulario Rapido Aerospaziale (KaTeX)**: nuovo drawer accessibile `FormularyDrawer.jsx` richiamabile dalla Sidebar, da `MateriaHeader`, da `CompitiBoard`, da `BossFight` e da Command Palette (`Ctrl+K`). Include le formule esportate da Notion (Meccanica del Volo & Aerodinamica, Analisi Matematica, Costruzioni & Strutture) + Propulsione & Termodinamica, ricerca live, copia LaTeX e aggiunta formule personalizzate (`state.customFormulas`).
- **Docenti & Link Scheda Corso Vanvitelli**: nuovi metadati ufficiali (`src/data/notionUniversitySeed.js`) separati da `VANVITELLI_COURSES` (180 CFU ufficiali invariati). Mostrati in `MateriaHeader.jsx` con link esterno diretto `ingegneria.unicampania.it`.
- **Bacheca Compiti & Esercizi in Campus (`src/pages/campus/CompitiBoard.jsx`)**: pre-popolata con gli 11 esercizi esportati da Notion (migrazione idempotente non-distruttiva), filtri per stato e materia, checkbox completamento, scadenza, aggiunta/rimozione e lancio rapido verso Mission Control.
- **Sync Piano Notion non-distruttivo (`src/pages/core-config/NotionSyncSection.jsx`)**: completa docenti e link schede mancanti e consente l'allineamento opzionale degli esami superati senza mai sovrascrivere progressi o voti esistenti.
- **Test**: aggiunta suite `src/utils/v56.test.js`.
