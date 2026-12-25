import React, { useCallback, useEffect, useState } from 'react';
import { supabase, SUPABASE_CONFIGURED } from '../utils/supabaseClient.js';
import { BTN_DANGER, BTN_GHOST, BTN_PRIMARY, BTN_SM, INPUT_SM } from '../utils/designSystem.js';

/**
 * V49 — Gestione MFA TOTP condivisa con RetroAvia-OS e Personal OS Hub.
 */
export default function MfaSecurityPanel({ onToast }) {
  const [factors, setFactors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState(null);
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!SUPABASE_CONFIGURED) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data } = await supabase.auth.mfa.listFactors();
      setFactors(data?.totp || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const verified = factors.filter((f) => f.status === 'verified');

  const startEnroll = async () => {
    setBusy(true);
    try {
      for (const f of factors.filter((x) => x.status !== 'verified')) {
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'ArachnoForge / Personal OS' });
      if (error || !data) throw new Error(error?.message || 'Errore attivazione MFA');
      setPendingId(data.id);
      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
      setCode('');
    } catch (err) {
      onToast?.(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const verifyEnroll = async (e) => {
    e.preventDefault();
    if (!pendingId) return;
    setBusy(true);
    try {
      const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: pendingId });
      if (chErr || !ch) throw new Error(chErr?.message || 'Errore sfida MFA');
      const { error: vErr } = await supabase.auth.mfa.verify({ factorId: pendingId, challengeId: ch.id, code: code.trim() });
      if (vErr) throw new Error('Codice non valido o scaduto');
      setPendingId(null);
      setQrCode('');
      setSecret('');
      setCode('');
      onToast?.('MFA TOTP attivata su tutto l’ecosistema.', 'success');
      await load();
    } catch (err) {
      onToast?.(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeFactor = async (factorId) => {
    setBusy(true);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) throw new Error(error.message);
      onToast?.('MFA rimossa.', 'info');
      await load();
    } catch (err) {
      onToast?.(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ds-card space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-100">Sicurezza & MFA (TOTP)</p>
          <p className="text-xs text-slate-400">
            Condivisa con RetroAvia-OS e Personal OS Hub (policy SQL aal2 attiva).
          </p>
        </div>
        <span className={`text-xs px-2 py-0.5 rounded-full border ${verified.length > 0 ? 'border-emerald-400/40 text-emerald-300 bg-emerald-500/10' : 'border-accent/40 text-accent bg-accent/10'}`}>
          {loading ? '…' : verified.length > 0 ? 'aal2 attivo' : 'Non attivo'}
        </span>
      </div>

      {verified.length > 0 && (
        <div className="space-y-2">
          {verified.map((f) => (
            <div key={f.id} className="flex items-center justify-between rounded-xl border border-line bg-surface px-3 py-2 text-xs">
              <span className="text-slate-200">{f.friendly_name || 'App Authenticator'}</span>
              <button type="button" disabled={busy} onClick={() => removeFactor(f.id)} className={`${BTN_DANGER} ${BTN_SM}`}>
                Rimuovi
              </button>
            </div>
          ))}
        </div>
      )}

      {!pendingId && verified.length === 0 && (
        <button type="button" disabled={busy || loading || !SUPABASE_CONFIGURED} onClick={startEnroll} className={`${BTN_PRIMARY} ${BTN_SM}`}>
          Attiva verifica in due passaggi (TOTP)
        </button>
      )}

      {pendingId && qrCode && (
        <form onSubmit={verifyEnroll} className="space-y-3 rounded-xl border border-line bg-surface p-3">
          <div className="flex flex-col sm:flex-row gap-3 items-center">
            <img src={qrCode} alt="QR Code Authenticator" className="w-32 h-32 rounded-lg bg-white p-1.5" />
            <div className="text-xs text-slate-400 space-y-1">
              <p className="text-slate-200 font-medium">Scansiona con Apple Password / Authenticator</p>
              <code className="block break-all rounded bg-panel-2 border border-line px-2 py-1 text-accent">{secret}</code>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
              className={`${INPUT_SM} !w-32 text-center font-mono tracking-[0.2em]`}
            />
            <button type="submit" disabled={busy || code.length < 6} className={`${BTN_PRIMARY} ${BTN_SM}`}>
              Conferma
            </button>
            <button type="button" onClick={() => setPendingId(null)} className={`${BTN_GHOST} ${BTN_SM}`}>
              Annulla
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
