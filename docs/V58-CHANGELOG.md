# ArachnoForge V58.0 — Live Google Calendar Fit & Security Hardening

> **Cos'è**: Changelog della release V58.0 di ArachnoForge (`vercel.json` security headers, ESLint zero-warnings, `computeCalendarSafeFocusWindow` + sync bidirezionale con Personal OS).

## Novità Principali
- **Security Headers & SPA Rewrite (`vercel.json`)**: introdotti header HTTP di produzione (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security`) e rewrite SPA sicuro che esclude asset statici.
- **Calendar-Safe Focus Window (`src/utils/ecosystemBridge.js`)**: unifica gli impegni odierni di ArachnoForge e il contesto live di Personal OS (`GET http://127.0.0.1:3131/api/calendar/context`) per rilevare il blocco attivo, il prossimo impegno e adattare automaticamente i minuti di focus (`recommendedFocusMin`) evitando ritardi.
- **Blocca su Google Calendar & Sync Push**: nuovo link rapido 1-clic (`buildGoogleCalendarStudyUrl`) nella striscia Ecosistema di `MissionControl.jsx` e invio asincrono `pushEventsToPersonalOs` dopo ogni sincronizzazione Google Calendar.
- **ESLint Zero-Warnings**: rimossi 3 import inutilizzati (`MissionControl.jsx`, `QuadrantHub.jsx`).
- **Test**: aggiunti unit test `node:test` in `src/utils/ecosystemBridge.test.js`.
