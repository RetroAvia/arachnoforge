import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { supabase, AUTH_REDIRECT, SUPABASE_CONFIGURED } from '../utils/supabaseClient.js';

/**
 * V26.0 — "The Nexus Gate" (Pillar 2: Authentication Logic).
 *
 * AuthContext vive alla RADICE dell'albero (montato in main.jsx, fuori da
 * ArachnoForgeProvider): governa esclusivamente sessione/login/logout,
 * indipendentemente dal fatto che l'utente sia autenticato o meno. Questo
 * disaccoppiamento è deliberato — NexusGate (form di accesso) e Sidebar
 * (tasto Logout, HUD di sync) leggono entrambi da qui senza mai duplicare
 * un secondo listener `onAuthStateChange` (che altrimenti scatterebbe due
 * volte per ogni evento auth, sprecando render).
 *
 * `session` ha 3 stati possibili:
 *   - undefined -> bootstrap in corso (primo controllo `getSession()`)
 *   - null      -> nessun utente autenticato (mostra NexusGate)
 *   - object    -> sessione valida (monta ArachnoForgeProvider + Shell)
 */
const AuthContext = createContext(null);

/**
 * V28.1 — Pillar 2: identità sintetica per la Modalità Ospite — mai una
 * vera sessione Supabase. L'id fisso `guest-local` è deliberato (non un
 * uuid generato ad ogni sessione): un solo "slot" Ospite per browser,
 * cosi' che i dati Guest restino ritrovabili fra un ingresso e l'altro
 * nello stesso dispositivo (stessa chiave LocalStorage, vedi
 * utils/adminOverride.js), senza però mai toccare il Cloud.
 */
const GUEST_USER = {
  id: 'guest-local',
  email: null,
  user_metadata: { username: 'Ospite' },
  isGuest: true
};

/**
 * V37.0 — La Modalità Ospite viveva SOLO in memoria React: bastava un
 * refresh (o la chiusura della PWA) per ritrovarsi al Nexus Gate, con i
 * dati Ospite ancora al loro posto in LocalStorage ma irraggiungibili.
 * Il flag viene ora persistito insieme ad essi, con lo stesso contratto
 * "best effort" di utils/adminOverride.js: se LocalStorage non è
 * disponibile si torna semplicemente al comportamento precedente.
 */
const GUEST_FLAG_KEY = 'arachnoforge_v37_guest_active';

