// =====================================================================
// ArachnoForge — src/pages/SessionPlan.jsx (V42) · "Web-Swing Route"
// IL PIANO DELLA SESSIONE, GIORNO PER GIORNO.
//
// Mission Control risponde a "cosa faccio oggi". Qui si vede il percorso
// intero fino agli esami, calcolato dallo stesso planner:
//   - le scadenze di ogni materia: quando iniziare al più tardi, quando
//     chiudere gli appunti, quando finisci, le finestre di ripasso finale;
//   - le prossime settimane giorno per giorno, con le ore per materia, i
//     ripassi in scadenza, i giorni di riposo e gli esami;
//   - se il piano non sta nei tempi, gli scenari che lo rimettono in piedi
//     (appello successivo, rinuncia, un'ora in più), ricalcolati davvero.
// =====================================================================
import React, { Suspense, useMemo, useState } from 'react';
import { useArachnoForge } from '../context/ArachnoForgeContext.jsx';
import { Icon } from '../components/Icons.jsx';
import PageHeader, { HeaderStat } from '../components/PageHeader.jsx';
import EmptyState from '../components/EmptyState.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { lazyPage } from '../utils/lazyPage.js';

const IntelligenceBridgeModal = lazyPage(() => import('../components/IntelligenceBridgeModal.jsx'));
import { QUOTA_STATUS_META } from '../hooks/useKarenAutoRouter.js';
import { computePlanScenarios, planPressure } from '../utils/planScenarios.js';
import { timelineDayTotals } from '../utils/studyPlanner.js';
import { resolveRouteHorizonDays } from '../utils/starLogAnalytics.js';
import { minutesToTimeString } from '../utils/googleCalendar.js';
import { colorFor } from '../utils/materiaColors.js';
import { formatoMeta } from '../utils/appelli.js';
import { formatHoursMinutes, formatDateShort, formatDateRelative, addDaysToDateOnly, todayDateOnlyKey, isoWeekdayOfDateKey } from '../utils/dateUtils.js';
import { plurale } from '../utils/format.js';
import { CARD, CARD_NOPAD, BADGE, BTN_GHOST, BTN_SECONDARY, BTN_SM } from '../utils/designSystem.js';
import { goTo, ROUTES } from '../hooks/useArachnoForgeRouter.js';
import { INTENT, requestIntent } from '../utils/uiIntents.js';
import WhatIfLiveBar from '../components/planner/WhatIfLiveBar.jsx';
import DependencyGraph from '../components/graphs/DependencyGraph.jsx';
import { buildCareerGraph } from '../utils/dependencyGraph.js';

const STATUS_BADGE = { OTTIMALE: BADGE.green, ATTENZIONE: BADGE.amber, CRITICO: BADGE.red, CONGELATA: BADGE.slate };
const GIORNO_BREVE = ['', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];
const HORIZON_OPTIONS = [
  { id: '7', label: '7 gg' },
  { id: '21', label: '21 gg' },
  { id: 'ALL', label: 'Fino agli esami' }
];
const ROUTE_MODE_SEGMENTS = [
  { key: 'S', label: 'Sintesi', bar: 'bg-accent', dot: 'bg-accent', text: 'text-accent', intent: 'SINTESI' },
  { key: 'T', label: 'Studio', bar: 'bg-secondary', dot: 'bg-secondary', text: 'text-secondary', intent: 'STUDIO' },
  { key: 'E', label: 'Esercizi', bar: 'bg-cyan-400', dot: 'bg-cyan-400', text: 'text-cyan-300', intent: 'ESERCIZI' },
  { key: 'F', label: 'Ripasso finale', bar: 'bg-emerald-400', dot: 'bg-emerald-400', text: 'text-emerald-300', intent: 'RIPASSO' }
];

function Pietra({ label, data, oggi, tono = 'text-slate-200', nota }) {
  if (!data) return null;
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`text-sm font-semibold ds-num ${tono}`}>{formatDateRelative(data, oggi)}</p>
      {nota && <p className="text-[11px] text-slate-500">{nota}</p>}
    </div>
  );
}

