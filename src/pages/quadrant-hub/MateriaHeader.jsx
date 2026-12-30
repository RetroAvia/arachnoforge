import React from 'react';
import { Icon } from '../../components/Icons.jsx';
import { CARD_NOPAD, BADGE } from '../../utils/designSystem.js';
import { formatDateOnlyHuman, formatHoursMinutes, daysUntilDateOnly } from '../../utils/dateUtils.js';
import { NODE_STATUS } from '../../utils/skillTree.js';
import { formatoMeta, targetAppello, haProvaScritta } from '../../utils/appelli.js';
import { plurale } from '../../utils/format.js';
import {
  tipoPianoOf,
  TIPO_PIANO,
  TIPO_PIANO_META,
  isUngradedMateria,
  materiaAnno,
  materiaSemestre,
  semestreLabel
} from '../../data/vanvitelliCourseMap.js';
import { materiaWorkBreakdown } from '../../utils/sintesiEngine.js';
import { NOTION_COURSE_META } from '../../data/notionUniversitySeed.js';

// =====================================================================
// V41 — Testata della materia aperta nel Web-Matrix: chi è, quando è
// l'esame, quanto manca, a che punto sei, e le azioni. Prima le stesse
// informazioni erano sparse fra tre righe di testo colorato e sei
// pulsanti di peso uguale; ora c'è una gerarchia: prima il nome, poi i
// quattro numeri che contano, poi l'avanzamento per stato.
// =====================================================================

function Fact({ icon, label, value, hint, tone = 'text-slate-100', title, onClick }) {
  const body = (
    <>
      <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
        <Icon name={icon} className="w-3.5 h-3.5 shrink-0" />
        {label}
        {onClick && <Icon name="chevronDown" className="w-3 h-3 text-slate-600 group-hover:text-slate-300 transition-colors" />}
      </p>
      <p className={`mt-1 text-sm font-semibold ds-num truncate ${tone}`}>{value}</p>
      {hint && <p className="text-[11px] leading-snug text-slate-500 line-clamp-2">{hint}</p>}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className="group min-w-0 text-left rounded-lg -m-1.5 p-1.5 hover:bg-white/[0.035] transition-colors"
      >
        {body}
      </button>
    );
  }
  return (
    <div className="min-w-0" title={title}>
      {body}
    </div>
  );
}

// V42 — i quattro pilastri veri della prontezza.
const PILLAR_LABEL = { coverage: 'copertura', memory: 'memoria', practice: 'esercizi', feasibility: 'fattibilità' };
const PILLAR_KNOWN = { coverage: 'hasNodes', memory: 'hasMemory', practice: 'hasPractice', feasibility: 'hasFeasibility' };

/** Il pilastro più basso fra quelli misurati davvero: è lì che conviene lavorare. */
function weakestPillar(readiness) {
  if (!readiness?.parts || !readiness?.known) return null;
  let worst = null;
  Object.keys(PILLAR_LABEL).forEach((k) => {
    const v = Number(readiness.parts[k]);
    if (!readiness.known[PILLAR_KNOWN[k]] || !Number.isFinite(v)) return;
    if (!worst || v < worst.value) worst = { key: k, value: v };
  });
  return worst;
}

const STATUS_ORDER = [
  { key: NODE_STATUS.COMPLETED, label: 'completati', dot: 'bg-emerald-400' },
  { key: NODE_STATUS.NEEDS_REVIEW, label: 'da ripassare', dot: 'bg-accent' },
  { key: NODE_STATUS.IN_PROGRESS, label: 'in corso', dot: 'bg-cyan-400' },
  { key: NODE_STATUS.AVAILABLE, label: 'da studiare', dot: 'bg-secondary' },
  { key: NODE_STATUS.LOCKED, label: 'Boss in attesa', dot: 'bg-slate-500' }
];

