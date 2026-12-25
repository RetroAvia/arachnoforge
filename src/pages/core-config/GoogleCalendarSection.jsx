import React, { useState } from 'react';
import { Icon } from '../../components/Icons.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { Panel, Section, SettingRow, Switch } from './CorePrimitives.jsx';
import {
  ALL_DAY_MODE,
  DEFAULT_GCAL_SETTINGS,
  DEFAULT_GCAL_TARGET_NAME
} from '../../utils/googleCalendar.js';
import { formatHoursMinutes } from '../../utils/dateUtils.js';
import { BADGE, BTN_DANGER, BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, BTN_SM, INPUT } from '../../utils/designSystem.js';
import appsScriptCode from '../../../docs/google-calendar/ArachnoForgeCalendarBridge.gs?raw';

function formatSyncTime(iso) {
  if (!iso) return 'Mai sincronizzato';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  const oggi = new Date();
  const ora = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === oggi.toDateString()) return `Oggi, ${ora}`;
  return `${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}, ${ora}`;
}

export default function GoogleCalendarSection({
  settings,
  googleCalendar,
  gcalSync,
  derived,
  storageMode,
  onUpdateGoogleCalendar,
  onClearCache,
  pushToast
}) {
  const gcal = settings?.googleCalendar || DEFAULT_GCAL_SETTINGS;
  const gcalState = googleCalendar || {};
  const calendars = Array.isArray(gcalState.calendars) ? gcalState.calendars : [];
  const summary = gcalState.lastExportSummary || null;
  const targetName = gcal.targetCalendarName || DEFAULT_GCAL_TARGET_NAME;

  const [guideOpen, setGuideOpen] = useState(false);
  const [keywordDraft, setKeywordDraft] = useState('');
  const [rebuildConfirm, setRebuildConfirm] = useState(false);
  const [cleanOnlyConfirm, setCleanOnlyConfirm] = useState(false);
  const [targetNameDraft, setTargetNameDraft] = useState(targetName);

  const todayDeduction = Number(derived?.planToday?.calendarDeductionHours) || 0;
  const todayBusy = Number(derived?.planToday?.calendarBusyHours) || 0;
  const preview = derived?.googleCalendarExportPreview || null;

  const toggleExcludedCalendar = (name) => {
    const clean = String(name || '').trim();
    if (!clean || clean.toLowerCase() === targetName.trim().toLowerCase()) return;
    const current = Array.isArray(gcal.excludedCalendars) ? gcal.excludedCalendars : [];
    const exists = current.some((c) => c.toLowerCase() === clean.toLowerCase());
    const next = exists ? current.filter((c) => c.toLowerCase() !== clean.toLowerCase()) : [...current, clean];
    onUpdateGoogleCalendar({ excludedCalendars: next });
  };

  const addKeyword = () => {
    const clean = keywordDraft.trim().slice(0, 60);
    if (!clean) return;
    const current = Array.isArray(gcal.excludedKeywords) ? gcal.excludedKeywords : [];
    if (!current.some((k) => k.toLowerCase() === clean.toLowerCase())) {
      onUpdateGoogleCalendar({ excludedKeywords: [...current, clean] });
    }
    setKeywordDraft('');
  };

  const removeKeyword = (kw) => {
    const current = Array.isArray(gcal.excludedKeywords) ? gcal.excludedKeywords : [];
    onUpdateGoogleCalendar({ excludedKeywords: current.filter((k) => k !== kw) });
  };

  const copyAppsScript = async () => {
    try {
      await navigator.clipboard.writeText(appsScriptCode);
      pushToast('Codice Google Apps Script copiato negli appunti.', 'success');
    } catch {
      pushToast('Copia automatica non riuscita: apri la guida e seleziona il codice.', 'danger');
    }
  };

  const isCloud = storageMode === 'cloud';

  return (
    <Section
      id="cfg-gcal"
      title="Google Calendar"
      subtitle="Sincronizzazione bidirezionale senza scadenza token tramite Apps Script personale e Edge Function Supabase."
    >
      {/* Stato & Comandi Principali */}
      <Panel>
        <div className="px-5 py-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold text-white">Stato sincronizzazione</p>
                {gcal.enabled ? (
                  <span className={BADGE.green}>Attivo</span>
                ) : (
                  <span className={BADGE.slate}>Spento</span>
                )}
                {gcal.lastSyncAt && (
                  <span className={BADGE.blue}>Ultima sync: {formatSyncTime(gcal.lastSyncAt)}</span>
                )}
              </div>
              <p className="text-[13px] text-slate-400">
                {gcal.lastSyncAt ? (
                  <>
                    Importati <strong className="text-slate-200 ds-num">{gcal.lastImportCount || 0}</strong> impegni reali
                    {preview ? (
                      <>
                        {' · '}In export: <strong className="text-slate-200 ds-num">{preview.studyBlockCount}</strong> blocchi studio e{' '}
                        <strong className="text-slate-200 ds-num">{preview.examCount}</strong> appelli su{' '}
                        <span className="text-secondary font-medium">{targetName}</span>
                      </>
                    ) : null}
                    {summary ? (
                      <span className="block text-xs text-slate-500 mt-0.5 ds-num">
                        Ultimo export: {summary.created || 0} creati · {summary.updated || 0} aggiornati · {summary.unchanged || 0} invariati ·{' '}
                        {summary.deleted || 0} rimossi
                      </span>
                    ) : null}
                  </>
                ) : (
                  'Collega il tuo Apps Script e premi Sincronizza ora per importare gli impegni e creare il calendario studio.'
                )}
              </p>
            </div>
          </div>

          {!isCloud && (
            <p className="text-xs text-accent leading-relaxed">
              Nota: sei in {storageMode === 'guest' ? 'Modalità Ospite' : 'Sandbox Admin'}. Le chiamate al bridge Cloud sono attive solo sul profilo Cloud reale; qui puoi comunque provare le opzioni locali.
            </p>
          )}

          {gcalSync?.lastError && (
            <div className="rounded-lg border border-primary/35 bg-primary/[0.07] px-3.5 py-2.5 text-xs text-primary flex items-start gap-2">
              <Icon name="alertTriangle" className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{gcalSync.lastError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={gcalSync?.syncing || !gcal.enabled || !isCloud}
              onClick={() => gcalSync?.syncNow({ silent: false })}
              className={`${BTN_PRIMARY} ${BTN_SM}`}
            >
              <Icon name="refresh" className={`w-3.5 h-3.5 ${gcalSync?.syncing ? 'animate-spin' : ''}`} />
              {gcalSync?.syncing ? 'Sincronizzazione…' : 'Sincronizza ora'}
            </button>
            <button
              type="button"
              disabled={gcalSync?.syncing || !isCloud}
              onClick={() => gcalSync?.testConnection()}
              className={`${BTN_SECONDARY} ${BTN_SM}`}
            >
              <Icon name="bolt" className="w-3.5 h-3.5" />
              Verifica connessione
            </button>
            <button
              type="button"
              disabled={gcalSync?.syncing || !gcal.enabled || !isCloud}
              onClick={() => setRebuildConfirm(true)}
              className={`${BTN_GHOST} ${BTN_SM}`}
              title="Rimuove gli eventi generati da ArachnoForge nel calendario secondario e li ricrea da zero"
            >
              <Icon name="layers" className="w-3.5 h-3.5" />
              Ricostruisci calendario
            </button>
            <button
              type="button"
              disabled={gcalSync?.syncing || !isCloud}
              onClick={() => setCleanOnlyConfirm(true)}
              className={`${BTN_DANGER} ${BTN_SM}`}
              title="Elimina dal calendario secondario tutti gli eventi creati da ArachnoForge"
            >
              <Icon name="trash" className="w-3.5 h-3.5" />
              Pulisci eventi app
            </button>
          </div>
        </div>

        <SettingRow
          title="Integrazione Google Calendar attiva"
          description="Mostra gli impegni in Mission Control e Web-Swing Route e abilita la sincronizzazione verso il calendario dedicato."
        >
          <Switch
            checked={gcal.enabled === true}
            onChange={() => onUpdateGoogleCalendar({ enabled: gcal.enabled !== true })}
            ariaLabel="Attiva integrazione Google Calendar"
          />
        </SettingRow>

        <SettingRow
          title="Auto-sync leggera"
          description="Aggiorna in background al cambio giorno o ogni 30 minuti quando usi l'app connesso al Cloud."
        >
          <Switch
            checked={gcal.autoSyncEnabled === true}
            disabled={!gcal.enabled}
            onChange={() => onUpdateGoogleCalendar({ autoSyncEnabled: gcal.autoSyncEnabled !== true })}
            ariaLabel="Auto-sync leggera Google Calendar"
          />
        </SettingRow>
      </Panel>

      {/* Import & Capacità Planner */}
      <Panel>
        <SettingRow
          title="Sottrai impegni dalla capacità di studio"
          description={
            gcal.subtractBusyFromCapacity
              ? `Attivo: le ore occupate nella finestra studio (${gcal.studyWindowStart}–${gcal.studyWindowEnd}) riducono la capacità disponibile del giorno.${
                  todayDeduction > 0 ? ` Oggi: ${formatHoursMinutes(todayBusy)} occupate (−${formatHoursMinutes(todayDeduction)} capacità).` : ''
                }`
              : 'Quando spento gli eventi compaiono in agenda ma non riducono automaticamente le ore pianificate.'
          }
        >
          <Switch
            checked={gcal.subtractBusyFromCapacity === true}
            disabled={!gcal.enabled}
            onChange={() => onUpdateGoogleCalendar({ subtractBusyFromCapacity: gcal.subtractBusyFromCapacity !== true })}
            ariaLabel="Sottrai impegni dalla capacità"
          />
        </SettingRow>

        <SettingRow
          title="Peso delle ore occupate"
          description="Quanta capacità di studio togliere per ogni ora di impegno (75% lascia respiro per spostamenti o blocchi serali)."
        >
          <div className="ds-segmented" role="radiogroup" aria-label="Peso ore occupate">
            {[
              { v: 0.5, l: '50%' },
              { v: 0.75, l: '75%' },
              { v: 1, l: '100%' }
            ].map((opt) => (
              <button
                key={opt.v}
                type="button"
                role="radio"
                disabled={!gcal.enabled || !gcal.subtractBusyFromCapacity}
                aria-checked={Math.abs((gcal.busyHourWeight ?? 0.75) - opt.v) < 0.05}
                onClick={() => onUpdateGoogleCalendar({ busyHourWeight: opt.v })}
                className="ds-num"
              >
                {opt.l}
              </button>
            ))}
          </div>
        </SettingRow>

        <SettingRow
          title="Eventi tutto il giorno"
          description="Come trattare eventi giornalieri (es. festività, trasferte, compleanni) quando la sottrazione capacità è attiva."
        >
          <div className="ds-segmented" role="radiogroup" aria-label="Gestione eventi tutto il giorno">
            {[
              { v: ALL_DAY_MODE.IGNORE, l: 'Ignora' },
              { v: ALL_DAY_MODE.HALF, l: '50%' },
              { v: ALL_DAY_MODE.FULL, l: 'Occupato' }
            ].map((opt) => (
              <button
                key={opt.v}
                type="button"
                role="radio"
                disabled={!gcal.enabled || !gcal.subtractBusyFromCapacity}
                aria-checked={gcal.allDayMode === opt.v}
                onClick={() => onUpdateGoogleCalendar({ allDayMode: opt.v })}
              >
                {opt.l}
              </button>
            ))}
          </div>
        </SettingRow>

        <div className="px-5 py-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="gcal-win-start" className="ds-label">Inizio finestra studio</label>
            <input
              id="gcal-win-start"
              type="time"
              value={gcal.studyWindowStart || '09:00'}
              disabled={!gcal.enabled}
              onChange={(e) => onUpdateGoogleCalendar({ studyWindowStart: e.target.value })}
              className={`${INPUT} ds-input-sm ds-num`}
            />
          </div>
          <div>
            <label htmlFor="gcal-win-end" className="ds-label">Fine finestra studio</label>
            <input
              id="gcal-win-end"
              type="time"
              value={gcal.studyWindowEnd || '21:00'}
              disabled={!gcal.enabled}
              onChange={(e) => onUpdateGoogleCalendar({ studyWindowEnd: e.target.value })}
              className={`${INPUT} ds-input-sm ds-num`}
            />
          </div>
          <div>
            <p className="ds-label">Orizzonte import / export</p>
            <div className="flex items-center gap-2">
              <select
                aria-label="Giorni import"
                value={gcal.importDaysAhead || 14}
                disabled={!gcal.enabled}
                onChange={(e) => onUpdateGoogleCalendar({ importDaysAhead: Number(e.target.value) })}
                className={`${INPUT} ds-input-sm ds-num`}
              >
                <option value={7}>Import 7g</option>
                <option value={10}>Import 10g</option>
                <option value={14}>Import 14g</option>
              </select>
              <select
                aria-label="Giorni export"
                value={gcal.exportDaysAhead || 7}
                disabled={!gcal.enabled}
                onChange={(e) => onUpdateGoogleCalendar({ exportDaysAhead: Number(e.target.value) })}
                className={`${INPUT} ds-input-sm ds-num`}
              >
                <option value={3}>Export 3g</option>
                <option value={7}>Export 7g</option>
                <option value={14}>Export 14g</option>
              </select>
            </div>
          </div>
        </div>
      </Panel>

      {/* Export & Filtri Anti-Loop */}
      <Panel>
        <SettingRow
          title="Esporta blocchi di studio"
          description="Incastra automaticamente i blocchi di studio di oggi + prossimi giorni negli slot liberi attorno ai tuoi impegni."
        >
          <Switch
            checked={gcal.exportStudyBlocks !== false}
            disabled={!gcal.enabled}
            onChange={() => onUpdateGoogleCalendar({ exportStudyBlocks: gcal.exportStudyBlocks === false })}
            ariaLabel="Esporta blocchi di studio"
          />
        </SettingRow>

        <SettingRow
          title="Esporta date degli appelli"
          description="Crea eventi tutto-il-giorno per scritto e orale di ogni appello futuro, sempre idempotenti."
        >
          <Switch
            checked={gcal.exportExams !== false}
            disabled={!gcal.enabled}
            onChange={() => onUpdateGoogleCalendar({ exportExams: gcal.exportExams === false })}
            ariaLabel="Esporta appelli d'esame"
          />
        </SettingRow>

        <div className="px-5 py-4 space-y-2">
          <label htmlFor="gcal-target-name" className="ds-label">Calendario secondario dedicato</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="gcal-target-name"
              type="text"
              maxLength={60}
              value={targetNameDraft}
              onChange={(e) => setTargetNameDraft(e.target.value)}
              onBlur={() => {
                const clean = targetNameDraft.trim() || DEFAULT_GCAL_TARGET_NAME;
                setTargetNameDraft(clean);
                onUpdateGoogleCalendar({ targetCalendarName: clean });
              }}
              className={`${INPUT} ds-input-sm sm:max-w-sm`}
            />
            <span className="text-xs text-slate-500 self-center">
              Escluso automaticamente dall’import per evitare loop.
            </span>
          </div>
        </div>

        {/* Calendari da ignorare */}
        <div className="px-5 py-4 space-y-2.5">
          <div>
            <p className="text-sm font-medium text-slate-100">Calendari ignorati in lettura</p>
            <p className="text-[13px] text-slate-400 mt-0.5">
              Tocca un calendario scoperto per escluderlo sia dalla vista sia dal calcolo ore libere (es. Festività).
            </p>
          </div>
          {calendars.length === 0 ? (
            <p className="text-xs text-slate-500">
              Nessun calendario ancora rilevato: premi <strong className="text-slate-300">Verifica connessione</strong> o{' '}
              <strong className="text-slate-300">Sincronizza ora</strong>.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {calendars.map((c) => {
                const isTarget = c.name.trim().toLowerCase() === targetName.trim().toLowerCase();
                const isExcluded =
                  isTarget || (gcal.excludedCalendars || []).some((x) => x.toLowerCase() === c.name.trim().toLowerCase());
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={isTarget}
                    onClick={() => toggleExcludedCalendar(c.name)}
                    aria-pressed={isExcluded}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                      isTarget
                        ? 'border-secondary/40 bg-secondary/10 text-secondary cursor-default'
                        : isExcluded
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : 'border-line bg-surface text-slate-300 hover:border-line-strong'
                    }`}
                  >
                    {c.color && <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: c.color }} />}
                    <span>{c.name}</span>
                    <span className="text-[10px] opacity-75">
                      {isTarget ? '· auto-escluso' : isExcluded ? '· ignorato' : '· attivo'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Parole chiave da ignorare */}
        <div className="px-5 py-4 space-y-2.5">
          <div>
            <p className="text-sm font-medium text-slate-100">Parole chiave da ignorare</p>
            <p className="text-[13px] text-slate-400 mt-0.5">
              Eventi che contengono una di queste parole nel titolo (es. &ldquo;Compleanno&rdquo;, &ldquo;Promemoria&rdquo;) non vengono mostrati né scalati.
            </p>
          </div>
          <div className="flex items-center gap-2 max-w-md">
            <input
              type="text"
              maxLength={60}
              value={keywordDraft}
              onChange={(e) => setKeywordDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent?.isComposing || e.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addKeyword();
                }
              }}
              placeholder="Es. Compleanno, Promemoria…"
              className={`${INPUT} ds-input-sm flex-1`}
              aria-label="Parola chiave da ignorare"
            />
            <button type="button" onClick={addKeyword} disabled={!keywordDraft.trim()} className={`${BTN_GHOST} ${BTN_SM}`}>
              Aggiungi
            </button>
          </div>
          {(gcal.excludedKeywords || []).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {gcal.excludedKeywords.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => removeKeyword(kw)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-slate-300 hover:border-primary/40 hover:text-primary transition-colors"
                  title="Rimuovi parola chiave"
                >
                  <span>{kw}</span>
                  <Icon name="close" className="w-3 h-3" />
                </button>
              ))}
            </div>
          )}
        </div>

        {(gcalState.events?.length > 0 || gcal.lastSyncAt) && (
          <div className="px-5 py-3 flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">Puoi svuotare la cache locale degli eventi in qualunque momento.</p>
            <button type="button" onClick={onClearCache} className="ds-btn ds-btn-quiet ds-btn-sm">
              Svuota cache locale
            </button>
          </div>
        )}
      </Panel>

      {/* Guida setup 5 minuti + Copia Apps Script */}
      <Panel>
        <button
          type="button"
          onClick={() => setGuideOpen((v) => !v)}
          aria-expanded={guideOpen}
          className="w-full flex items-center justify-between gap-3 px-5 py-4 text-left hover:bg-white/[0.02] transition-colors"
        >
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-100">Guida Setup Rapido (5 minuti) · Google Apps Script</p>
            <p className="text-[13px] text-slate-400 mt-0.5">
              Copia lo script, pubblicalo una volta su script.google.com e collega i 2 secret su Supabase.
            </p>
          </div>
          <Icon name="chevronDown" className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${guideOpen ? 'rotate-180' : ''}`} />
        </button>

        {guideOpen && (
          <div className="px-5 py-4 space-y-4 text-[13px] text-slate-300 leading-relaxed">
            <ol className="list-decimal list-inside space-y-2">
              <li>
                Apri <span className="font-mono text-secondary">script.google.com</span> col tuo account Google, crea un <strong>Nuovo progetto</strong> e incolla lo script copiato qui sotto.
              </li>
              <li>
                Sostituisci <span className="font-mono text-slate-200">SOSTITUISCI_CON_IL_TUO_SEGRETO_CASUALE</span> con un segreto lungo a scelta (oppure imposta la Script Property{' '}
                <span className="font-mono text-slate-200">AF_SHARED_SECRET</span>).
              </li>
              <li>
                Seleziona in alto la funzione <span className="font-mono text-slate-200">authorizeCalendar</span> e clicca <strong>Esegui</strong> una sola volta per autorizzare Google Calendar.
              </li>
              <li>
                Clicca <strong>Distribuisci › Nuova distribuzione › App web</strong> con <em>Esegui come: Me</em> e <em>Chi può accedere: Chiunque</em>, poi copia l’URL <span className="font-mono text-slate-200">/exec</span>.
              </li>
              <li>
                Imposta su Supabase i secret{' '}
                <span className="font-mono text-slate-200">GCAL_APPS_SCRIPT_URL</span> e{' '}
                <span className="font-mono text-slate-200">GCAL_SHARED_SECRET</span> e fai deploy di{' '}
                <span className="font-mono text-slate-200">google-calendar-bridge</span>.
              </li>
            </ol>

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={copyAppsScript} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                <Icon name="copy" className="w-3.5 h-3.5" />
                Copia codice Apps Script (.gs)
              </button>
              <span className="text-xs text-slate-500">File nel repo: docs/google-calendar/ArachnoForgeCalendarBridge.gs</span>
            </div>

            <pre className="rounded-xl border border-line bg-surface p-3.5 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-56 af-scroll">
              <code>{appsScriptCode}</code>
            </pre>
          </div>
        )}
      </Panel>

      <ConfirmDialog
        open={rebuildConfirm}
        onClose={() => setRebuildConfirm(false)}
        onConfirm={() => {
          setRebuildConfirm(false);
          gcalSync?.resetAndRebuild({ rebuild: true });
        }}
        title="Ricostruire il calendario studio?"
        message={`Verranno eliminati gli eventi creati da ArachnoForge dentro "${targetName}" e ricreati da zero secondo il piano attuale. I tuoi calendari personali non vengono mai toccati.`}
        confirmLabel="Ricostruisci ora"
        danger={false}
      />

      <ConfirmDialog
        open={cleanOnlyConfirm}
        onClose={() => setCleanOnlyConfirm(false)}
        onConfirm={() => {
          setCleanOnlyConfirm(false);
          gcalSync?.resetAndRebuild({ rebuild: false });
        }}
        title="Pulire gli eventi generati dall'app?"
        message={`Elimina tutti gli eventi gestiti da ArachnoForge dentro "${targetName}" senza ricrearli (puoi sincronizzare di nuovo quando vuoi).`}
        confirmLabel="Pulisci eventi"
      />
    </Section>
  );
}
