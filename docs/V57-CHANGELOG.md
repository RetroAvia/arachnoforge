# ArachnoForge V57.0 — Ecosystem Sync & Gemini 3.5 Flash-Lite

> **Cos'è questo file**: Changelog della release V57.0 di ArachnoForge con integrazione bidirezionale verso Personal OS, Vitruvian e RetroAvia-OS.

- **Gemini BYOK Free Tier (`src/services/geminiByokClient.js`)**: supporto nativo a `gemini-3.5-flash-lite` e `gemini-3.5-flash` con fallback automatico `404/429` sulla catena `[modello scelto, gemini-3.5-flash-lite, gemini-2.5-flash-lite]`.
- **Ecosystem Study-Room Bridge (`src/utils/ecosystemBridge.js`)**: nuovo motore puro (zero React) con `buildStudyRoomBrief` e `triggerPersonalOsStudyMacro` + unit test dedicati (`ecosystemBridge.test.js`).
- **MissionControl Ecosystem Strip (`src/pages/MissionControl.jsx`)**: barra compatta theme-safe (compatibile Paper Lab) con azione 1-clic **Prepara Stanza Studio** e link rapidi verso Personal OS, Vitruvian e RetroAvia-OS.