function readGuestFlag() {
  try {
    return window.localStorage.getItem(GUEST_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

function writeGuestFlag(active) {
  try {
    if (active) window.localStorage.setItem(GUEST_FLAG_KEY, '1');
    else window.localStorage.removeItem(GUEST_FLAG_KEY);
  } catch {
    /* best effort — mai un punto di fallimento per l'accesso */
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined);
  // V28.1 — Pillar 2: Modalità Ospite — puramente locale, indipendente dal
  // ciclo di vita della sessione Supabase. Se una sessione reale diventa
  // attiva, ha sempre priorità (vedi `value` più sotto): non possono mai
  // coesistere Guest + login reale nello stesso momento.
  // V37.0 — inizializzatore lazy: il flag viene riletto una sola volta al
  // mount, così rientrare nell'app da Ospite non passa più dal Nexus Gate.
  const [guestActive, setGuestActive] = useState(readGuestFlag);
  // V41 — Arrivo dal link "password dimenticata": la sessione è valida
  // ma la password vecchia non è nota. La Shell chiede subito di
  // sceglierne una nuova (vedi PasswordDialog). Letto anche dall'indirizzo
  // (AUTH_REDIRECT) perché l'evento di Supabase può partire prima che
  // questo Provider sia in ascolto.
  const [passwordRecovery, setPasswordRecovery] = useState(AUTH_REDIRECT.recovery);
  // V41 — l'errore di un link email scaduto si mostra UNA volta: il Nexus
  // Gate lo "consuma" appena lo legge, e un accesso riuscito lo spegne.
  // Prima era una costante del modulo e ricompariva a ogni logout.
  const [redirectError, setRedirectError] = useState(AUTH_REDIRECT.error);
  const [needsMfa, setNeedsMfa] = useState(false);

  const checkMfaLevel = useCallback(async (activeSession) => {
    if (!activeSession || !SUPABASE_CONFIGURED) {
      setNeedsMfa(false);
      return;
    }
    try {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      setNeedsMfa(Boolean(aal?.nextLevel === 'aal2' && aal?.currentLevel !== 'aal2'));
    } catch {
      setNeedsMfa(false);
    }
  }, []);

  // V41 — l'indirizzo `#error=…` di un link email scaduto non serve più
  // a nessuno (il messaggio lo mostra il Nexus Gate): via dalla barra
  // degli indirizzi, qualunque schermata venga mostrata.
  useEffect(() => {
    if (!AUTH_REDIRECT.error) return;
    try {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    } catch {
      /* best effort */
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    // V37.0 — una sessione reale ha sempre la precedenza e spegne il flag
    // Ospite persistito: senza questo, il logout da un account vero
    // ricadrebbe dentro la Modalità Ospite invece che sul Nexus Gate.
    const applySession = (next) => {
      if (!mounted) return;
      if (next) {
        writeGuestFlag(false);
        setGuestActive(false);
        // Con l'accesso già fatto, l'errore di un vecchio link email non
        // riguarda più nessuno.
        setRedirectError(null);
      }
      setSession(next);
      checkMfaLevel(next);
    };

    if (!SUPABASE_CONFIGURED) {
      applySession(null);
      return () => {
        mounted = false;
      };
    }

    // V41 — un errore imprevisto qui lasciava `session` a undefined per
    // sempre: schermata di avvio infinita. Ora si ricade sul Nexus Gate.
    supabase.auth
      .getSession()
      .then(({ data }) => applySession(data?.session ?? null))
      .catch(() => applySession(null));

    // Sincronizza in tempo reale login/logout/refresh token da QUALSIASI
    // punto dell'app (incluso un logout scatenato da un'altra tab del
    // browser — Supabase propaga l'evento via BroadcastChannel/storage).
    const { data: listener } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (event === 'PASSWORD_RECOVERY' && mounted) setPasswordRecovery(true);
      if (event === 'SIGNED_OUT' && mounted) setPasswordRecovery(false);
      applySession(newSession);
    });

    // V41 — Aperta offline con il token scaduto, l'app mostrava il Nexus
    // Gate anche se l'accesso era stato fatto: Supabase conserva la
    // sessione ma non può rinnovarla senza rete. Al ritorno della
    // connessione si riprova subito, invece di aspettare il suo timer
    // interno. Solo in positivo: questo controllo non chiude mai una
    // sessione aperta.
    const onOnline = () => {
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (data?.session) applySession(data.session);
        })
        .catch(() => {});
    };
    window.addEventListener('online', onOnline);

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
      window.removeEventListener('online', onOnline);
    };
  }, [checkMfaLevel]);

  const signUp = useCallback(async (email, password, username) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      // V26.0 — Pillar 3: lo username scelto in "Nuova Recluta" viaggia nei
      // metadata dell'utente Supabase, cosi' ArachnoForgeProvider puo'
      // leggerlo al primo boot cloud e usarlo come profile.username invece
      // del default "Cadetto" — nessuna scrittura extra, nessun round-trip.
      options: { data: { username: username || null } }
    });
    return { data, error };
  }, []);

  const signIn = useCallback(async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    return { data, error };
  }, []);

  // V28.1 — Pillar 2: signOut gestisce ENTRAMBI i percorsi con un solo
  // punto d'ingresso (Sidebar/CoreConfig non devono mai sapere se stanno
  // chiudendo una sessione Guest o reale) — Guest si limita a spegnere il
  // flag locale, nessuna chiamata di rete necessaria/possibile.
  const signOut = useCallback(async () => {
    if (guestActive) {
      writeGuestFlag(false);
      setGuestActive(false);
      return;
    }
    await supabase.auth.signOut();
  }, [guestActive]);

  const enterGuest = useCallback(() => {
    writeGuestFlag(true);
    setGuestActive(true);
  }, []);

  // V41 — "Password dimenticata?": Supabase invia un link che riporta a
  // questa stessa pagina già con l'accesso fatto. Per ragioni di
  // sicurezza la risposta è identica che l'email esista o no.
  const requestPasswordReset = useCallback(async (email) => {
    const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(email, redirectTo ? { redirectTo } : undefined);
    return { error };
  }, []);

  // V41 — Cambio password dall'interno dell'app (Impostazioni, oppure
  // subito dopo un link di recupero).
  const updatePassword = useCallback(async (password) => {
    const { data, error } = await supabase.auth.updateUser({ password });
    if (!error) setPasswordRecovery(false);
    return { data, error };
  }, []);

  const verifyMfa = useCallback(async (code) => {
    try {
      const { data: factors, error: fErr } = await supabase.auth.mfa.listFactors();
      const verifiedTotp = factors?.totp?.find((f) => f.status === 'verified');
      if (fErr || !verifiedTotp) return { error: { message: 'Nessun fattore TOTP verificato trovato.' } };
      const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: verifiedTotp.id });
      if (chErr || !ch) return { error: { message: chErr?.message || 'Impossibile avviare verifica MFA.' } };
      const { error: vErr } = await supabase.auth.mfa.verify({
        factorId: verifiedTotp.id,
        challengeId: ch.id,
        code: String(code || '').trim()
      });
      if (vErr) return { error: { message: 'Codice non valido o scaduto.' } };
      setNeedsMfa(false);
      return { error: null };
    } catch (err) {
      return { error: { message: err?.message || 'Errore verifica MFA.' } };
    }
  }, []);

  const endPasswordRecovery = useCallback(() => setPasswordRecovery(false), []);
  const consumeRedirectError = useCallback(() => setRedirectError(null), []);

  const value = useMemo(() => {
    const isGuest = !session && guestActive;
    return {
      session,
      user: session ? session.user : isGuest ? GUEST_USER : null,
      loading: session === undefined,
      isGuest,
      needsMfa: Boolean(session) && needsMfa,
      verifyMfa,
      signUp,
      signIn,
      signOut,
      enterGuest,
      requestPasswordReset,
      updatePassword,
      passwordRecovery: Boolean(session) && passwordRecovery,
      endPasswordRecovery,
      redirectError,
      consumeRedirectError
    };
  }, [
    session,
    guestActive,
    needsMfa,
    verifyMfa,
    signUp,
    signIn,
    signOut,
    enterGuest,
    requestPasswordReset,
    updatePassword,
    passwordRecovery,
    endPasswordRecovery,
    redirectError,
    consumeRedirectError
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthContext() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuthContext deve essere usato dentro <AuthProvider>.');
  return ctx;
}

export default AuthContext;