/**
 * V42 — la PROSSIMA PROVA dell'appello obiettivo (dopo lo scritto, l'orale),
 * con il formato e, se c'è, la seconda prova.
 */
function examLine(materia, quota, planningDate) {
  const meta = formatoMeta(materia);
  const app = targetAppello(materia);
  if (!planningDate && !materia.examDate) return { value: 'Da fissare', hint: 'Nessun appello in calendario', tone: 'text-slate-400' };
  const data = planningDate || materia.examDate;
  const days = daysUntilDateOnly(data);
  const date = formatDateOnlyHuman(data);
  const orale = app && app.scritto && app.orale && data === app.scritto ? ` · orale ${formatDateOnlyHuman(app.orale)}` : '';
  const prova = app && app.orale && data === app.orale && app.scritto ? `${meta.secondaLabel || 'Orale'}: ` : '';
  if (materia.examPassed) return { value: date, hint: 'Appello sostenuto', tone: 'text-slate-300' };
  if (quota?.dataScaduta || (days != null && days < 0)) return { value: date, hint: 'Appello passato: registra l’esito', tone: 'text-accent' };
  if (days === 0) return { value: `${prova}oggi`, hint: `${date}${orale}`, tone: 'text-primary' };
  if (days === 1) return { value: `${prova}domani`, hint: `${date}${orale}`, tone: 'text-primary' };
  return { value: `${prova}${date}`, hint: `tra ${days} giorni · ${meta.short}${orale}`, tone: days <= 7 ? 'text-accent' : 'text-slate-100' };
}

