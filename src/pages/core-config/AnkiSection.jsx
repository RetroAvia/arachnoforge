import React, { useState } from 'react';
import { Icon } from '../../components/Icons.jsx';
import { Panel, Section, SettingRow, Switch } from './CorePrimitives.jsx';
import { DEFAULT_ANKI_SETTINGS, DEFAULT_ANKI_CORS_ORIGINS, buildAutoLinkPlan } from '../../utils/ankiBridge.js';
import { BADGE, BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, BTN_SM, INPUT } from '../../utils/designSystem.js';

function formatSyncTime(iso) {
  if (!iso) return 'Mai sincronizzato';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  const oggi = new Date();
  const ora = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === oggi.toDateString()) return `Oggi, ${ora}`;
  return `${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}, ${ora}`;
}

const CORS_CONFIG_SNIPPET = JSON.stringify(
  {
    apiKey: null,
    apiLogPath: null,
    ignoreOriginList: [],
    webBindAddress: '127.0.0.1',
    webBindPort: 8765,
    webCorsOriginList: DEFAULT_ANKI_CORS_ORIGINS
  },
  null,
  2
);

export default function AnkiSection({
  settings,
  ankiState,
  materie,
  ankiSync,
  onUpdateAnkiSettings,
  onAutoLink,
  pushToast
}) {
  const cfg = settings?.anki || DEFAULT_ANKI_SETTINGS;
  const deckList = Array.isArray(ankiState?.deckTelemetry) ? ankiState.deckTelemetry : [];
  const totalDue = deckList.reduce((acc, d) => acc + (d.dueToday || 0), 0);
  const totalLearn = deckList.reduce((acc, d) => acc + (d.learningCards || 0), 0);
  const linkedCount = (Array.isArray(materie) ? materie : []).reduce(
    (acc, m) => acc + (Array.isArray(m?.sfide) ? m.sfide.filter((s) => Array.isArray(s?.ankiDecks) && s.ankiDecks.length > 0).length : 0),
    0
  );
  const pendingSuggestions = buildAutoLinkPlan(materie, deckList.map((d) => d.deckName)).length;

  const [urlDraft, setUrlDraft] = useState(cfg.ankiconnectUrl || DEFAULT_ANKI_SETTINGS.ankiconnectUrl);
  const [guideOpen, setGuideOpen] = useState(false);

  const mode = ankiSync?.connectionMode || (ankiState?.lastSyncSource === 'cloud' ? 'cloud' : 'offline');

  const copyText = async (txt, msg) => {
    try {
      await navigator.clipboard.writeText(txt);
      pushToast(msg, 'success');
    } catch {
      pushToast('Copia non riuscita: seleziona manualmente il testo.', 'danger');
    }
  };

  return (
    <Section
      id="cfg-anki"
      title="Anki · Flashcard FSRS"
      subtitle="Connessione ibrida: AnkiConnect in diretta sul PC (anche studio in-app) + mirror automatico su Supabase Cloud per telefono e automazioni."
    >
      <Panel>
        <div className="px-5 py-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold text-white">Stato connessione</p>
                {mode === 'live' ? (
                  <span className={BADGE.green}>AnkiConnect Live{ankiSync?.ankiVersion ? ` v${ankiSync.ankiVersion}` : ''}</span>
                ) : mode === 'cloud' ? (
                  <span className={BADGE.blue}>Cloud Mirror</span>
                ) : (
                  <span className={BADGE.slate}>Offline</span>
                )}
                <span className="text-[11px] text-slate-400">
                  Ultima sync: {formatSyncTime(ankiState?.lastSyncedAt)}
                </span>
              </div>
              <p className="text-[13px] text-slate-400">
                <strong className="text-slate-200 ds-num">{deckList.length}</strong> mazzi FSRS ·{' '}
                <strong className="text-accent ds-num">{totalDue}</strong> da ripassare oggi ·{' '}
                <strong className="text-secondary ds-num">{totalLearn}</strong> in apprendimento ·{' '}
                <strong className="text-emerald-300 ds-num">{linkedCount}</strong> argomenti collegati
              </p>
              {ankiSync?.lastError && (
                <p className="text-xs text-slate-500">Nota: {ankiSync.lastError}</p>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => ankiSync?.syncNow({ interactive: true })}
                disabled={ankiSync?.syncing || !cfg.enabled}
                className={`${BTN_PRIMARY} ${BTN_SM}`}
              >
                <Icon name="refresh" className={`w-3.5 h-3.5 ${ankiSync?.syncing ? 'animate-spin' : ''}`} />
                {ankiSync?.syncing ? 'Sincronizzo…' : 'Sincronizza ora'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onAutoLink(deckList.map((d) => d.deckName));
                }}
                disabled={deckList.length === 0 || pendingSuggestions === 0}
                className={`${BTN_SECONDARY} ${BTN_SM}`}
                title="Collega automaticamente gli argomenti non ancora associati ai mazzi Anki"
              >
                <Icon name="link" className="w-3.5 h-3.5" />
                Auto-collega ({pendingSuggestions})
              </button>
              <button
                type="button"
                onClick={() => ankiSync?.testConnection()}
                disabled={ankiSync?.syncing}
                className={`${BTN_GHOST} ${BTN_SM}`}
              >
                Testa PC
              </button>
              <button
                type="button"
                onClick={() => ankiSync?.syncAnkiWebNow?.()}
                disabled={mode !== 'live' || ankiSync?.syncingWeb || !cfg.enabled}
                title={mode === 'live' ? 'Sincronizza Anki Desktop con AnkiWeb (smartphone/tablet)' : 'Apri Anki Desktop per sincronizzare AnkiWeb'}
                className={`${BTN_GHOST} ${BTN_SM}`}
              >
                <Icon name="cloud" className={`w-3.5 h-3.5 ${ankiSync?.syncingWeb ? 'animate-spin' : ''}`} />
                {ankiSync?.syncingWeb ? 'AnkiWeb…' : 'Sync AnkiWeb'}
              </button>
            </div>
          </div>
        </div>
      </Panel>

      <Panel>
        <SettingRow
          title="Abilita integrazione Anki"
          description="Attiva la telemetria FSRS per mazzo e il viewer di flashcard integrato negli argomenti."
        >
          <Switch
            checked={cfg.enabled !== false}
            onChange={() => onUpdateAnkiSettings({ enabled: cfg.enabled === false })}
            ariaLabel="Abilita integrazione Anki"
          />
        </SettingRow>
        <SettingRow
          title="Rileva sessioni automaticamente al rientro"
          description="Quando torni su ArachnoForge dopo aver studiato su Anki Desktop, controlla subito le nuove carte e accredita tempo e ripassi."
        >
          <Switch
            checked={cfg.autoSyncOnFocus !== false}
            onChange={() => onUpdateAnkiSettings({ autoSyncOnFocus: cfg.autoSyncOnFocus === false })}
            ariaLabel="Rileva sessioni Anki al rientro"
          />
        </SettingRow>
        <SettingRow
          title="Accredita minuti & XP automaticamente"
          description="Importa in modo idempotente i minuti di studio Anki come sessioni di RIPASSO (zero doppi conteggi tra PC e Cloud)."
        >
          <Switch
            checked={cfg.autoCreditSessions !== false}
            onChange={() => onUpdateAnkiSettings({ autoCreditSessions: cfg.autoCreditSessions === false })}
            ariaLabel="Accredita minuti Anki"
          />
        </SettingRow>
        <SettingRow
          title="Indirizzo locale AnkiConnect"
          description="Di default è http://127.0.0.1:8765 sul PC dove gira Anki Desktop."
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              className={`${INPUT} !w-52 !text-xs font-mono`}
              aria-label="URL locale AnkiConnect"
            />
            <button
              type="button"
              onClick={() => onUpdateAnkiSettings({ ankiconnectUrl: urlDraft })}
              className={`${BTN_GHOST} ${BTN_SM}`}
            >
              Salva
            </button>
          </div>
        </SettingRow>
      </Panel>

      <Panel>
        <button
          type="button"
          onClick={() => setGuideOpen((v) => !v)}
          aria-expanded={guideOpen}
          className="w-full flex items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-white/[0.02] transition-colors"
        >
          <span className="min-w-0">
            <span className="block text-sm font-medium text-slate-100">Attivazione rapida AnkiConnect (15 secondi)</span>
            <span className="block text-xs text-slate-500 mt-0.5">Codice add-on: 2055492159 · Whitelist dominio https://arachnoforge.vercel.app</span>
          </span>
          <Icon name="chevronDown" className={`w-4 h-4 text-slate-500 transition-transform ${guideOpen ? 'rotate-180' : ''}`} />
        </button>
        {guideOpen && (
          <div className="px-5 pb-4 space-y-3 text-xs text-slate-300 border-t border-line pt-3">
            <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
              <li>
                Apri Anki Desktop → <strong className="text-white">Strumenti → Componenti aggiuntivi → Scarica componenti aggiuntivi</strong>.
              </li>
              <li className="flex items-center gap-2 flex-wrap">
                <span>Inserisci il codice:</span>
                <code className="rounded bg-surface border border-line px-2 py-0.5 font-mono text-secondary">2055492159</code>
                <button
                  type="button"
                  onClick={() => copyText('2055492159', 'Codice AnkiConnect copiato.')}
                  className={`${BTN_GHOST} ${BTN_SM}`}
                >
                  <Icon name="copy" className="w-3 h-3" />
                  Copia
                </button>
              </li>
              <li>
                In <strong className="text-white">Configurazione</strong> di AnkiConnect, incolla il blocco qui sotto (per consentire il collegamento sicuro da ArachnoForge) e riavvia Anki.
              </li>
            </ol>
            <div className="relative">
              <pre className="rounded-lg border border-line bg-surface p-3 text-[11px] font-mono text-slate-300 overflow-x-auto af-scroll">
                {CORS_CONFIG_SNIPPET}
              </pre>
              <button
                type="button"
                onClick={() => copyText(CORS_CONFIG_SNIPPET, 'Configurazione CORS copiata negli appunti.')}
                className={`${BTN_SECONDARY} ${BTN_SM} mt-2`}
              >
                <Icon name="copy" className="w-3 h-3" />
                Copia configurazione CORS
              </button>
            </div>
          </div>
        )}
      </Panel>
    </Section>
  );
}