/** Una materia con le sue date chiave. */
function ScadenzaCard({ q, materia, oggi }) {
  const meta = QUOTA_STATUS_META[q.status] || {};
  const c = colorFor(q.materiaId);
  const finestre = Array.isArray(q.finalReviewWindows) ? q.finalReviewWindows : [];
  const late = Number(q.lateHours) > 0.05;
  const inizioFuturo = q.inizioEntroDateKey && q.inizioEntroDateKey > oggi;
  return (
    <div className={`${CARD_NOPAD} p-4 space-y-3 ${q.status === 'CRITICO' ? '!border-primary/35' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex items-start gap-2.5">
          <span className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${c.dot}`} />
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => {
                goTo(ROUTES.QUADRANT_HUB);
                requestIntent(INTENT.WEBMATRIX_OPEN, { materiaId: q.materiaId });
              }}
              className="text-[15px] font-semibold text-white hover:underline text-left break-words"
            >
              {q.nome}
            </button>
            <p className="text-xs text-slate-500 mt-0.5">
              {q.examDate ? `${formatDateShort(q.examDate, oggi)} · ${q.daysRemaining === 0 ? 'oggi' : q.daysRemaining === 1 ? 'domani' : `fra ${q.daysRemaining} giorni`}` : 'Senza appello'}
              {materia ? ` · ${formatoMeta(materia).short}` : ''}
            </p>
          </div>
        </div>
        <span className={`${STATUS_BADGE[q.status] || BADGE.slate} shrink-0`}>{meta.label || q.status}</span>
      </div>

      {q.frozen ? (
        <p className="text-xs text-slate-400 leading-relaxed">
          Congelata: prima {q.prereqBloccanti?.map((b) => b.nome).join(', ') || q.missingPrereqNames?.join(', ')}.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {inizioFuturo ? (
              <Pietra label="Inizia entro" data={q.inizioEntroDateKey} oggi={oggi} tono="text-secondary" />
            ) : (
              <div>
                <p className="text-[11px] text-slate-500">Inizia entro</p>
                <p className={`text-sm font-semibold ${q.todayTargetHours > 0 ? 'text-secondary' : 'text-slate-400'}`}>{q.haLavoro ? 'già in corso' : '—'}</p>
              </div>
            )}
            <Pietra label="Appunti chiusi entro" data={q.sintesiHours > 0 ? q.chiusuraAppuntiDateKey : null} oggi={oggi} tono="text-accent" />
            <Pietra
              label={q.finePrevistaStimata ? 'Fine prevista (stima)' : 'Fine prevista'}
              data={q.finePrevistaDateKey}
              oggi={oggi}
              tono={late ? 'text-primary' : 'text-emerald-300'}
              nota={late ? `${formatHoursMinutes(q.lateHours)} scoperte all’esame` : q.pressioneDaAltri ? 'se gli esami prima non sforano' : null}
            />
            <div>
              <p className="text-[11px] text-slate-500">Lavoro</p>
              <p className="text-sm font-semibold text-slate-200 ds-num">{formatHoursMinutes(q.hoursRemaining + (q.finalReviewHours || 0))}</p>
              <p className="text-[11px] text-slate-500 ds-num">
                {[
                  q.sintesiHours > 0 && `sintesi ${formatHoursMinutes(q.sintesiHours)}`,
                  q.studioHours > 0 && `studio ${formatHoursMinutes(q.studioHours)}`,
                  q.eserciziHours > 0 && `esercizi ${formatHoursMinutes(q.eserciziHours)}`,
                  q.finalReviewHours > 0 && `ripasso ${formatHoursMinutes(q.finalReviewHours)}`
                ]
                  .filter(Boolean)
                  .join(' · ') || 'solo ripassi'}
              </p>
            </div>
          </div>
          {finestre.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500">Ripasso finale:</span>
              {finestre.map((f) => (
                <span key={f.index} className="ds-badge ds-badge-slate !normal-case !tracking-normal ds-num" title={`${plurale(f.argomenti, 'argomento', 'argomenti')} da ripassare in questa finestra`}>
                  {formatDateShort(f.startKey, oggi)}–{formatDateShort(f.endKey, oggi)} · {formatHoursMinutes(f.hours)}
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function SessionPlan() {
  const { state, actions, gcalSync, derived, pushToast, storageMode } = useArachnoForge();
  const oggi = derived.planInputs?.todayKey || todayDateOnlyKey();
  const plan = derived.planToday;
  const quotas = useMemo(() => (Array.isArray(derived.karenQuotas) ? derived.karenQuotas : []), [derived.karenQuotas]);
  const byId = useMemo(() => new Map((derived.materiePiano || []).map((m) => [m.id, m])), [derived.materiePiano]);
  const [confermaScenario, setConfermaScenario] = useState(null);
  const [bridgeOpen, setBridgeOpen] = useState(false);
  const [slotsOpen, setSlotsOpen] = useState(false);
  const [expandedDateKey, setExpandedDateKey] = useState(null);
  const [horizonMode, setHorizonMode] = useState('21');
  const [barColorMode, setBarColorMode] = useState('materia');
  const [showCareerGraph, setShowCareerGraph] = useState(false);
  const gcalEnabled = state.settings?.googleCalendar?.enabled === true;
  const gcalEventsByDate = derived.googleCalendarEventsByDate;
  const gcalPreview = derived.googleCalendarExportPreview;

  // Il piano attuale nella forma che gli scenari confrontano.
  const basePlan = useMemo(() => ({ quotas, today: plan }), [quotas, plan]);
  const pressione = useMemo(() => planPressure(basePlan), [basePlan]);
  const careerGraph = useMemo(() => (showCareerGraph ? buildCareerGraph(state.materie) : null), [showCareerGraph, state.materie]);
  const scenari = useMemo(
    () => computePlanScenarios(derived.materiePiano, derived.planInputs, basePlan, { todayKey: oggi }),
    [derived.materiePiano, derived.planInputs, basePlan, oggi]
  );

  const conData = quotas.filter((q) => q.examDate && !q.dataScaduta).sort((a, b) => a.examDate.localeCompare(b.examDate));
  const senzaData = quotas.filter((q) => !q.examDate || q.dataScaduta);
  const horizonDays = useMemo(() => resolveRouteHorizonDays(quotas, oggi, horizonMode), [quotas, oggi, horizonMode]);

  // Giorni: oggi (dal piano di oggi) + la timeline del planner.
  const giorni = useMemo(() => {
    const perData = new Map((derived.planTimeline || []).map((d) => [d.dateKey, d]));
    const esamiPerData = new Map();
    (derived.materiePiano || []).forEach((m) => {
      if (!m || m.examPassed) return;
      [m.examDate, m.oralDate].filter(Boolean).forEach((d) => {
        if (!esamiPerData.has(d)) esamiPerData.set(d, []);
        esamiPerData.get(d).push(m.nome);
      });
    });
    const ripassiPerData = new Map();
    (derived.allTrackedReviews || []).forEach((r) => {
      const d = r.nextReviewDate <= oggi ? oggi : r.nextReviewDate;
      ripassiPerData.set(d, (ripassiPerData.get(d) || 0) + 1);
    });
    const riposo = new Set(Array.isArray(state.settings.giorniRiposo) ? state.settings.giorniRiposo : []);
    return Array.from({ length: horizonDays }, (_, i) => {
      const d = addDaysToDateOnly(oggi, i);
      let voci;
      let capacita;
      if (i === 0) {
        voci = (plan?.subjects || []).map((p) => ({
          materiaId: p.materiaId,
          ore: p.todayTargetHours,
          S: Number(p.todaySintesiHours) || 0,
          T: Number(p.todayStudioHours) || 0,
          E: Number(p.todayEserciziHours) || 0,
          F: Number(p.todayFinalReviewHours) || 0
        }));
        capacita = plan?.capacityHours || 0;
      } else {
        const g = perData.get(d);
        const tot = timelineDayTotals(g);
        voci = [...tot.entries()].map(([materiaId, x]) => ({
          materiaId,
          ore: x.S + x.T + (x.E || 0) + x.F,
          S: Number(x.S) || 0,
          T: Number(x.T) || 0,
          E: Number(x.E) || 0,
          F: Number(x.F) || 0
        }));
        capacita = g ? g.capacity : null;
      }
      return {
        dateKey: d,
        voci: voci.filter((v) => v.ore > 0.01),
        capacita,
        esami: esamiPerData.get(d) || [],
        ripassi: ripassiPerData.get(d) || 0,
        riposo: riposo.has(isoWeekdayOfDateKey(d)),
        gcal: gcalEnabled && gcalEventsByDate ? gcalEventsByDate.get(d) || null : null
      };
    });
  }, [derived.planTimeline, derived.materiePiano, derived.allTrackedReviews, plan, oggi, horizonDays, state.settings.giorniRiposo, gcalEnabled, gcalEventsByDate]);

  const scala = Math.max(1, ...giorni.map((g) => Math.max(g.capacita || 0, g.voci.reduce((a, v) => a + v.ore, 0))));
  const oreTotali = quotas.filter((q) => !q.frozen).reduce((a, q) => a + (q.hoursRemaining || 0) + (q.finalReviewHours || 0), 0);

  const applica = (sc) => {
    if (!sc?.applica) return;
    actions.updateMateria(sc.applica.materiaId, { appelloTargetId: sc.applica.appelloTargetId });
    pushToast(`${byId.get(sc.applica.materiaId)?.nome || 'Materia'}: obiettivo spostato al ${sc.applica.data}. Il piano è ricalcolato.`, 'success');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Piano della sessione"
        icon="calendar"
        title="Piano & Calendario"
        subtitle="Timeline unificata con lezioni, Google Calendar, blocchi ALAP/EDF, What-If Live e Mappa Carriera."
        actions={
          <>
            <button
              type="button"
              aria-pressed={showCareerGraph}
              onClick={() => setShowCareerGraph((v) => !v)}
              className={`ds-btn ds-btn-sm ${showCareerGraph ? 'ds-btn-secondary' : 'ds-btn-ghost'}`}
            >
              <Icon name="map" className="w-3.5 h-3.5" />
              Mappa Carriera
            </button>
            <button
              type="button"
              aria-pressed={derived.recoveryDayActive}
              onClick={() => {
                const nextKey = derived.recoveryDayActive ? null : oggi;
                actions.setRecoveryDay(nextKey);
                pushToast(
                  nextKey ? 'Giornata No attiva: capacità di oggi ridotta al 35%.' : 'Giornata No disattivata: capacità normale ripristinata.',
                  'info'
                );
              }}
              className={`ds-btn ds-btn-sm ${derived.recoveryDayActive ? 'ds-btn-secondary' : 'ds-btn-ghost'}`}
              title="Riduce il carico di oggi al 35% ricalibrando senza penalità"
            >
              <Icon name="heart" className={`w-3.5 h-3.5 ${derived.recoveryDayActive ? 'text-secondary' : 'text-slate-400'}`} />
              {derived.recoveryDayActive ? 'Giornata No (35%)' : 'Giornata No'}
            </button>
            <button type="button" onClick={() => setBridgeOpen(true)} className="ds-btn ds-btn-ghost ds-btn-sm">
              <Icon name="sparkles" className="w-4 h-4 text-secondary" />
              Intelligence Bridge
            </button>
            {gcalEnabled && storageMode === 'cloud' && (
              <button
                type="button"
                disabled={gcalSync?.syncing}
                onClick={() => gcalSync?.syncNow({ silent: false })}
                className="ds-btn ds-btn-secondary ds-btn-sm"
                title="Sincronizza impegni e blocchi studio con Google Calendar"
              >
                <Icon name="refresh" className={`w-3.5 h-3.5 ${gcalSync?.syncing ? 'animate-spin' : ''}`} />
                {gcalSync?.syncing ? 'Sync…' : 'Sync Calendar'}
              </button>
            )}
          </>
        }
        stats={
          <>
            <HeaderStat icon="clock" label="in media al giorno" value={formatHoursMinutes(Number(derived.calibration?.hoursPerDay) || 0)} tone="text-secondary" />
            <HeaderStat icon="layers" label="di lavoro" value={formatHoursMinutes(oreTotali)} tone="text-slate-100" />
            <HeaderStat icon="flag" label="esami" value={String(conData.length)} tone="text-accent" />
          </>
        }
      />

      {quotas.length === 0 ? (
        <div className={CARD}>
          <EmptyState
            variant="radar"
            title="Nessuna materia in piano"
            subtitle="Aggiungi le materie nel Web-Matrix, con i loro appelli: il percorso si costruisce da solo."
            action={
              <button
                type="button"
                onClick={() => {
                  goTo(ROUTES.QUADRANT_HUB);
                  requestIntent(INTENT.WEBMATRIX_NEW_MATERIA);
                }}
                className="ds-btn ds-btn-primary mt-1"
              >
                <Icon name="plus" className="w-4 h-4" />
                Aggiungi una materia nel Web-Matrix
              </button>
            }
          />
        </div>
      ) : (
        <>
          {/* V60 — What-If Live & Mappa Carriera Vanvitelli */}
          <WhatIfLiveBar
            materiePiano={derived.materiePiano}
            planInputs={derived.planInputs}
            basePlan={basePlan}
            todayKey={oggi}
            onApplyDailyHours={(hours) => {
              actions.updateSettings({ capacitaManuale: hours });
              pushToast(`Capacità manuale aggiornata a ${formatHoursMinutes(hours)}/giorno.`, 'success');
            }}
            onApplyExamDate={(mat, newDate) => {
              actions.updateMateria(mat.id, { examDate: newDate });
              pushToast(`${mat.nome}: nuova data d’esame salvata (${newDate}).`, 'success');
            }}
          />

          {showCareerGraph && careerGraph && (
            <DependencyGraph
              graph={careerGraph}
              title="Mappa Carriera · Ingegneria Aerospaziale (Vanvitelli)"
              actionLabel="Apri in Materie"
              onNodeAction={(node) => {
                goTo(ROUTES.QUADRANT_HUB);
                if (node.materiaId) {
                  requestIntent(INTENT.WEBMATRIX_OPEN, { materiaId: node.materiaId });
                } else {
                  requestIntent(INTENT.WEBMATRIX_NEW_MATERIA);
                }
              }}
            />
          )}

          {/* Stato del piano e scenari. */}
          {pressione.critiche > 0 || pressione.lateHours >= 0.5 ? (
            <section className="ds-card ds-card-alert space-y-4" aria-label="Scenari">
              <div className="flex items-start gap-3">
                <Icon name="alertTriangle" className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                <div>
                  <p className="text-[15px] font-semibold text-primary">Il piano non sta nei tempi</p>
                  <p className="text-sm text-slate-300 mt-0.5 leading-relaxed">
                    Al tuo ritmo reale {formatHoursMinutes(pressione.lateHours)} di lavoro restano scoperte agli esami ({plurale(pressione.critiche, 'materia critica', 'materie critiche')}). Qui sotto
                    cosa cambierebbe con una scelta sola: il piano è ricalcolato davvero, con tutte le altre materie.
                  </p>
                </div>
              </div>
              {scenari.length > 0 && (
                <ul className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                  {scenari.map((sc) => {
                    const meglio = sc.dopo.lateHours < sc.prima.lateHours - 0.5;
                    return (
                      <li key={sc.id} className="rounded-xl border border-line bg-surface px-4 py-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-white">{sc.titolo}</p>
                          {sc.applica && (
                            <button type="button" onClick={() => setConfermaScenario(sc)} className={`${BTN_SECONDARY} ${BTN_SM} shrink-0`}>
                              Punta al {formatDateShort(sc.applica.data, oggi)}
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">{sc.dettaglio}</p>
                        <p className={`text-xs ds-num ${meglio ? 'text-emerald-300' : 'text-slate-400'}`}>
                          Scoperte {formatHoursMinutes(sc.prima.lateHours)} → <span className="font-semibold">{formatHoursMinutes(sc.dopo.lateHours)}</span> · critiche {sc.prima.critiche} →{' '}
                          <span className="font-semibold">{sc.dopo.critiche}</span>
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="text-xs text-slate-500">
                Rinunciare a un appello non è un fallimento: è spostare il lavoro dove produce un voto. Decidi con i numeri, poi il piano segue.
              </p>
            </section>
          ) : (
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/[0.06] px-4 py-3 flex items-start gap-3">
              <Icon name="check" className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
              <p className="text-sm text-slate-300 leading-relaxed">
                <span className="font-semibold text-emerald-300">Il piano sta nei tempi.</span> Seguendo le giornate proposte, ogni materia chiude prima del suo esame con il margine
                per i ripassi finali.
              </p>
            </div>
          )}

          {/* Le scadenze. */}
          <section className="space-y-3" aria-label="Scadenze">
            <h2 className="ds-h2">Le scadenze</h2>
            {conData.length === 0 ? (
              <p className="text-sm text-slate-500">Nessun appello in calendario: aggiungili nel Web-Matrix.</p>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                {conData.map((q) => (
                  <ScadenzaCard key={q.materiaId} q={q} materia={byId.get(q.materiaId)} oggi={oggi} />
                ))}
              </div>
            )}
            {senzaData.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-xs text-slate-500">
                  Senza appello — restano studiabili quando avanza tempo. Tocca una materia per fissare una data nel Web-Matrix:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {senzaData.map((q) => (
                    <button
                      key={q.materiaId}
                      type="button"
                      onClick={() => {
                        goTo(ROUTES.QUADRANT_HUB);
                        requestIntent(INTENT.WEBMATRIX_OPEN, { materiaId: q.materiaId });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-slate-300 hover:border-secondary/60 hover:text-white transition-colors"
                    >
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${colorFor(q.materiaId).dot}`} aria-hidden="true" />
                      <span>{q.nome}</span>
                      <Icon name="arrowRight" className="w-3 h-3 text-slate-500" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Giorno per giorno. */}
          <section className={`${CARD_NOPAD}`} aria-label="Giorno per giorno">
            <div className="flex items-start justify-between gap-3 flex-wrap px-5 py-3.5 border-b border-line">
              <div className="space-y-1">
                <h2 className="text-[15px] font-semibold text-white">
                  {horizonMode === '7'
                    ? 'I prossimi 7 giorni'
                    : horizonMode === 'ALL'
                    ? `Percorso completo (${horizonDays} giorni)`
                    : 'Le prossime tre settimane'}
                </h2>
                <p className="text-xs text-slate-500">Le ore che il piano mette ogni giorno, materia per materia o per modalità. Si ricalcola da solo mentre studi.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="ds-segmented" role="group" aria-label="Orizzonte temporale">
                  {HORIZON_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={horizonMode === opt.id}
                      onClick={() => setHorizonMode(opt.id)}
                      className="!min-h-[1.65rem] !px-2.5 !text-xs"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="ds-segmented" role="group" aria-label="Colorazione barre">
                  <button
                    type="button"
                    aria-pressed={barColorMode === 'materia'}
                    onClick={() => setBarColorMode('materia')}
                    className="!min-h-[1.65rem] !px-2.5 !text-xs"
                  >
                    Materie
                  </button>
                  <button
                    type="button"
                    aria-pressed={barColorMode === 'modo'}
                    onClick={() => setBarColorMode('modo')}
                    className="!min-h-[1.65rem] !px-2.5 !text-xs"
                  >
                    Modalità
                  </button>
                </div>
              </div>
              <div className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                {barColorMode === 'modo'
                  ? ROUTE_MODE_SEGMENTS.map((seg) => (
                      <span key={seg.key} className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <span className={`w-2 h-2 rounded-full ${seg.dot}`} />
                        {seg.label}
                      </span>
                    ))
                  : conData.slice(0, 6).map((q) => (
                      <span key={q.materiaId} className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <span className={`w-2 h-2 rounded-full ${colorFor(q.materiaId).dot}`} />
                        {q.nome}
                      </span>
                    ))}
              </div>
            </div>
            <ul className="divide-y divide-white/[0.05]">
              {giorni.map((g, i) => {
                const tot = g.voci.reduce((a, v) => a + v.ore, 0);
                const canExpand =
                  g.voci.length > 0 || g.esami.length > 0 || g.ripassi > 0 || (g.gcal?.visibleEvents?.length || 0) > 0;
                const isExpanded = expandedDateKey === g.dateKey;
                return (
                  <li key={g.dateKey} className={i === 0 ? 'bg-primary/[0.04]' : ''}>
                    <button
                      type="button"
                      disabled={!canExpand}
                      aria-expanded={canExpand ? isExpanded : undefined}
                      onClick={() => canExpand && setExpandedDateKey((prev) => (prev === g.dateKey ? null : g.dateKey))}
                      className={`w-full px-5 py-2.5 flex items-center gap-3 text-left transition-colors ${
                        canExpand ? 'hover:bg-white/[0.03] cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <div className="w-20 shrink-0">
                        <p className={`text-xs font-semibold ${i === 0 ? 'text-primary' : 'text-slate-300'}`}>{i === 0 ? 'Oggi' : i === 1 ? 'Domani' : GIORNO_BREVE[isoWeekdayOfDateKey(g.dateKey)]}</p>
                        <p className="text-[11px] text-slate-500 ds-num">{formatDateShort(g.dateKey, oggi)}</p>
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        {g.esami.length > 0 && (
                          <p className="text-xs font-semibold text-accent flex items-center gap-1.5">
                            <Icon name="flag" className="w-3.5 h-3.5 shrink-0" />
                            Esame: {g.esami.join(', ')}
                          </p>
                        )}
                        {tot > 0 ? (
                          <div className="flex h-2.5 rounded-full overflow-hidden bg-[var(--af-track)]" style={{ width: `${Math.max(8, (tot / scala) * 100)}%` }}>
                            {barColorMode === 'modo'
                              ? ROUTE_MODE_SEGMENTS.map((seg) => {
                                  const segHours = g.voci.reduce((sum, v) => sum + (Number(v[seg.key]) || 0), 0);
                                  if (segHours <= 0.01) return null;
                                  return (
                                    <span
                                      key={seg.key}
                                      className={`h-full ${seg.bar}`}
                                      style={{ width: `${(segHours / tot) * 100}%` }}
                                      title={`${seg.label}: ${formatHoursMinutes(segHours)}`}
                                    />
                                  );
                                })
                              : g.voci.map((v) => (
                                  <span
                                    key={v.materiaId}
                                    className={`h-full ${colorFor(v.materiaId).bar}`}
                                    style={{ width: `${(v.ore / tot) * 100}%` }}
                                    title={`${byId.get(v.materiaId)?.nome || ''}: ${formatHoursMinutes(v.ore)}`}
                                  />
                                ))}
                          </div>
                        ) : g.esami.length === 0 ? (
                          g.riposo || (g.capacita === 0 && tot === 0) ? (
                            <p className="text-xs text-slate-500">Riposo</p>
                          ) : (
                            <p className="text-xs text-slate-600">—</p>
                          )
                        ) : null}
                        {g.gcal?.visibleEvents?.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {g.gcal.visibleEvents.slice(0, 2).map((ev) => (
                              <span
                                key={ev.id}
                                className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] text-slate-300 max-w-[210px]"
                                title={`${ev.calendarName}: ${ev.title}`}
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: ev.calendarColor || 'rgb(var(--af-refuel-rgb))' }}
                                />
                                <span className="ds-num text-slate-500 shrink-0">
                                  {ev.allDay ? 'Giorno' : minutesToTimeString(ev.startMin)}
                                </span>
                                <span className="truncate">{ev.title}</span>
                              </span>
                            ))}
                            {g.gcal.visibleEvents.length > 2 && (
                              <span className="text-[11px] text-slate-500 ds-num">+{g.gcal.visibleEvents.length - 2}</span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="w-28 shrink-0 text-right flex items-center justify-end gap-2">
                        <div>
                          {tot > 0 && <p className="text-xs font-semibold text-slate-200 ds-num">{formatHoursMinutes(tot)}</p>}
                          {g.ripassi > 0 && <p className="text-[11px] text-emerald-300/80 ds-num">{plurale(g.ripassi, 'ripasso', 'ripassi')}</p>}
                          {(g.gcal?.deductionHours || 0) > 0.01 && state.settings?.googleCalendar?.subtractBusyFromCapacity && (
                            <p className="text-[11px] text-accent ds-num">−{formatHoursMinutes(g.gcal.deductionHours)} cal.</p>
                          )}
                        </div>
                        {canExpand && (
                          <Icon name="chevronDown" className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                        )}
                      </div>
                    </button>
                    {isExpanded && (
                      <div className="px-5 pb-3.5 pt-1 pl-5 sm:pl-[6.75rem] space-y-2 bg-surface/40 border-t border-white/[0.04]">
                        {g.voci.length > 0 && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {g.voci.map((v) => {
                              const mat = byId.get(v.materiaId);
                              const c = colorFor(v.materiaId);
                              const modes = [
                                v.S > 0.02 && { l: 'Sintesi', h: v.S, t: 'text-accent', intent: 'SINTESI' },
                                v.T > 0.02 && { l: 'Studio', h: v.T, t: 'text-secondary', intent: 'STUDIO' },
                                v.E > 0.02 && { l: 'Esercizi', h: v.E, t: 'text-cyan-300', intent: 'ESERCIZI' },
                                v.F > 0.02 && { l: 'Ripasso finale', h: v.F, t: 'text-emerald-300', intent: 'RIPASSO' }
                              ].filter(Boolean);
                              const dominant = modes.toSorted((a, b) => b.h - a.h)[0] || null;
                              return (
                                <div
                                  key={v.materiaId}
                                  className="rounded-lg border border-line bg-panel px-3 py-2 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        goTo(ROUTES.QUADRANT_HUB);
                                        requestIntent(INTENT.WEBMATRIX_OPEN, { materiaId: v.materiaId });
                                      }}
                                      className="flex items-center gap-2 min-w-0 text-left hover:underline"
                                    >
                                      <span className={`w-2 h-2 rounded-full shrink-0 ${c.dot}`} />
                                      <span className="text-xs font-semibold text-slate-100 truncate">{mat?.nome || 'Materia'}</span>
                                    </button>
                                    <span className="text-xs font-semibold ds-num text-white shrink-0">{formatHoursMinutes(v.ore)}</span>
                                  </div>
                                  {modes.length > 0 && (
                                    <p className="text-[11px] ds-num flex flex-wrap gap-x-2.5 gap-y-0.5 text-slate-400">
                                      {modes.map((m) => (
                                        <span key={m.l} className={m.t}>
                                          {m.l} {formatHoursMinutes(m.h)}
                                        </span>
                                      ))}
                                    </p>
                                  )}
                                  {i === 0 && (
                                    <div className="flex items-center gap-2 pt-0.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          goTo(ROUTES.MISSION_CONTROL);
                                          requestIntent(INTENT.TIMER_FOCUS_ON, {
                                            materiaId: v.materiaId,
                                            intent: dominant?.intent || 'STUDIO'
                                          });
                                        }}
                                        className="ds-btn ds-btn-secondary ds-btn-sm !min-h-[1.65rem] !py-0.5 !px-2 !text-[11px]"
                                      >
                                        <Icon name="play" className="w-3 h-3" />
                                        Avvia Focus
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          goTo(ROUTES.QUADRANT_HUB);
                                          requestIntent(INTENT.WEBMATRIX_OPEN, { materiaId: v.materiaId });
                                        }}
                                        className="ds-btn ds-btn-quiet ds-btn-sm !min-h-[1.65rem] !py-0.5 !px-2 !text-[11px]"
                                      >
                                        Web-Matrix
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {g.gcal?.visibleEvents?.length > 2 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {g.gcal.visibleEvents.slice(2).map((ev) => (
                              <span key={ev.id} className="inline-flex items-center gap-1 rounded-md border border-line bg-panel px-2 py-0.5 text-[11px] text-slate-300">
                                <span className="ds-num text-slate-500">{ev.allDay ? 'Giorno' : minutesToTimeString(ev.startMin)}</span>
                                <span className="truncate max-w-[200px]">{ev.title}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="px-5 py-3 border-t border-line flex items-center justify-between gap-3 flex-wrap">
              <p className="text-xs text-slate-500">
                Giorni di riposo, ore al giorno e orari si cambiano in Karen OS Settings › Piano di studio.
              </p>
              <button type="button" onClick={() => goTo(ROUTES.CORE_CONFIG)} className={`${BTN_GHOST} ${BTN_SM}`}>
                <Icon name="sliders" className="w-3.5 h-3.5" />
                Impostazioni del piano
              </button>
            </div>
          </section>

          {gcalEnabled && gcalPreview && (
            <section className={`${CARD_NOPAD}`} aria-label="Incastro orario Google Calendar">
              <button
                type="button"
                onClick={() => setSlotsOpen((v) => !v)}
                aria-expanded={slotsOpen}
                className="w-full flex items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-white/[0.02] transition-colors"
              >
                <div className="min-w-0">
                  <h2 className="text-[15px] font-semibold text-white flex items-center gap-2 flex-wrap">
                    <Icon name="calendar" className="w-4 h-4 text-secondary" />
                    Incastro orario export ({gcalPreview.calendarName})
                    <span className={BADGE.blue}>
                      {gcalPreview.studyBlockCount} blocchi · {gcalPreview.examCount} appelli
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Slot liberi calcolati attorno agli impegni reali di Google Calendar e alle lezioni Campus (finestra{' '}
                    {state.settings?.googleCalendar?.studyWindowStart || '09:00'}–{state.settings?.googleCalendar?.studyWindowEnd || '21:00'}).
                  </p>
                </div>
                <Icon name="chevronDown" className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${slotsOpen ? 'rotate-180' : ''}`} />
              </button>

              {slotsOpen && (
                <div className="border-t border-line px-5 py-4 space-y-2.5">
                  {gcalPreview.events.length === 0 ? (
                    <p className="text-xs text-slate-500">Nessun blocco o appello da esportare nella finestra selezionata.</p>
                  ) : (
                    <ul className="divide-y divide-white/[0.05] max-h-80 overflow-y-auto af-scroll">
                      {gcalPreview.events.map((ev) => (
                        <li key={ev.afUid} className="py-2 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0 flex items-center gap-2.5">
                            <span className={`ds-badge ${ev.kind === 'EXAM' ? 'ds-badge-red' : 'ds-badge-blue'} shrink-0`}>
                              {ev.kind === 'EXAM' ? 'Appello' : `${ev.startTime}–${ev.endTime}`}
                            </span>
                            <span className="font-medium text-slate-200 truncate">{ev.title}</span>
                          </div>
                          <span className="text-slate-500 ds-num shrink-0">{formatDateShort(ev.dateKey, oggi)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>
          )}
        </>
      )}

      <ConfirmDialog
        open={!!confermaScenario}
        onClose={() => setConfermaScenario(null)}
        onConfirm={() => {
          applica(confermaScenario);
          setConfermaScenario(null);
        }}
        title="Cambiare l’appello obiettivo?"
        message={
          confermaScenario
            ? `${byId.get(confermaScenario.applica?.materiaId)?.nome || ''}: il piano punterà all’appello del ${confermaScenario.applica?.data}. Puoi tornare indietro in ogni momento dal Web-Matrix.`
            : ''
        }
        confirmLabel="Sposta l’obiettivo"
        danger={false}
      />

      <Suspense fallback={null}>
        {bridgeOpen && <IntelligenceBridgeModal open={bridgeOpen} onClose={() => setBridgeOpen(false)} />}
      </Suspense>
    </div>
  );
}