export default function MateriaHeader({
  materia,
  planningDate = null,
  course,
  quota,
  estimate,
  calibration = null,
  onSimulazione,
  onOrale,
  onRicostruisci,
  readiness,
  verdictMeta,
  goblinActive,
  statusCounts,
  totalNodes,
  oreLezioneMin,
  onEdit,
  onDelete,
  onShowReadiness,
  onEnrichNodes = null,
  recommendedStep = null,
  onOpenRecommendedNode = null,
  onFocusRecommendedStep = null
}) {
  const archiviata = !!materia.examPassed;
  const exam = examLine(materia, quota, planningDate);
  const done = statusCounts[NODE_STATUS.COMPLETED] + statusCounts[NODE_STATUS.NEEDS_REVIEW];
  const pct = totalNodes > 0 ? Math.round((done / totalNodes) * 100) : 0;
  const work = materiaWorkBreakdown(materia, calibration);
  const scritto = haProvaScritta(materia);
  const workSum = work.oreSintesiTotali + work.oreStudioTotali + work.oreEserciziTotali;

  let finePrevista = { value: '—', hint: 'Aggiungi gli argomenti', tone: 'text-slate-400', title: undefined };
  if (archiviata) {
    finePrevista = {
      value: Number.isFinite(materia.voto) ? `${materia.voto}${materia.lode ? ' e lode' : ''}/30` : 'Superato',
      hint: materia.examPassedDate ? `verbalizzato il ${formatDateOnlyHuman(materia.examPassedDate)}` : 'Esame archiviato',
      tone: 'text-emerald-300'
    };
  } else if (estimate?.done) {
    finePrevista = { value: 'Programma chiuso', hint: 'Restano solo i ripassi', tone: 'text-emerald-300' };
  } else if (quota && !quota.frozen && quota.finePrevistaDateKey) {
    // V42 — la fine prevista del piano GLOBALE: con le altre materie in
    // calendario, non questa da sola a tempo pieno.
    const late = (Number(quota.lateHours) || 0) > 0.05;
    finePrevista = {
      value: formatDateOnlyHuman(quota.finePrevistaDateKey),
      hint: late ? `${formatHoursMinutes(quota.lateHours)} scoperte all’esame` : `${formatHoursMinutes(quota.hoursRemaining)} residue, nel piano con le altre materie`,
      tone: late ? 'text-primary' : 'text-secondary',
      title: 'Calcolata dal planner su tutte le materie, al tuo ritmo reale'
    };
  } else if (estimate?.dateKey) {
    const late = materia.examDate && estimate.dateKey > materia.examDate;
    finePrevista = {
      value: formatDateOnlyHuman(estimate.dateKey),
      hint: `${formatHoursMinutes(estimate.totalHoursNeeded)} residue${estimate.senzaNodi ? ' (stima dai CFU)' : ''}`,
      tone: late ? 'text-primary' : 'text-secondary',
      title: estimate.senzaNodi
        ? `Nessun argomento ancora: ${formatHoursMinutes(estimate.totalHoursNeeded)} stimate dai CFU (~${plurale(estimate.totalDaysNeeded, 'giorno', 'giorni')} al tuo ritmo). Mappa il programma per una stima vera.`
        : `${formatHoursMinutes(estimate.totalHoursNeeded)} stimate su ${plurale(estimate.remaining, 'argomento ancora aperto', 'argomenti ancora aperti')} (~${plurale(estimate.totalDaysNeeded, 'giorno', 'giorni')} a ritmo sostenibile)`
    };
  }

  const tipo = tipoPianoOf(materia);
  const anno = materiaAnno(materia);
  const sem = semestreLabel(materiaSemestre(materia));
  const annoSem = [anno ? `${anno}° anno` : null, sem || null].filter(Boolean).join(' · ');
  const baseLabel = course
    ? 'piano di studi'
    : tipo === TIPO_PIANO.EXTRA
    ? 'Sovrannumerario · fuori dalla laurea'
    : TIPO_PIANO_META[tipo]?.label || 'Materia libera';
  const notionMeta = materia.courseId ? NOTION_COURSE_META[materia.courseId] : null;
  const professore = (materia.professore || notionMeta?.professore || '').trim();
  const schedaUrl = (materia.schedaUrl || notionMeta?.schedaUrl || '').trim();
  const eyebrow = annoSem ? `${annoSem} · ${baseLabel}` : baseLabel;
  const vMeta = readiness && verdictMeta ? verdictMeta[readiness.verdict] || verdictMeta.UNKNOWN : null;
  const readinessLabel = vMeta ? vMeta.short : '';
  const readinessTone = vMeta ? vMeta.tone : 'text-slate-400';
  const weakest = weakestPillar(readiness);

  return (
    <section className={`${CARD_NOPAD} ${goblinActive ? '!border-primary/40' : ''}`} aria-label={`Materia ${materia.nome}`}>
      {goblinActive && (
        <div className="flex items-start gap-3 px-4 sm:px-5 py-3 border-b border-primary/25 bg-primary/[0.07]">
          <Icon name="skull" className="w-5 h-5 text-primary shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-primary">Green Goblin Protocol attivo</p>
            <p className="text-[13px] text-slate-400 mt-0.5">
              Esame fra tre giorni o meno: niente argomenti nuovi. Ripassa e allenati nel Sinister Six Simulator.
            </p>
          </div>
        </div>
      )}

      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="ds-eyebrow">{eyebrow}</p>
            <div className="mt-1 flex items-center gap-2 flex-wrap">
              <h2 className="text-xl sm:text-[22px] font-bold tracking-tight text-white break-words min-w-0">{materia.nome}</h2>
              <span className={BADGE.blue}>{materia.cfu} CFU</span>
              {isUngradedMateria(materia) && <span className={BADGE.slate}>Idoneità</span>}
              {materia.ricostruzione && !archiviata && (
                <span className={BADGE.amber} title="Materia in ricostruzione da zero">
                  <Icon name="refresh" className="w-3 h-3" />
                  In ricostruzione
                </span>
              )}
              {archiviata && (
                <span className={BADGE.green}>
                  <Icon name="trophy" className="w-3 h-3" />
                  Superato
                </span>
              )}
              {quota?.status === 'CONGELATA' && !archiviata && (
                <span className={BADGE.slate} title="Propedeuticità mancanti: esclusa dal planner automatico">
                  <Icon name="lock" className="w-3 h-3" />
                  Congelata
                </span>
              )}
              {!archiviata && oreLezioneMin > 0 && (
                <span className={BADGE.cyan} title="Ore di lezione a settimana nel semestre in corso (Empire State University)">
                  <Icon name="calendar" className="w-3 h-3" />
                  {formatHoursMinutes(oreLezioneMin / 60)} di lezione a settimana
                </span>
              )}
            </div>
            {(professore || schedaUrl) && (
              <div className="mt-2 flex items-center gap-3 flex-wrap text-xs text-slate-400">
                {professore && (
                  <span className="inline-flex items-center gap-1.5">
                    <Icon name="user" className="w-3.5 h-3.5 text-slate-500" />
                    <span>Prof. {professore}</span>
                  </span>
                )}
                {schedaUrl && (
                  <a
                    href={schedaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-secondary hover:underline"
                  >
                    <Icon name="link" className="w-3.5 h-3.5" />
                    <span>Scheda Corso Vanvitelli</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('af:open-formulary'))}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-secondary transition-colors"
                >
                  <Icon name="book" className="w-3.5 h-3.5" />
                  <span>Formulario</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button type="button" onClick={onEdit} className="ds-icon-btn" aria-label="Modifica materia" title="Modifica materia">
              <Icon name="edit" className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="ds-icon-btn hover:!text-primary"
              aria-label="Elimina materia"
              title="Elimina materia"
            >
              <Icon name="trash" className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 min-[1360px]:grid-cols-4 gap-x-5 gap-y-4">
          <Fact icon="calendar" label="Esame" value={exam.value} hint={exam.hint} tone={exam.tone} />
          <Fact
            icon={archiviata ? 'trophy' : 'bolt'}
            label={archiviata ? 'Voto' : 'Fine prevista'}
            value={finePrevista.value}
            hint={finePrevista.hint}
            tone={finePrevista.tone}
            title={finePrevista.title}
          />
          {archiviata ? (
            <Fact icon="chartBar" label="CFU acquisiti" value={`${materia.cfu} CFU`} hint="Contano per la media ponderata" />
          ) : readiness && readiness.verdict === 'UNKNOWN' ? (
            <Fact
              icon="gauge"
              label="Prontezza d'esame"
              value="Dati insufficienti"
              hint="Mappa gli argomenti e fissa la data"
              tone="text-slate-400"
              title="Mostra il dettaglio della prontezza d'esame"
              onClick={onShowReadiness}
            />
          ) : readiness ? (
            <Fact
              icon="gauge"
              label="Prontezza d'esame"
              value={`${readiness.score}/100 · ${readinessLabel}`}
              hint={
                weakest && weakest.value < 0.75
                  ? `punto debole: ${PILLAR_LABEL[weakest.key]} ${Math.round(weakest.value * 100)}%`
                  : 'nessun punto debole evidente'
              }
              tone={readinessTone}
              title="Mostra il dettaglio della prontezza d'esame"
              onClick={onShowReadiness}
            />
          ) : (
            <Fact icon="gauge" label="Prontezza d'esame" value="—" hint="Servono argomenti e data" tone="text-slate-400" />
          )}
          <Fact
            icon="layers"
            label="Argomenti"
            value={totalNodes > 0 ? `${done} su ${totalNodes} chiusi` : 'Nessuno'}
            hint={totalNodes > 0 ? `${pct}% del programma` : 'Mappa il programma'}
          />
        </div>

        {!archiviata && recommendedStep?.node && (
          <div className="mt-4 rounded-xl border border-secondary/30 bg-secondary/[0.06] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0 flex items-start gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-secondary/15 text-secondary flex items-center justify-center shrink-0 mt-0.5">
                <Icon name="bolt" className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-secondary">Consigliato ora</span>
                  <span
                    className={`${
                      recommendedStep.tone === 'amber'
                        ? BADGE.amber
                        : recommendedStep.tone === 'cyan'
                        ? BADGE.cyan
                        : recommendedStep.tone === 'green'
                        ? BADGE.green
                        : BADGE.blue
                    } !text-[10px] !py-0 !px-1.5`}
                  >
                    {recommendedStep.badge}
                  </span>
                </div>
                <p className="text-sm font-semibold text-white truncate mt-0.5">{recommendedStep.node.nome}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {onOpenRecommendedNode && (
                <button type="button" onClick={() => onOpenRecommendedNode(recommendedStep.node)} className="ds-btn ds-btn-ghost ds-btn-sm">
                  Apri scheda
                </button>
              )}
              {onFocusRecommendedStep && (
                <button type="button" onClick={() => onFocusRecommendedStep(recommendedStep)} className="ds-btn ds-btn-secondary ds-btn-sm">
                  <Icon name="play" className="w-3.5 h-3.5" />
                  Avvia Focus
                </button>
              )}
            </div>
          </div>
        )}

        {!archiviata && (onSimulazione || onOrale || onRicostruisci) && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {onOrale && (
              <button type="button" onClick={onOrale} className="ds-btn ds-btn-ghost ds-btn-sm" title="Domande dai tuoi appunti, una alla volta, come all'orale">
                <Icon name="speaker" className="w-3.5 h-3.5 text-secondary" />
                Interrogazione orale
              </button>
            )}
            {onSimulazione && (
              <button type="button" onClick={onSimulazione} className="ds-btn ds-btn-ghost ds-btn-sm" title="Registra una prova d'esame completa a tempo">
                <Icon name="flag" className="w-3.5 h-3.5 text-accent" />
                Registra simulazione
              </button>
            )}
            {onRicostruisci && totalNodes > 0 && (
              <button type="button" onClick={onRicostruisci} className="ds-btn ds-btn-quiet ds-btn-sm" title="Per le materie che ricostruisci da capo in sessione">
                <Icon name="refresh" className="w-3.5 h-3.5" />
                Ricomincia da zero
              </button>
            )}
          </div>
        )}

        {totalNodes > 0 && workSum > 0 && (
          <div className="mt-4 pt-4 border-t border-line space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="ds-eyebrow flex items-center gap-1.5">
                Ripartizione impegno
                {scritto && !archiviata && (
                  <span className={`${BADGE.cyan} !text-[10px] !py-0 !px-1.5`}>Prova scritta</span>
                )}
              </span>
              <span className="text-[11px] text-slate-400 ds-num">
                {formatHoursMinutes(work.oreTracciateTotali)} svolte · {formatHoursMinutes(work.oreResidue)} residue
              </span>
            </div>
            <div className="flex h-2 rounded-full overflow-hidden bg-white/[0.06] gap-px" aria-hidden="true">
              {work.oreSintesiTotali > 0 && (
                <span className="h-full bg-accent" style={{ width: `${(work.oreSintesiTotali / workSum) * 100}%` }} />
              )}
              {work.oreStudioTotali > 0 && (
                <span className="h-full bg-secondary" style={{ width: `${(work.oreStudioTotali / workSum) * 100}%` }} />
              )}
              {work.oreEserciziTotali > 0 && (
                <span className="h-full bg-cyan-400" style={{ width: `${(work.oreEserciziTotali / workSum) * 100}%` }} />
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="ds-well !p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-accent shrink-0" />
                    Sintesi
                  </span>
                  <span className="text-[11px] text-slate-500 ds-num">
                    {work.oreSintesiTotali > 0 ? `${Math.min(100, Math.round((work.oreSintesiFatte / work.oreSintesiTotali) * 100))}%` : '—'}
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-100 ds-num">
                  {formatHoursMinutes(work.oreSintesiFatte)}
                  {work.oreSintesiTotali > 0 && <span className="text-slate-500 font-normal"> / {formatHoursMinutes(work.oreSintesiTotali)}</span>}
                </p>
                {work.oreSintesiTotali > 0 && (
                  <div className="ds-progress !h-1">
                    <span className="bg-accent" style={{ width: `${Math.min(100, Math.round((work.oreSintesiFatte / work.oreSintesiTotali) * 100))}%` }} />
                  </div>
                )}
              </div>

              <div className="ds-well !p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-secondary shrink-0" />
                    Teoria
                  </span>
                  <span className="text-[11px] text-slate-500 ds-num">
                    {work.oreStudioTotali > 0 ? `${Math.min(100, Math.round((work.oreStudioFatte / work.oreStudioTotali) * 100))}%` : '—'}
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-100 ds-num">
                  {formatHoursMinutes(work.oreStudioFatte)}
                  <span className="text-slate-500 font-normal"> / {formatHoursMinutes(work.oreStudioTotali)}</span>
                </p>
                {work.oreStudioTotali > 0 && (
                  <div className="ds-progress !h-1">
                    <span className="bg-secondary" style={{ width: `${Math.min(100, Math.round((work.oreStudioFatte / work.oreStudioTotali) * 100))}%` }} />
                  </div>
                )}
              </div>

              <div
                className={`ds-well !p-2.5 space-y-1 ${
                  scritto && !archiviata ? '!border-cyan-400/35 !bg-cyan-500/[0.05]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-medium flex items-center gap-1.5 ${scritto ? 'text-cyan-200' : 'text-slate-400'}`}>
                    <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" />
                    Esercizi
                  </span>
                  {work.eserciziMinimi > 0 && (
                    <span className="text-[11px] text-cyan-300/80 ds-num">
                      {Math.min(100, Math.round((work.eserciziSvolti / work.eserciziMinimi) * 100))}%
                    </span>
                  )}
                </div>
                <p className="text-xs font-semibold text-slate-100 ds-num">
                  {work.eserciziMinimi > 0 ? (
                    <>
                      {work.eserciziSvolti}/{work.eserciziMinimi} es.
                      <span className="text-slate-500 font-normal"> · {formatHoursMinutes(work.oreEserciziResidue)} res.</span>
                    </>
                  ) : (
                    formatHoursMinutes(work.oreEserciziFatte)
                  )}
                </p>
                {work.eserciziMinimi > 0 && (
                  <div className="ds-progress !h-1">
                    <span className="bg-cyan-400" style={{ width: `${Math.min(100, Math.round((work.eserciziSvolti / work.eserciziMinimi) * 100))}%` }} />
                  </div>
                )}
                {scritto && !archiviata && work.nodiConTargetEsercizi === 0 && onEnrichNodes && (
                  <button
                    type="button"
                    onClick={onEnrichNodes}
                    className="block text-[11px] font-medium text-cyan-300 hover:text-cyan-200 transition-colors"
                  >
                    Stima target con IA →
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {totalNodes > 0 && (
          <div className="mt-4 pt-4 border-t border-line">
            <div className="flex h-1.5 rounded-full overflow-hidden bg-white/[0.07] gap-px" aria-hidden="true">
              {STATUS_ORDER.map((s) =>
                statusCounts[s.key] > 0 ? (
                  <span key={s.key} className={`h-full ${s.dot}`} style={{ width: `${(statusCounts[s.key] / totalNodes) * 100}%` }} />
                ) : null
              )}
            </div>
            <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
              {STATUS_ORDER.filter((s) => statusCounts[s.key] > 0).map((s) => (
                <li key={s.key} className="flex items-center gap-1.5 text-xs text-slate-400 ds-num">
                  <span className={`w-2 h-2 rounded-full ${s.dot}`} aria-hidden="true" />
                  <span className="text-slate-200 font-semibold">{statusCounts[s.key]}</span> {s.label}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
