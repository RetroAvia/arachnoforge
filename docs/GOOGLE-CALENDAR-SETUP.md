# Guida Setup Rapido (5 minuti) — Google Calendar Bidirezionale

Questa architettura usa un **Google Apps Script** personale (nessun OAuth client da rinnovare ogni 7 giorni) collegato alla Supabase Edge Function `google-calendar-bridge`. I segreti restano al sicuro lato server e la sync funziona sia da Desktop PC sia da iPad.

---

## Passo 1 — Crea il Bridge su Google Apps Script (2 minuti)
1. Apri **[script.google.com](https://script.google.com)** con il tuo account Google personale e clicca **Nuovo progetto**.
2. Cancella il codice iniziale e incolla tutto il contenuto di `docs/google-calendar/ArachnoForgeCalendarBridge.gs` (puoi copiarlo con 1 clic anche da **Karen OS Settings › Google Calendar**).
3. Scegli un segreto lungo casuale (es. `af_gcal_9f4k2m8x_2026_secret`) e incollalo in uno di questi due modi:
   - **Rapido**: sostituisci `SOSTITUISCI_CON_IL_TUO_SEGRETO_CASUALE` alla riga 27 (`SHARED_SECRET_FALLBACK`).
   - **Oppure**: in *Impostazioni progetto › Proprietà script*, aggiungi la proprietà `AF_SHARED_SECRET` con il tuo segreto.
4. Controlla in *Impostazioni progetto › Fuso orario* che il fuso coincida con quello del tuo Google Calendar (es. `Europe/Rome`).
5. Salva (`Ctrl+S`), seleziona in alto la funzione **`authorizeCalendar`** e clicca **Esegui** una volta sola per concedere i permessi Google Calendar.

## Passo 2 — Pubblica come Web App (1 minuto)
1. Clicca **Distribuisci › Nuova distribuzione**.
2. Tipo: **App web** (icona ingranaggio).
3. Imposta:
   - **Esegui come**: `Me (tua@email.com)`
   - **Chi può accedere**: `Chiunque` *(sicuro perché ogni chiamata richiede il segreto condiviso verificato in `doPost`)*.
4. Clicca **Distribuisci** e copia l'**URL App web** che termina in `/exec`.

> **Aggiornamenti futuri dello script**: ogni volta che modifichi il codice in Apps Script devi pubblicare una nuova versione (**Distribuisci › Gestisci distribuzioni › Modifica › Nuova versione**), altrimenti Google continua a eseguire la vecchia versione.

## Passo 3 — Collega e deploya la Edge Function Supabase (2 minuti)
Dal terminale nella root del progetto (`arachnoforge-build`):

```powershell
supabase secrets set GCAL_APPS_SCRIPT_URL="https://script.google.com/macros/s/IL_TUO_ID/exec"
supabase secrets set GCAL_SHARED_SECRET="IL_TUO_SEGRETO_CASUALE"
supabase functions deploy google-calendar-bridge
```

> **Nota allowlist**: la function usa `KAREN_ALLOWED_EMAILS` / `KAREN_ALLOWED_USER_IDS` già configurati (oppure puoi impostare `GCAL_ALLOWED_EMAILS` dedicato).

## Passo 4 — Attiva in ArachnoForge
1. Apri **Karen OS Settings › Google Calendar**.
2. Attiva **Integrazione Google Calendar**, clicca **Verifica connessione** e poi **Sincronizza ora**.
3. L'app creerà automaticamente il calendario secondario **`ArachnoForge · Studio`** su Google Calendar (puoi mostrarlo o nasconderlo con un clic su iPad/iPhone senza toccare i tuoi eventi personali!).
