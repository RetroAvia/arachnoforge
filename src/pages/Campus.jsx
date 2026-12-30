import React, { useEffect, useId, useMemo, useState } from 'react';
import { useArachnoForge, useFocusTimerContext } from '../context/ArachnoForgeContext.jsx';
import { Icon } from '../components/Icons.jsx';
import Modal from '../components/Modal.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Dropdown from '../components/Dropdown.jsx';
import { goTo, ROUTES } from '../hooks/useArachnoForgeRouter.js';
import { CARD, INPUT, LABEL, BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST, BADGE } from '../utils/designSystem.js';
import PageHeader from '../components/PageHeader.jsx';
import { formatDateOnlyHuman, formatHoursMinutes, getDateKey, addDaysToDateOnly } from '../utils/dateUtils.js';
import {
  FASE,
  FASE_META,
  TIPO_LEZIONE,
  TIPO_LEZIONE_META,
  GIORNI,
  GIORNI_BREVI,
  isoWeekday,
  startOfWeek,
  timeToMinutes,
  minutesOfDay,
  focusSemester,
  suggestSemestre,
  validateLezione,
  isValidDateKey,
  STATO_LEZIONE,
  ESITO_LEZIONE,
  argomentiSintesi
} from '../utils/campusEngine.js';
import { pagineLabel } from '../utils/format.js';
import { colorFor } from '../utils/materiaColors.js';
import CompitiBoard from './campus/CompitiBoard.jsx';

/**
 * V39.0 — EMPIRE STATE UNIVERSITY.
 *
 * L'università di Peter Parker, e la pagina in cui l'app impara in che
 * fase dell'anno sei. Tre cose, in ordine di frequenza d'uso:
 *
 *  1. OGGI — le lezioni di oggi, la prossima, e soprattutto la CODA DA
 *     SISTEMARE: le lezioni già finite che non hai ancora trasformato in
 *     appunti. Un tocco su "Avvia sintesi" fa partire il timer in modo
 *     Sintesi sull'argomento giusto e ti porta a Mission Control.
 *  2. ORARIO — la settimana del semestre, con le materie prese dal
 *     Web-Matrix: nessuna materia esiste qui senza esistere là.
 *  3. STARE AL PASSO — per ogni materia, quanta sintesi le lezioni già
 *     fatte questa settimana richiedono, e quanta ne hai fatta.
 *
 * Tutti i numeri vengono da `derived.campus` (utils/campusEngine.js):
 * questa pagina non calcola niente, disegna.
 */

const HOUR_PX = 56;

function minutiLabel(min) {
  return formatHoursMinutes((Number(min) || 0) / 60);
}

/** "fra 40 min" oggi, "domani alle 09:00", "mercoledì alle 11:00". */
function quandoProssima(p) {
  if (!p) return '';
  if (p.giorniDistanza === 0) {
    const min = p.minutiAllInizio;
    if (min <= 0) return 'adesso';
    if (min < 60) return `fra ${min} min`;
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? `fra ${h}h ${m}m` : `fra ${h}h`;
  }
  if (p.giorniDistanza === 1) return `domani alle ${p.inizio}`;
  return `${GIORNI[p.giorno].toLowerCase()} alle ${p.inizio}`;
}

/** Disposizione delle lezioni sovrapposte dello stesso giorno, affiancate. */
function layoutDay(lezioni) {
  const sorted = lezioni.toSorted((a, b) => timeToMinutes(a.inizio) - timeToMinutes(b.inizio));
  const out = [];
  let cluster = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = [];
    cluster.forEach((l) => {
      const start = timeToMinutes(l.inizio);
      let idx = cols.findIndex((end) => end <= start);
      if (idx === -1) {
        idx = cols.length;
        cols.push(0);
      }
      cols[idx] = timeToMinutes(l.fine);
      out.push({ ...l, col: idx });
    });
    const n = cols.length;
    out.slice(out.length - cluster.length).forEach((l) => {
      l.cols = n;
    });
    cluster = [];
    clusterEnd = -1;
  };
  sorted.forEach((l) => {
    if (cluster.length && timeToMinutes(l.inizio) >= clusterEnd) flush();
    cluster.push(l);
    clusterEnd = Math.max(clusterEnd, timeToMinutes(l.fine));
  });
  if (cluster.length) flush();
  return out;
}

/** Testata di una sezione della pagina: icona, titolo, sottotitolo, azioni a destra. */
function SectionHead({ icon, iconTone = 'text-slate-300', title, subtitle, children }) {
  return (
    <div className="flex items-start justify-between gap-3 flex-wrap">
      <div className="flex items-start gap-3 min-w-0">
        {icon && (
          <span className={`ds-icon-tile ${iconTone}`}>
            <Icon name={icon} className="w-[18px] h-[18px]" />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-white leading-snug">{title}</h2>
          {subtitle && <p className="text-[13px] text-slate-400 mt-0.5 leading-relaxed">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

/* ================================================================== *
 * FASE
 * ================================================================== */

function PhaseCard({ snap, onSetOverride }) {
  const meta = FASE_META[snap.fase];
  const idFino = useId();
  const [finoA, setFinoA] = useState(() => addDaysToDateOnly(startOfWeek(snap.oggi), 6));
  const scelta = snap.automatica ? 'AUTO' : snap.fase;

  const imposta = (valore) => {
    if (valore === 'AUTO') onSetOverride(null);
    else onSetOverride(valore, isValidDateKey(finoA) && finoA >= snap.oggi ? finoA : addDaysToDateOnly(snap.oggi, 6));
  };

  let dettaglio;
  if (snap.semestre) {
    dettaglio = `${snap.semestre.nome} · settimana ${snap.settimana} di ${snap.settimaneTotali} · ${
      snap.giorniAllaFine > 0 ? `${snap.giorniAllaFine} giorni alla fine delle lezioni` : 'ultimo giorno di lezioni'
    }`;
  } else if (snap.prossimoSemestre) {
    dettaglio = `Nessun periodo di lezione in corso. ${snap.prossimoSemestre.nome} inizia ${
      snap.giorniAlProssimo === 1 ? 'domani' : `fra ${snap.giorniAlProssimo} giorni`
    }.`;
  } else {
    dettaglio = 'Nessun periodo di lezione in corso.';
  }

  return (
    <section className={`${CARD} space-y-4 h-full`} aria-label="Fase di studio">
      <div className="flex items-start gap-3">
        <span className={`ds-icon-tile ${meta.tone}`}>
          <Icon name={meta.icon} className="w-[18px] h-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="ds-eyebrow">Fase di studio</p>
          <p className={`text-lg font-bold tracking-tight ${meta.tone}`}>{meta.titolo}</p>
          <p className="text-[13px] text-slate-300 mt-0.5 leading-relaxed">{dettaglio}</p>
          {snap.sospeso && <p className="text-[13px] text-accent mt-1">Oggi le lezioni sono sospese.</p>}
        </div>
      </div>

      <p className="text-[13px] text-slate-400 leading-relaxed">{meta.descrizione}</p>

      <div className="space-y-2">
        <p className="ds-label !mb-0">Modalità</p>
        <div className="space-y-1.5" role="radiogroup" aria-label="Modalità di studio">
          {[
            { v: 'AUTO', label: 'Automatica', hint: 'Decide Karen dal calendario dei semestri', icon: 'radar' },
            { v: FASE.LEZIONI, label: 'Lezioni', hint: 'Forza la modalità lezioni', icon: FASE_META.LEZIONI.icon },
            { v: FASE.SESSIONE, label: 'Sessione', hint: 'Forza la modalità sessione', icon: FASE_META.SESSIONE.icon }
          ].map((o) => {
            const attivo = scelta === o.v;
            return (
              <button
                key={o.v}
                type="button"
                role="radio"
                aria-checked={attivo}
                onClick={() => imposta(o.v)}
                className={`w-full flex items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                  attivo ? 'border-secondary/50 bg-secondary/[0.08]' : 'border-line bg-surface/70 hover:border-line-strong'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    attivo ? 'border-secondary' : 'border-white/25'
                  }`}
                  aria-hidden="true"
                >
                  {attivo && <span className="w-2 h-2 rounded-full bg-secondary" />}
                </span>
                <Icon name={o.icon} className={`w-4 h-4 shrink-0 ${attivo ? 'text-secondary' : 'text-slate-500'}`} />
                <span className="min-w-0">
                  <span className={`block text-sm font-medium ${attivo ? 'text-white' : 'text-slate-300'}`}>{o.label}</span>
                  <span className="block text-[11px] text-slate-500 leading-snug">{o.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
        {snap.automatica ? null : (
          <div className="flex items-center gap-2 flex-wrap text-xs text-slate-400">
            <span>Forzata fino al</span>
            <label htmlFor={idFino} className="sr-only">
              Data di scadenza della forzatura
            </label>
            <input
              id={idFino}
              type="date"
              value={snap.override?.finoA || finoA}
              min={snap.oggi}
              onChange={(e) => {
                setFinoA(e.target.value);
                if (isValidDateKey(e.target.value) && e.target.value >= snap.oggi) onSetOverride(snap.fase, e.target.value);
              }}
              className={`${INPUT} ds-input-sm !w-auto`}
            />
            <span className="text-slate-500">poi torna automatica.</span>
          </div>
        )}
      </div>
    </section>
  );
}

/* ================================================================== *
 * OGGI
 * ================================================================== */

/** V40.0 — stato di sintesi di una lezione già finita, come chip. */
const SINTESI_CHIP = {
  [STATO_LEZIONE.DA_FARE]: { label: 'da sistemare', cls: 'ds-badge ds-badge-amber' },
  [STATO_LEZIONE.FATTA]: { label: 'sistemata', cls: 'ds-badge ds-badge-green', manuale: true },
  [STATO_LEZIONE.FATTA_APP]: { label: 'sistemata', cls: 'ds-badge ds-badge-green' },
  [STATO_LEZIONE.FATTA_NODI]: { label: 'sistemata sui nodi', cls: 'ds-badge ds-badge-green' },
  [STATO_LEZIONE.SALTATA]: { label: 'niente da sistemare', cls: 'ds-badge ds-badge-slate', manuale: true },
  [STATO_LEZIONE.NIENTE]: { label: 'nessuna fonte aperta', cls: 'ds-badge ds-badge-slate !text-slate-500' }
};

const MOTIVO_NIENTE = {
  NESSUNA_FONTE: 'nessuna fonte nei nodi',
  PRIMA_DELLE_FONTI: 'prima delle fonti',
  FONTI_CHIUSE: 'fonti già snellite'
};

/**
 * V40.2 — Voci del selettore "Su quale argomento?": i nodi aperti della
 * materia in ordine d'albero, più "nessun argomento preciso".
 */
function opzioniArgomento(argomenti) {
  const voci = argomenti.map((a) => {
    const stato =
      a.totali === 0
        ? 'senza fonti'
        : a.residue > 0 && !a.conclusa
        ? `${pagineLabel(a.residue)} da snellire`
        : 'sintesi chiusa';
    return {
      value: a.id,
      label: a.nome,
      depth: a.profondita,
      hint: [stato, a.avviato ? 'in corso' : null, a.consigliato ? 'suggerito' : null].filter(Boolean).join(' · ')
    };
  });
  voci.push({ value: '', label: 'Nessun argomento preciso', hint: 'La sessione conta per la lezione, ma non aggiorna nessun nodo' });
  return voci;
}

function TodayCard({ snap, materieById, onAvviaSintesi, onEsito }) {
  const prossima = snap.prossima;
  // V40.2 — l'argomento scelto per ogni materia in coda. Finché non lo
  // tocchi vale quello suggerito; la scelta resta finché resti qui.
  const [argomentoScelto, setArgomentoScelto] = useState({});
  const lezioniInCoda = snap.coda.reduce((n, l) => n + l.lezioniDaSistemare, 0);
  const renderStato = (l, chip, dove) => {
    if (!chip) {
      return (
        <span className={`text-xs font-medium whitespace-nowrap ${l.stato === 'IN_CORSO' ? 'text-cyan-300' : 'text-slate-500'}`}>
          {l.stato === 'IN_CORSO' ? '● In corso' : 'Più tardi'}
        </span>
      );
    }
    return chip.manuale ? (
      <button
        type="button"
        onClick={() => onEsito([{ id: l.id, dateKey: snap.oggi }], null)}
        title="Annulla la scelta"
        aria-label={`Annulla: ${chip.label}`}
        className={`${chip.cls} hover:brightness-125`}
        data-pos={dove}
      >
        {chip.label}
        <Icon name="close" className="w-3 h-3" />
      </button>
    ) : (
      <span className={chip.cls} data-pos={dove}>
        {chip.label}
      </span>
    );
  };
  return (
    <section className={`${CARD} space-y-4 h-full`} aria-label="Oggi">
      <SectionHead
        icon="clock"
        iconTone="text-cyan-300"
        title={`Oggi · ${GIORNI[isoWeekday(snap.oggi)].toLowerCase()}`}
        subtitle={
          snap.lezioniOggi.length === 0
            ? `${snap.sospeso ? 'Lezioni sospese.' : 'Nessuna lezione oggi.'}${prossima ? ` La prossima è ${prossima.materia.nome}, ${quandoProssima(prossima)}.` : ''}`
            : snap.lezioniOggi.length === 1
            ? '1 lezione in orario'
            : `${snap.lezioniOggi.length} lezioni in orario`
        }
      >
        {prossima && !prossima.inCorso && snap.lezioniOggi.length > 0 && (
          <span className={`${BADGE.cyan} max-w-full !whitespace-normal text-left leading-snug`}>
            Prossima: {prossima.materia.nome} · {quandoProssima(prossima)}
          </span>
        )}
      </SectionHead>

      {snap.lezioniOggi.length > 0 && (
        <ol className="space-y-1.5">
          {snap.lezioniOggi.map((l) => {
            const c = colorFor(l.materiaId);
            const chip = l.sintesi
              ? l.sintesi === STATO_LEZIONE.NIENTE
                ? { ...SINTESI_CHIP[l.sintesi], label: MOTIVO_NIENTE[l.motivo] || SINTESI_CHIP[l.sintesi].label }
                : SINTESI_CHIP[l.sintesi]
              : null;
            return (
              <li
                key={l.id}
                className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 ${
                  l.stato === 'IN_CORSO' ? 'border-cyan-400/40 bg-cyan-400/[0.07]' : 'border-line bg-surface/70'
                }`}
              >
                <span className={`w-1 self-stretch rounded-full ${c.bar}`} />
                <span className="ds-num text-[13px] text-slate-300 shrink-0 w-12 sm:w-24">
                  <span className="sm:hidden">
                    {l.inizio}
                    <span className="block text-xs text-slate-500">{l.fine}</span>
                  </span>
                  <span className="hidden sm:inline">
                    {l.inizio}–{l.fine}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-100 break-words leading-snug">{l.materia.nome}</span>
                  <span className="block text-xs text-slate-500">
                    {TIPO_LEZIONE_META[l.tipo].label}
                    {l.aula ? ` · ${l.aula}` : ''}
                  </span>
                  <span className="flex sm:hidden mt-1.5">{renderStato(l, chip, 'below')}</span>
                </span>
                {/* V40.0 — su telefono lo stato va SOTTO il nome. */}
                <span className="hidden sm:flex shrink-0">{renderStato(l, chip, 'right')}</span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="pt-4 border-t border-line space-y-3">
        <div className="flex items-center justify-between gap-x-3 gap-y-1 flex-wrap">
          <p className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Icon name="flask" className="w-4 h-4 text-accent" />
            Da sistemare
            {lezioniInCoda > 0 && <span className={BADGE.amber}>{lezioniInCoda}</span>}
          </p>
          {snap.coda.length > 0 && (
            <span className="text-xs text-slate-500 min-w-0 ds-num">
              {lezioniInCoda === 1 ? '1 lezione' : `${lezioniInCoda} lezioni`} · {minutiLabel(snap.sintesiDovutaMin)} di sintesi
            </span>
          )}
        </div>
        {snap.coda.some((l) => l.lezioniArretrate > 0) && (
          <p className="text-xs text-slate-500 leading-relaxed">
            Una lezione non sistemata resta in coda per due settimane come arretrata, invece di sparire: il piano le riserva tempo solo quando gli esami lo
            permettono.
          </p>
        )}
        {snap.coda.length === 0 ? (
          <p className="text-[13px] text-slate-400 leading-relaxed">
            Niente in sospeso. Una lezione finisce qui solo se la materia ha fonti ancora da snellire nei suoi nodi, ed
            esce appena la sistemi: con una sessione in modo <span className="text-accent">Sintesi</span>, aggiornando la
            sintesi del nodo a mano, oppure segnandola come fatta.
          </p>
        ) : (
          <ul className="space-y-2">
            {snap.coda.map((l) => {
              const materia = materieById.get(l.materiaId);
              const argomenti = argomentiSintesi(materia);
              const suggerito = argomenti.find((a) => a.consigliato)?.id || '';
              const scelto = Object.prototype.hasOwnProperty.call(argomentoScelto, l.materiaId)
                ? argomentoScelto[l.materiaId]
                : suggerito;
              const sceltoValido = scelto === '' || argomenti.some((a) => a.id === scelto) ? scelto : suggerito;
              const c = colorFor(l.materiaId);
              const occorrenze = l.lezioni || [];
              return (
                <li key={`${l.materiaId}_${l.dateKey}`} className="rounded-xl border border-accent/25 bg-accent/[0.045] p-3.5 space-y-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className={`w-2 h-2 mt-1.5 rounded-full shrink-0 ${c.dot}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-100 break-words">{l.materia.nome}</p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {l.lezioniDaSistemare > 1
                          ? `${l.lezioniDaSistemare} lezioni (${minutiLabel(l.minutiDaSistemare)})`
                          : `Lezione delle ${l.inizio} di ${l.dateKey === snap.oggi ? 'oggi' : GIORNI[isoWeekday(l.dateKey)].toLowerCase()}`}
                        {' · '}
                        {l.oreFa < 1 ? 'appena finita' : l.oreFa < 48 ? `${l.oreFa}h fa` : `${Math.round(l.oreFa / 24)} giorni fa`}
                      </p>
                      {l.lezioniArretrate > 0 && (
                        <p className="text-xs text-accent mt-1 leading-relaxed">
                          {l.lezioniArretrate === 1 ? '1 lezione arretrata' : `${l.lezioniArretrate} lezioni arretrate`} (oltre 3 giorni): più aspetti, più costa
                          ricostruirla. Recuperala, oppure segnala fatta o saltata.
                        </p>
                      )}
                    </div>
                  </div>
                  {argomenti.length > 0 && (
                    <div className="pl-0 sm:pl-5 max-w-md">
                      <p className="text-xs text-slate-400 mb-1">Su quale argomento fai la sintesi?</p>
                      <Dropdown
                        compact
                        value={sceltoValido}
                        onChange={(v) => setArgomentoScelto((prev) => ({ ...prev, [l.materiaId]: v }))}
                        options={opzioniArgomento(argomenti)}
                        ariaLabel={`Argomento della sintesi di ${l.materia.nome}`}
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pl-0 sm:pl-5">
                    <button
                      type="button"
                      onClick={() => onAvviaSintesi(l.materiaId, sceltoValido || null)}
                      className={`${BTN_PRIMARY} ds-btn-sm grow sm:grow-0`}
                    >
                      <Icon name="play" className="w-3.5 h-3.5" />
                      Avvia sintesi
                    </button>
                    <button
                      type="button"
                      onClick={() => onEsito(occorrenze, ESITO_LEZIONE.FATTA)}
                      className={`${BTN_GHOST} ds-btn-sm`}
                      title="L'hai già sistemata, anche fuori dall'app"
                    >
                      <Icon name="check" className="w-3.5 h-3.5 text-emerald-300" />
                      Già fatta
                    </button>
                    <button
                      type="button"
                      onClick={() => onEsito(occorrenze, ESITO_LEZIONE.SALTATA)}
                      className={`${BTN_GHOST} ds-btn-sm`}
                      title="Non l'hai seguita, o non c'è niente da sistemare"
                    >
                      <Icon name="close" className="w-3.5 h-3.5" />
                      Niente da sistemare
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {snap.nonTracciate?.length > 0 && (
          <p className="text-xs text-slate-500 leading-relaxed">
            Seguite ma senza fonti nei nodi:{' '}
            <span className="text-slate-300">{snap.nonTracciate.map((x) => x.materia.nome).join(', ')}</span>. Nessuna
            sintesi da recuperare: quando aggiungi le fonti ai loro nodi, le lezioni successive entreranno qui.
          </p>
        )}
      </div>
    </section>
  );
}

/* ================================================================== *
 * ORARIO SETTIMANALE
 * ================================================================== */

function LessonBlock({ l, onClick, style }) {
  const c = colorFor(l.materiaId);
  const alto = (style?.height ?? 0) >= 64;
  return (
    <button
      type="button"
      onClick={onClick}
      style={style}
      className={`af-lesson-block absolute rounded-md border text-left px-2 py-1.5 overflow-hidden transition-colors duration-150 ${c.block}`}
      title={`${l.materia?.nome ?? ''} · ${l.inizio}–${l.fine}${l.aula ? ` · ${l.aula}` : ''}`}
    >
      <span className={`block text-xs font-semibold leading-tight line-clamp-2 ${c.text}`}>{l.materia?.nome}</span>
      <span className="block text-[10px] ds-num text-slate-300/80 mt-0.5">
        {l.inizio}–{l.fine}
      </span>
      {alto && (l.aula || l.tipo !== TIPO_LEZIONE.LEZIONE) && (
        <span className="block text-[10px] text-slate-400 mt-0.5 truncate">
          {l.tipo !== TIPO_LEZIONE.LEZIONE ? TIPO_LEZIONE_META[l.tipo].short : ''}
          {l.aula && l.tipo !== TIPO_LEZIONE.LEZIONE ? ' · ' : ''}
          {l.aula}
        </span>
      )}
    </button>
  );
}

function Timetable({ semestre, materieById, oggi, adessoMin, inCorso, onAdd, onEdit }) {
  const lezioni = useMemo(
    () =>
      (semestre?.lezioni || [])
        .filter((l) => materieById.has(l.materiaId))
        .map((l) => ({ ...l, materia: materieById.get(l.materiaId) })),
    [semestre, materieById]
  );

  const giorni = useMemo(() => {
    const base = [1, 2, 3, 4, 5];
    if (lezioni.some((l) => l.giorno === 6)) base.push(6);
    if (lezioni.some((l) => l.giorno === 7)) base.push(7);
    return base;
  }, [lezioni]);

  const oggiG = isoWeekday(oggi);
  const [giornoMobile, setGiornoMobile] = useState(() => (oggiG <= 5 ? oggiG : 1));

  const { oraInizio, oraFine } = useMemo(() => {
    if (lezioni.length === 0) return { oraInizio: 8, oraFine: 18 };
    const minS = Math.min(...lezioni.map((l) => timeToMinutes(l.inizio)));
    const maxE = Math.max(...lezioni.map((l) => timeToMinutes(l.fine)));
    return { oraInizio: Math.min(8, Math.floor(minS / 60)), oraFine: Math.max(18, Math.ceil(maxE / 60)) };
  }, [lezioni]);

  const ore = [];
  for (let h = oraInizio; h < oraFine; h += 1) ore.push(h);
  const altezza = (oraFine - oraInizio) * HOUR_PX;
  const perGiorno = (g) => layoutDay(lezioni.filter((l) => l.giorno === g));
  const nowTop = ((adessoMin - oraInizio * 60) / 60) * HOUR_PX;
  const mostraNow = inCorso && giorni.includes(oggiG) && adessoMin >= oraInizio * 60 && adessoMin <= oraFine * 60;

  const listaMobile = perGiorno(giornoMobile);

  return (
    <>
      {/* ---- Desktop: griglia oraria ---- */}
      <div className="hidden lg:block">
        <div
          className="grid"
          style={{ gridTemplateColumns: `3rem repeat(${giorni.length}, minmax(0, 1fr))` }}
        >
          <div />
          {giorni.map((g) => (
            <div key={g} className="px-1.5 pb-2 flex items-center justify-between gap-1">
              <span className={`text-xs font-semibold ${inCorso && g === oggiG ? 'text-cyan-300' : 'text-slate-400'}`}>
                {GIORNI_BREVI[g]}
                {inCorso && g === oggiG && <span className="ml-1.5 text-[10px] font-medium text-cyan-300/80">oggi</span>}
              </span>
              <button
                type="button"
                onClick={() => onAdd(g)}
                className="ds-icon-btn !w-7 !h-7"
                aria-label={`Aggiungi una lezione il ${GIORNI[g].toLowerCase()}`}
                title={`Aggiungi una lezione il ${GIORNI[g].toLowerCase()}`}
              >
                <Icon name="plus" className="w-4 h-4" />
              </button>
            </div>
          ))}

          <div className="relative" style={{ height: altezza }}>
            {ore.map((h, i) => (
              <span
                key={h}
                className="absolute right-2 -translate-y-1/2 text-[10px] ds-num text-slate-500"
                style={{ top: i * HOUR_PX }}
              >
                {String(h).padStart(2, '0')}:00
              </span>
            ))}
          </div>
          {giorni.map((g) => (
            <div
              key={g}
              className={`relative border-l border-white/[0.06] ${inCorso && g === oggiG ? 'bg-cyan-400/[0.035]' : ''}`}
              style={{ height: altezza }}
            >
              {ore.map((h, i) => (
                <div key={h} className="absolute inset-x-0 border-t border-line" style={{ top: i * HOUR_PX }} />
              ))}
              {perGiorno(g).map((l) => {
                const top = ((timeToMinutes(l.inizio) - oraInizio * 60) / 60) * HOUR_PX;
                const h = Math.max(26, ((timeToMinutes(l.fine) - timeToMinutes(l.inizio)) / 60) * HOUR_PX - 3);
                const w = 100 / l.cols;
                return (
                  <LessonBlock
                    key={l.id}
                    l={l}
                    onClick={() => onEdit(l)}
                    style={{ top: top + 1, height: h, left: `calc(${l.col * w}% + 3px)`, width: `calc(${w}% - 6px)` }}
                  />
                );
              })}
              {mostraNow && g === oggiG && (
                <div className="absolute inset-x-0 z-10 pointer-events-none" style={{ top: nowTop }}>
                  <div className="h-px bg-primary" />
                  <div className="absolute -left-1 -top-1 w-2 h-2 rounded-full bg-primary" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ---- Mobile: un giorno alla volta ---- */}
      <div className="lg:hidden space-y-3">
        <div className="flex gap-1.5 overflow-x-auto af-scroll pb-1 -mx-1 px-1" role="tablist" aria-label="Giorno">
          {[1, 2, 3, 4, 5, 6, 7].map((g) => {
            const n = lezioni.filter((l) => l.giorno === g).length;
            const attivo = giornoMobile === g;
            return (
              <button
                key={g}
                type="button"
                role="tab"
                aria-selected={attivo}
                onClick={() => setGiornoMobile(g)}
                className={`shrink-0 min-w-[3.25rem] rounded-lg border px-2.5 py-2 text-center transition-colors ${
                  attivo ? 'border-line-strong bg-panel-3 text-white' : 'border-line bg-surface text-slate-400'
                }`}
              >
                <span className={`block text-xs font-bold ${inCorso && g === oggiG && !attivo ? 'text-cyan-300' : ''}`}>
                  {GIORNI_BREVI[g]}
                </span>
                <span className="block text-[10px] ds-num text-slate-500">{n || '—'}</span>
              </button>
            );
          })}
        </div>
        {listaMobile.length === 0 ? (
          <p className="text-sm text-slate-500 py-3">Nessuna lezione il {GIORNI[giornoMobile].toLowerCase()}.</p>
        ) : (
          <ul className="space-y-2">
            {listaMobile.map((l) => {
              const c = colorFor(l.materiaId);
              return (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => onEdit(l)}
                    className="w-full flex items-center gap-3 rounded-lg border border-line bg-surface/70 px-3 py-3 text-left hover:border-line-strong transition-colors"
                  >
                    <span className={`w-1 self-stretch rounded-full ${c.bar}`} />
                    <span className="ds-num text-sm text-slate-300 shrink-0">
                      {l.inizio}
                      <span className="block text-slate-500 text-xs">{l.fine}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-100 break-words">{l.materia.nome}</span>
                      <span className="block text-xs text-slate-500">
                        {TIPO_LEZIONE_META[l.tipo].label}
                        {l.aula ? ` · ${l.aula}` : ''}
                      </span>
                    </span>
                    <Icon name="edit" className="w-4 h-4 text-slate-500 shrink-0" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <button type="button" onClick={() => onAdd(giornoMobile)} className={`${BTN_GHOST} w-full`}>
          <Icon name="plus" className="w-4 h-4" />
          Aggiungi lezione il {GIORNI[giornoMobile].toLowerCase()}
        </button>
      </div>
    </>
  );
}

/* ================================================================== *
 * STARE AL PASSO
 * ================================================================== */

const PASSO_META = {
  IN_PARI: { label: 'In pari', cls: BADGE.green },
  QUASI: { label: 'Quasi', cls: BADGE.amber },
  INDIETRO: { label: 'Indietro', cls: BADGE.red },
  NESSUNA_LEZIONE: { label: 'Nessuna lezione ancora', cls: BADGE.slate },
  NON_TRACCIATA: { label: 'Nessuna fonte nei nodi', cls: BADGE.slate }
};

function PaceCard({ snap, onSetRapporto }) {
  const rapporti = [0.5, 1, 1.5, 2];
  return (
    <section className={`${CARD} space-y-4 h-full`} aria-label="Al passo con le lezioni">
      <SectionHead
        icon="gauge"
        iconTone="text-cyan-300"
        title="Al passo con le lezioni · questa settimana"
        subtitle="Per ogni ora di lezione già fatta, quanta sintesi le hai dedicato. Vale anche quella fatta fuori dal timer (argomenti aggiornati a mano, lezioni segnate come fatte)."
      />

      <ul className="grid grid-cols-1 xl:grid-cols-2 gap-2">
        {snap.passo.filter((r) => r.stato !== 'NON_TRACCIATA').map((r) => {
          const c = colorFor(r.materiaId);
          const pct = r.dovutoMin > 0 ? Math.min(100, Math.round((r.sintesiFattaMin / r.dovutoMin) * 100)) : r.sintesiFattaMin > 0 ? 100 : 0;
          const meta = PASSO_META[r.stato] || PASSO_META.NESSUNA_LEZIONE;
          const tracciata = r.stato !== 'NON_TRACCIATA';
          return (
            <li key={r.materiaId} className="rounded-lg border border-line bg-surface/70 px-3 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="flex items-center gap-2 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${c.dot}`} />
                  <span className="text-sm font-medium text-slate-100 break-words">{r.materia?.nome}</span>
                </span>
                <span className={meta.cls}>
                  {r.stato === 'INDIETRO' || r.stato === 'QUASI' ? `${meta.label} di ${minutiLabel(r.mancanoMin)}` : meta.label}
                </span>
              </div>
              {tracciata && (
                <div className="ds-progress">
                  <span
                    className={r.stato === 'INDIETRO' ? 'bg-primary' : r.stato === 'QUASI' ? 'bg-accent' : 'bg-emerald-400'}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
              <p className="text-[11px] ds-num text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                <span>{minutiLabel(r.lezioneSettMin)} di lezione a settimana</span>
                {!tracciata ? (
                  <span>niente da sistemare finché gli argomenti non hanno fonti</span>
                ) : (
                  <>
                    <span>dovute finora {minutiLabel(r.dovutoMin)}</span>
                    <span className="text-slate-300">fatte {minutiLabel(r.sintesiFattaMin)}</span>
                    {r.creditoMin > 0 && <span>di cui {minutiLabel(r.creditoMin)} fuori dal timer</span>}
                    {r.saltateMin > 0 && <span>{minutiLabel(r.saltateMin)} di lezione senza niente da sistemare</span>}
                  </>
                )}
              </p>
            </li>
          );
        })}
      </ul>

      {snap.passo.every((r) => r.stato === 'NON_TRACCIATA') && (
        <p className="text-[13px] text-slate-400">
          Nessuna materia in orario ha ancora fonti da snellire negli argomenti: non c'è sintesi da tenere al passo.
        </p>
      )}
      {snap.passo.some((r) => r.stato === 'NON_TRACCIATA') && snap.passo.some((r) => r.stato !== 'NON_TRACCIATA') && (
        <p className="text-xs text-slate-500 leading-relaxed">
          Senza fonti negli argomenti, quindi fuori dal conteggio:{' '}
          <span className="text-slate-300">
            {snap.passo
              .filter((r) => r.stato === 'NON_TRACCIATA')
              .map((r) => r.materia?.nome)
              .filter(Boolean)
              .join(', ')}
          </span>
          .
        </p>
      )}

      <div className="pt-3 border-t border-line flex items-center justify-between gap-3 flex-wrap">
        <span className="text-xs text-slate-400">Ore di sintesi per ogni ora di lezione</span>
        <div className="ds-segmented" role="radiogroup" aria-label="Rapporto sintesi su lezione">
          {rapporti.map((r) => {
            const attivo = Math.abs(snap.rapportoSintesi - r) < 0.01;
            return (
              <button key={r} type="button" role="radio" aria-checked={attivo} onClick={() => onSetRapporto(r)} className="ds-num">
                {String(r).replace('.', ',')}×
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ================================================================== *
 * SEMESTRI
 * ================================================================== */

function statoSemestre(s, oggi) {
  if (s.inizio <= oggi && oggi <= s.fine) return { label: 'In corso', cls: BADGE.cyan };
  if (s.inizio > oggi) return { label: 'In arrivo', cls: BADGE.blue };
  return { label: 'Concluso', cls: BADGE.slate };
}

function SemestriCard({ semestri, oggi, selectedId, onSelect, onNew, onEdit }) {
  return (
    <section className={`${CARD} space-y-4 h-full`} aria-label="Semestri">
      <SectionHead
        icon="archive"
        iconTone="text-secondary"
        title="Semestri"
        subtitle="I periodi di lezione: dentro l'app è in modalità Lezioni, fuori in Sessione."
      >
        <button type="button" onClick={onNew} className={`${BTN_GHOST} ds-btn-sm`}>
          <Icon name="plus" className="w-3.5 h-3.5" />
          Nuovo semestre
        </button>
      </SectionHead>
      <ul className="grid grid-cols-1 xl:grid-cols-2 gap-2">
        {semestri.map((s) => {
          const st = statoSemestre(s, oggi);
          const attivo = s.id === selectedId;
          return (
            <li
              key={s.id}
              className={`flex items-center gap-2 rounded-lg border pl-3 pr-1.5 py-2 transition-colors ${
                attivo ? 'border-line-strong bg-panel-2' : 'border-line bg-surface/70 hover:border-line-strong'
              }`}
            >
              <button type="button" onClick={() => onSelect(s.id)} className="min-w-0 flex-1 text-left" aria-pressed={attivo}>
                <span className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium text-slate-100">{s.nome}</span>
                  <span className={st.cls}>{st.label}</span>
                  {attivo && <span className="text-[11px] text-slate-500">nell'orario qui sopra</span>}
                </span>
                <span className="block text-xs text-slate-500 mt-0.5 ds-num">
                  {formatDateOnlyHuman(s.inizio)} → {formatDateOnlyHuman(s.fine)} · {s.lezioni.length}{' '}
                  {s.lezioni.length === 1 ? 'lezione' : 'lezioni'} a settimana
                  {s.sospensioni.length > 0 ? ` · ${s.sospensioni.length} giorni sospesi` : ''}
                </span>
              </button>
              <button type="button" onClick={() => onEdit(s)} className="ds-icon-btn shrink-0" aria-label={`Modifica ${s.nome}`} title="Modifica">
                <Icon name="edit" className="w-4 h-4" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SemestreModal({ open, iniziale, onClose, onSave, onDelete }) {
  const ids = { nome: useId(), inizio: useId(), fine: useId(), sosp: useId() };
  const [nome, setNome] = useState(iniziale?.nome || '');
  const [inizio, setInizio] = useState(iniziale?.inizio || '');
  const [fine, setFine] = useState(iniziale?.fine || '');
  const [sospensioni, setSospensioni] = useState(iniziale?.sospensioni || []);
  const [nuovaSosp, setNuovaSosp] = useState('');

  const errore = !nome.trim()
    ? 'Dai un nome al semestre.'
    : !isValidDateKey(inizio) || !isValidDateKey(fine)
    ? 'Imposta le date di inizio e fine delle lezioni.'
    : fine < inizio
    ? 'La fine deve venire dopo l’inizio.'
    : null;

  const aggiungiSosp = () => {
    if (!isValidDateKey(nuovaSosp) || sospensioni.includes(nuovaSosp)) return;
    setSospensioni([...sospensioni, nuovaSosp].sort());
    setNuovaSosp('');
  };

  return (
    <Modal open={open} onClose={onClose} title={iniziale?.id ? 'Modifica semestre' : 'Nuovo semestre'}>
      <div className="space-y-4">
        <div>
          <label htmlFor={ids.nome} className={LABEL}>
            Nome
          </label>
          <input
            id={ids.nome}
            value={nome}
            maxLength={60}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Es. 1° semestre 2026/27"
            className={INPUT}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={ids.inizio} className={LABEL}>
              Inizio lezioni
            </label>
            <input id={ids.inizio} type="date" value={inizio} onChange={(e) => setInizio(e.target.value)} className={INPUT} />
          </div>
          <div>
            <label htmlFor={ids.fine} className={LABEL}>
              Fine lezioni
            </label>
            <input id={ids.fine} type="date" value={fine} min={inizio || undefined} onChange={(e) => setFine(e.target.value)} className={INPUT} />
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor={ids.sosp} className={`${LABEL} !mb-0`}>
            Giorni senza lezione <span className="text-slate-500 font-normal">(festività, ponti, scioperi)</span>
          </label>
          <div className="flex gap-2">
            <input
              id={ids.sosp}
              type="date"
              value={nuovaSosp}
              min={inizio || undefined}
              max={fine || undefined}
              onChange={(e) => setNuovaSosp(e.target.value)}
              className={`${INPUT} flex-1`}
            />
            <button type="button" onClick={aggiungiSosp} disabled={!isValidDateKey(nuovaSosp)} className={BTN_GHOST}>
              Aggiungi
            </button>
          </div>
          {sospensioni.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {sospensioni.map((d) => (
                <li key={d}>
                  <button
                    type="button"
                    onClick={() => setSospensioni(sospensioni.filter((x) => x !== d))}
                    className="ds-badge ds-badge-slate !py-1 hover:!text-primary hover:!border-primary/40 transition-colors"
                    aria-label={`Rimuovi ${formatDateOnlyHuman(d)}`}
                  >
                    {formatDateOnlyHuman(d)}
                    <Icon name="close" className="w-3 h-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {errore && <p className="text-sm text-accent">{errore}</p>}

        <div className="flex items-center justify-between gap-2 pt-2 flex-wrap">
          {iniziale?.id ? (
            <button type="button" onClick={onDelete} className="ds-btn ds-btn-danger">
              <Icon name="trash" className="w-4 h-4" />
              Elimina
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2 ml-auto">
            <button type="button" onClick={onClose} className={BTN_GHOST}>
              Annulla
            </button>
            <button
              type="button"
              disabled={!!errore}
              onClick={() => onSave({ nome: nome.trim(), inizio, fine, sospensioni })}
              className={BTN_SECONDARY}
            >
              Salva
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ================================================================== *
 * LEZIONE
 * ================================================================== */

function LezioneModal({ open, iniziale, materie, altreLezioni, onClose, onSave, onDelete }) {
  const ids = { materia: useId(), inizio: useId(), fine: useId(), aula: useId() };
  const [materiaId, setMateriaId] = useState(iniziale?.materiaId || '');
  const [giorno, setGiorno] = useState(iniziale?.giorno || 1);
  const [inizio, setInizio] = useState(iniziale?.inizio || '09:00');
  const [fine, setFine] = useState(iniziale?.fine || '11:00');
  const [tipo, setTipo] = useState(iniziale?.tipo || TIPO_LEZIONE.LEZIONE);
  const [aula, setAula] = useState(iniziale?.aula || '');

  const bozza = { id: iniziale?.id, materiaId, giorno, inizio, fine, tipo, aula };
  const v = validateLezione(bozza, altreLezioni);
  const opzioni = materie.map((m) => ({ value: m.id, label: m.nome }));

  return (
    <Modal open={open} onClose={onClose} title={iniziale?.id ? 'Modifica lezione' : 'Nuova lezione'}>
      <div className="space-y-4">
        <div>
          <label htmlFor={ids.materia} className={LABEL}>
            Materia
          </label>
          <Dropdown
            id={ids.materia}
            value={materiaId}
            onChange={setMateriaId}
            options={opzioni}
            placeholder="Scegli dal Web-Matrix…"
            ariaLabel="Materia della lezione"
          />
        </div>

        <div>
          <p className={LABEL}>Giorno</p>
          <div className="ds-segmented w-full !grid grid-cols-7" role="radiogroup" aria-label="Giorno della settimana">
            {[1, 2, 3, 4, 5, 6, 7].map((g) => (
              <button
                key={g}
                type="button"
                role="radio"
                aria-checked={giorno === g}
                onClick={() => setGiorno(g)}
                className="justify-center !px-1"
              >
                {GIORNI_BREVI[g]}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={ids.inizio} className={LABEL}>
              Inizio
            </label>
            <input id={ids.inizio} type="time" step={300} value={inizio} onChange={(e) => setInizio(e.target.value)} className={`${INPUT} ds-num`} />
          </div>
          <div>
            <label htmlFor={ids.fine} className={LABEL}>
              Fine
            </label>
            <input id={ids.fine} type="time" step={300} value={fine} onChange={(e) => setFine(e.target.value)} className={`${INPUT} ds-num`} />
          </div>
        </div>

        <div>
          <p className={LABEL}>Tipo</p>
          <div className="ds-segmented w-full !grid grid-cols-3" role="radiogroup" aria-label="Tipo di lezione">
            {Object.keys(TIPO_LEZIONE).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={tipo === t}
                onClick={() => setTipo(t)}
                className="justify-center !px-1.5 min-w-0"
              >
                {TIPO_LEZIONE_META[t].label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor={ids.aula} className={LABEL}>
            Aula <span className="text-slate-500 font-normal">(facoltativa)</span>
          </label>
          <input id={ids.aula} value={aula} maxLength={40} onChange={(e) => setAula(e.target.value)} placeholder="Es. Aula A1" className={INPUT} />
        </div>

        {v.errori.length > 0 && materiaId && <p className="text-sm text-primary">{v.errori[0]}</p>}
        {v.valida && v.sovrapposte.length > 0 && (
          <p className="text-sm text-accent leading-relaxed">
            Si sovrappone con {v.sovrapposte.length === 1 ? 'un’altra lezione' : `${v.sovrapposte.length} lezioni`} dello
            stesso giorno. Si può salvare comunque: nella griglia compariranno affiancate.
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 flex-wrap">
          {iniziale?.id ? (
            <button type="button" onClick={onDelete} className="ds-btn ds-btn-danger">
              <Icon name="trash" className="w-4 h-4" />
              Elimina
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2 ml-auto">
            <button type="button" onClick={onClose} className={BTN_GHOST}>
              Annulla
            </button>
            <button type="button" disabled={!v.valida} onClick={() => onSave(bozza)} className={BTN_SECONDARY}>
              Salva
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ================================================================== *
 * PAGINA
 * ================================================================== */

export default function Campus() {
  const { state, actions, derived, pushToast, TIMER_STATUS } = useArachnoForge();
  const timer = useFocusTimerContext();
  const snap = derived.campus;
  const campus = state.campus || { semestri: [] };

  const materie = useMemo(() => (Array.isArray(state.materie) ? state.materie.filter(Boolean) : []), [state.materie]);
  const materieAttive = useMemo(() => materie.filter((m) => !m.examPassed), [materie]);
  const materieById = useMemo(() => new Map(materie.map((m) => [m.id, m])), [materie]);
  const materieAttiveById = useMemo(() => new Map(materieAttive.map((m) => [m.id, m])), [materieAttive]);

  const [selectedSemId, setSelectedSemId] = useState(() => focusSemester(campus, getDateKey())?.id || null);
  const semestre =
    campus.semestri.find((s) => s.id === selectedSemId) || focusSemester(campus, snap.oggi) || campus.semestri[0] || null;

  const [lezioneModal, setLezioneModal] = useState(null); // { iniziale }
  const [semModal, setSemModal] = useState(null); // { iniziale }
  const [confirm, setConfirm] = useState(null); // { title, message, onConfirm }

  // V41 — la linea rossa "adesso" nell'orario si sposta da sola: prima
  // restava ferma all'ora in cui la pagina era stata aperta.
  const [, setMinuteTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setMinuteTick((n) => n + 1), 60000);
    return () => clearInterval(id);
  }, []);
  const adessoMin = minutesOfDay(new Date());
  const semestreInCorso = !!(semestre && semestre.inizio <= snap.oggi && snap.oggi <= semestre.fine);

  const avviaSintesi = (materiaId, sfidaId) => {
    const materia = materieById.get(materiaId);
    if (timer.awaitingDebrief || timer.status !== TIMER_STATUS.IDLE) {
      pushToast('C’è già una sessione aperta: chiudila da Mission Control prima di avviarne un’altra.', 'info');
      goTo(ROUTES.MISSION_CONTROL);
      return;
    }
    // V40.2 — intento Sintesi: il Debriefing parte già in modo Sintesi e
    // chiede le pagine snellite fonte per fonte.
    timer.startFocus(materiaId, sfidaId, false, 'SINTESI');
    const nodo = sfidaId ? materia?.sfide?.find((s) => s.id === sfidaId) : null;
    pushToast(`Sintesi avviata: ${materia?.nome ?? ''}${nodo ? ` — ${nodo.nome}` : ''}.`, 'success');
    goTo(ROUTES.MISSION_CONTROL);
  };

  const creaSemestreSuggerito = () => {
    const s = suggestSemestre(snap.oggi);
    actions.campusAddSemestre(s);
    pushToast(`${s.nome} creato. Controlla le date e aggiungi le lezioni.`, 'success');
  };

  // Se il semestre selezionato non esiste più (cancellato) o non ce n'era
  // uno, si ripiega su quello più pertinente a oggi.
  const semIds = campus.semestri.map((s) => s.id).join('|');
  useEffect(() => {
    if (!campus.semestri.some((s) => s.id === selectedSemId)) {
      setSelectedSemId(focusSemester(campus, getDateKey())?.id || campus.semestri[campus.semestri.length - 1]?.id || null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semIds]);

  const apriNuovaLezione = (giorno) => {
    if (!semestre) return;
    if (materieAttive.length === 0) {
      pushToast('Aggiungi prima le materie nel Web-Matrix: l’orario usa quelle.', 'info');
      return;
    }
    const nelGiorno = semestre.lezioni.filter((l) => l.giorno === giorno);
    const ultimaFine = nelGiorno.length ? Math.max(...nelGiorno.map((l) => timeToMinutes(l.fine))) : 9 * 60;
    const inizio = Math.min(ultimaFine, 20 * 60);
    const pad = (n) => String(n).padStart(2, '0');
    setLezioneModal({
      iniziale: {
        giorno,
        inizio: `${pad(Math.floor(inizio / 60))}:${pad(inizio % 60)}`,
        fine: `${pad(Math.floor((inizio + 120) / 60) % 24)}:${pad((inizio + 120) % 60)}`
      }
    });
  };

  const puoAggiungereLezione = !!semestre && materieAttive.length > 0;
  const lezioniTracciate = FASE.LEZIONI === snap.fase;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Semestre e orario"
        icon="calendar"
        title="Empire State University"
        subtitle="A lezione, Karen sa cosa hai seguito oggi e ti ricorda di trasformarlo in appunti finché è fresco. In sessione comandano le date d'esame."
        actions={
          puoAggiungereLezione ? (
            <button type="button" onClick={() => apriNuovaLezione(isoWeekday(snap.oggi) <= 5 ? isoWeekday(snap.oggi) : 1)} className={BTN_SECONDARY}>
              <Icon name="plus" className="w-4 h-4" />
              Nuova lezione
            </button>
          ) : null
        }
      />

      {campus.semestri.length === 0 ? (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-stretch">
          <section className={`${CARD} xl:col-span-2 flex flex-col items-center justify-center text-center gap-4 py-10`}>
            <span className="w-14 h-14 rounded-2xl border border-line bg-panel-2 flex items-center justify-center text-cyan-300">
              <Icon name="calendar" className="w-7 h-7" />
            </span>
            <div className="space-y-1.5 max-w-md mx-auto">
              <p className="text-lg font-semibold text-white">Configura il tuo semestre</p>
              <p className="text-sm text-slate-400 leading-relaxed">
                Imposta il periodo delle lezioni e l'orario settimanale: da lì l'app capisce da sola quando sei a lezione e
                quando in sessione.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <button type="button" onClick={creaSemestreSuggerito} className={BTN_SECONDARY}>
                <Icon name="plus" className="w-4 h-4" />
                Crea {suggestSemestre(snap.oggi).nome}
              </button>
              <button type="button" onClick={() => setSemModal({ iniziale: suggestSemestre(snap.oggi) })} className={BTN_GHOST}>
                Scegli le date
              </button>
            </div>
          </section>
          <PhaseCard snap={snap} onSetOverride={(fase, finoA) => actions.campusSetOverride(fase, finoA)} />
        </div>
      ) : (
        <>
          {/* Oggi + fase: le due cose da guardare appena si apre la pagina. */}
          <div className={`grid grid-cols-1 gap-5 items-stretch ${lezioniTracciate ? 'xl:grid-cols-3' : ''}`}>
            {lezioniTracciate && (
              <div className="xl:col-span-2 min-w-0">
                <TodayCard
                  snap={snap}
                  materieById={materieById}
                  onAvviaSintesi={avviaSintesi}
                  onEsito={(lezioni, esito) => {
                    actions.campusSetEsito(lezioni, esito);
                    if (esito === ESITO_LEZIONE.FATTA) pushToast('Segnata come già sistemata.', 'success');
                    else if (esito === ESITO_LEZIONE.SALTATA) pushToast('Tolta dalla coda: niente da sistemare.', 'info');
                  }}
                />
              </div>
            )}
            <PhaseCard snap={snap} onSetOverride={(fase, finoA) => actions.campusSetOverride(fase, finoA)} />
          </div>

          <section className={`${CARD} space-y-4`} aria-label="Orario settimanale">
            <SectionHead
              icon="grid"
              iconTone="text-cyan-300"
              title="Orario settimanale"
              subtitle={
                semestre
                  ? `${semestre.nome} · ${formatDateOnlyHuman(semestre.inizio)} → ${formatDateOnlyHuman(semestre.fine)}`
                  : undefined
              }
            >
              {campus.semestri.length > 1 && (
                <div className="w-full sm:w-64">
                  <Dropdown
                    value={semestre?.id || ''}
                    onChange={setSelectedSemId}
                    options={campus.semestri.map((s) => ({ value: s.id, label: s.nome }))}
                    ariaLabel="Semestre da visualizzare"
                    compact
                  />
                </div>
              )}
            </SectionHead>

            {materieAttive.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 p-5 text-center space-y-3">
                <p className="text-sm text-slate-300">L'orario usa le materie del Web-Matrix, e non ce n'è ancora nessuna da seguire.</p>
                <button type="button" onClick={() => goTo(ROUTES.QUADRANT_HUB)} className={BTN_GHOST}>
                  <Icon name="web" className="w-4 h-4" />
                  Vai al Web-Matrix
                </button>
              </div>
            ) : (
              semestre && (
                <>
                  {semestre.lezioni.length === 0 && (
                    <p className="text-sm text-slate-400">
                      Nessuna lezione ancora. Aggiungile giorno per giorno con <span className="text-slate-200">+</span>: la
                      materia si sceglie fra quelle del Web-Matrix.
                    </p>
                  )}
                  <Timetable
                    semestre={semestre}
                    materieById={materieAttiveById}
                    oggi={snap.oggi}
                    adessoMin={adessoMin}
                    inCorso={semestreInCorso}
                    onAdd={apriNuovaLezione}
                    onEdit={(l) => setLezioneModal({ iniziale: l })}
                  />
                </>
              )
            )}
          </section>

          {lezioniTracciate && snap.passo.length > 0 && <PaceCard snap={snap} onSetRapporto={(v) => actions.campusSetRapporto(v)} />}
          <SemestriCard
              semestri={campus.semestri}
              oggi={snap.oggi}
              selectedId={semestre?.id}
              onSelect={setSelectedSemId}
              onNew={() => {
                const ultimo = campus.semestri[campus.semestri.length - 1];
                const base = ultimo ? suggestSemestre(addDaysToDateOnly(ultimo.fine, 45)) : suggestSemestre(snap.oggi);
                setSemModal({ iniziale: base });
              }}
              onEdit={(s) => setSemModal({ iniziale: s })}
            />
        </>
      )}

      <CompitiBoard />

      {lezioneModal && semestre && (
        <LezioneModal
          open
          iniziale={lezioneModal.iniziale}
          materie={materieAttive}
          altreLezioni={semestre.lezioni}
          onClose={() => setLezioneModal(null)}
          onSave={(bozza) => {
            actions.campusSaveLezione(semestre.id, bozza);
            setLezioneModal(null);
          }}
          onDelete={() => {
            const l = lezioneModal.iniziale;
            setConfirm({
              title: 'Eliminare la lezione?',
              message: `${materieById.get(l.materiaId)?.nome ?? 'Lezione'} · ${GIORNI[l.giorno]} ${l.inizio}–${l.fine}. Le sessioni già registrate restano nello Star Log.`,
              onConfirm: () => {
                actions.campusDeleteLezione(semestre.id, l.id);
                setLezioneModal(null);
              }
            });
          }}
        />
      )}

      {semModal && (
        <SemestreModal
          open
          iniziale={semModal.iniziale}
          onClose={() => setSemModal(null)}
          onSave={(dati) => {
            if (semModal.iniziale?.id) actions.campusUpdateSemestre(semModal.iniziale.id, dati);
            else actions.campusAddSemestre(dati);
            setSemModal(null);
          }}
          onDelete={() => {
            const s = semModal.iniziale;
            setConfirm({
              title: `Eliminare ${s.nome}?`,
              message: `Spariscono il periodo${s.lezioni.length > 0 ? ` e ${s.lezioni.length === 1 ? 'la lezione' : `le ${s.lezioni.length} lezioni`} del suo orario` : ''}. Le sessioni di studio già registrate restano.`,
              onConfirm: () => {
                actions.campusDeleteSemestre(s.id);
                setSemModal(null);
                setSelectedSemId(null);
              }
            });
          }}
        />
      )}

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          confirm?.onConfirm();
          setConfirm(null);
        }}
        title={confirm?.title || ''}
        message={confirm?.message || ''}
        confirmLabel="Elimina"
      />
    </div>
  );
}
