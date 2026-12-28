import React, { memo } from 'react';
import Dropdown from '../Dropdown.jsx';
import { Icon } from '../Icons.jsx';
import { WORK_MODE, WORK_MODE_META, FONTE_TIPO_META } from '../../utils/sintesiEngine.js';
import { ERROR_TAG_LIST } from '../../utils/errorNotebook.js';
import { REVIEW_RATING_META } from '../../utils/spiderSense.js';
import { pagineLabel } from '../../utils/format.js';
import { INPUT_SM, LABEL } from '../../utils/designSystem.js';
import { RECALL_ORDER, intero, giorniLabel } from './debriefHelpers.js';
import BossStudioAllocationSection from './BossStudioAllocationSection.jsx';

/**
 * Sezione singolo argomento del Debriefing: scelta modalità e campi specifici
 * (Sintesi per fonti, Studio pagine/Boss, Ripasso FSRS, Esercizi + error tags).
 */
function DebriefModeSection({
  modi,
  mode,
  setMode,
  submitting,
  materia,
  nodo,
  sfideMateria,
  haFontiAperte,
  src,
  fontiAperte,
  sintesiDichiarata,
  isBossSession,
  opzioniNodo,
  nodoId,
  cambiaNodo,
  baseId,
  appuntiId,
  pagineFonte,
  setPagineFonte,
  pagineAppunti,
  setPagineAppunti,
  suggerite,
  suggeriteStudio,
  minutes,
  figliBossAperti,
  calibration,
  bossChildPages,
  setBossChildPages,
  bossChildWorked,
  setBossChildWorked,
  bossChildComplete,
  setBossChildComplete,
  bossAllocPreview,
  nodoBreakdown,
  pagineStudiateOggi,
  setPagineStudiateOggi,
  mostraTermina,
  completaNodo,
  setCompletaNodo,
  autoCompletedOnceRef,
  chiediRicordo,
  recall,
  setRecall,
  anteprima,
  eserciziFatti,
  setEserciziFatti,
  eserciziCorretti,
  setEserciziCorretti,
  errorTags,
  toggleErrorTag,
  onEnableMultiTopic
}) {
  return (
    <div className="ds-well p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="ds-eyebrow flex items-center gap-1.5">
          <Icon name={WORK_MODE_META[mode]?.icon || 'flask'} className={`w-3.5 h-3.5 ${WORK_MODE_META[mode]?.color || 'text-accent'}`} />
          Come l’hai spesa
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          {mode === WORK_MODE.SINTESI && haFontiAperte && (
            <span className="text-xs text-slate-500">{pagineLabel(src.residue)} di fonte ancora da snellire</span>
          )}
          {nodo && sfideMateria.length >= 2 && (
            <button
              type="button"
              disabled={submitting}
              onClick={onEnableMultiTopic}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-panel px-2 py-0.5 text-[11px] text-slate-300 hover:border-secondary/60 hover:text-secondary transition-colors"
            >
              <Icon name="swap" className="w-3 h-3" />
              Dividi su più argomenti
            </button>
          )}
        </div>
      </div>

      {(sintesiDichiarata || isBossSession) && materia && opzioniNodo.length > 1 && (
        <div>
          <p className={LABEL}>Argomento su cui hai lavorato</p>
          <Dropdown compact value={nodoId} onChange={cambiaNodo} options={opzioniNodo} disabled={submitting} ariaLabel="Argomento su cui hai lavorato" />
        </div>
      )}

      <div className={`ds-segmented grid w-full ${modi.length === 2 ? 'grid-cols-2' : modi.length === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}`} role="radiogroup" aria-label="Modo di lavoro della sessione">
        {modi.map((m) => {
          const meta = WORK_MODE_META[m];
          const attivo = mode === m;
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={attivo}
              disabled={submitting}
              onClick={() => setMode(m)}
              className="justify-center !min-h-[2.25rem] disabled:opacity-40"
            >
              <Icon name={meta.icon} className={`w-4 h-4 shrink-0 ${attivo ? meta.color : ''}`} />
              {meta.label}
            </button>
          );
        })}
      </div>

      {mode === WORK_MODE.SINTESI && (
        <div className="space-y-3">
          {!nodo ? (
            <p className="text-xs text-slate-500 leading-relaxed">Senza un argomento la sessione conta per la materia, ma non aggiorna le pagine di nessun nodo.</p>
          ) : fontiAperte.length > 0 ? (
            <div className="space-y-2.5">
              {src?.inherited && src?.owner && (
                <p className="text-xs text-primary flex items-center gap-1.5">
                  <Icon name="link" className="w-3.5 h-3.5 shrink-0" />
                  <span>Fonti del capitolo (dal Boss: {src.owner.nome}) — aggiorni direttamente il Boss</span>
                </p>
              )}
              <p className="text-[13px] text-slate-400">Pagine snellite oggi, fonte per fonte</p>
              {fontiAperte.map((f) => {
                const meta = FONTE_TIPO_META[f.tipo] || FONTE_TIPO_META.ALTRO;
                const totali = Math.max(0, Math.round(Number(f.pagine) || 0));
                const fatte = Math.min(totali, Math.max(0, Math.round(Number(f.pagineFatte) || 0)));
                const restano = totali - fatte;
                const inputId = `${baseId}-${f.id}`;
                const valore = pagineFonte[f.id] ?? '';
                const oltre = intero(valore) > restano;
                return (
                  <div key={f.id} className="flex items-center gap-3">
                    <label htmlFor={inputId} className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-sm text-slate-200 min-w-0">
                        <Icon name={meta.icon} className="w-3.5 h-3.5 shrink-0 text-accent" />
                        <span className="break-words">{f.etichetta ? `${meta.short} · ${f.etichetta}` : meta.label}</span>
                      </span>
                      <span className={`block text-xs ds-num mt-0.5 ${oltre ? 'text-accent' : 'text-slate-500'}`}>
                        {oltre ? `ne restano solo ${restano}: conto quelle` : `${fatte} di ${totali} già snellite`}
                      </span>
                    </label>
                    <input
                      id={inputId}
                      type="number"
                      min={0}
                      max={restano}
                      step={1}
                      inputMode="numeric"
                      value={valore}
                      onChange={(e) => setPagineFonte((prev) => ({ ...prev, [f.id]: e.target.value }))}
                      placeholder={fontiAperte.length === 1 && suggerite ? `~${Math.min(suggerite, restano)}` : '0'}
                      disabled={submitting}
                      className={`${INPUT_SM} !w-24 shrink-0 text-right ds-num`}
                      aria-label={`Pagine snellite oggi: ${meta.label}${f.etichetta ? ` ${f.etichetta}` : ''}`}
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-500 leading-relaxed">
              {src && src.totali > 0
                ? 'Le fonti di questo argomento sono già tutte snellite.'
                : 'Questo argomento non ha fonti: aggiungile nel Web-Matrix (Forgia degli Appunti) per tenere il conto delle pagine snellite.'}
            </p>
          )}

          {nodo && (
            <div className="flex items-center gap-3">
              <label htmlFor={appuntiId} className="min-w-0 flex-1 text-sm text-slate-200">
                Pagine tue prodotte
                <span className="block text-xs text-slate-500 mt-0.5">i tuoi appunti definitivi</span>
              </label>
              <input
                id={appuntiId}
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={pagineAppunti}
                onChange={(e) => setPagineAppunti(e.target.value)}
                placeholder="0"
                disabled={submitting}
                className={`${INPUT_SM} !w-24 shrink-0 text-right ds-num`}
              />
            </div>
          )}

          {nodo && (
            <p className="text-xs text-slate-500 leading-relaxed">
              Facoltativi: lasciandoli vuoti si registra solo il tempo. Le pagine vanno dritte sul nodo e sono i numeri con cui K.A.R.E.N. impara il tuo
              ritmo di sintesi.
            </p>
          )}
        </div>
      )}

      {mode === WORK_MODE.STUDIO &&
        (isBossSession ? (
          <BossStudioAllocationSection
            minutes={minutes}
            figliBossAperti={figliBossAperti}
            calibration={calibration}
            materia={materia}
            bossChildPages={bossChildPages}
            setBossChildPages={setBossChildPages}
            bossChildWorked={bossChildWorked}
            setBossChildWorked={setBossChildWorked}
            bossChildComplete={bossChildComplete}
            setBossChildComplete={setBossChildComplete}
            bossAllocPreview={bossAllocPreview}
            submitting={submitting}
          />
        ) : nodo && nodoBreakdown && nodoBreakdown.pagineStudioTarget > 0 ? (
          <div className="space-y-2.5">
            {(() => {
              const tot = nodoBreakdown.pagineStudioTarget;
              const fatte = nodoBreakdown.pagineStudiate;
              const restano = nodoBreakdown.pagineStudioResidue;
              const oggi = intero(pagineStudiateOggi);
              const coperteTutte = restano === 0 || oggi >= restano;
              const quickSteps = [1, 2, 5].filter((n) => n < restano);
              return (
                <>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label htmlFor={`${baseId}-studio-pagine`} className="text-[13px] font-medium text-slate-200">
                      Pagine di teoria studiate oggi
                    </label>
                    <span className="text-xs text-slate-400 ds-num">
                      {fatte}/{tot} pag. · {restano > 0 ? `ne restano ${restano}` : 'tutte coperte'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      id={`${baseId}-studio-pagine`}
                      type="number"
                      min={0}
                      max={restano || undefined}
                      step={1}
                      inputMode="numeric"
                      value={pagineStudiateOggi}
                      onChange={(e) => {
                        const v = e.target.value;
                        setPagineStudiateOggi(v);
                        if (mostraTermina && restano > 0 && intero(v) >= restano && !autoCompletedOnceRef.current) {
                          autoCompletedOnceRef.current = true;
                          setCompletaNodo(true);
                        }
                      }}
                      placeholder={suggeriteStudio && restano > 0 ? `~${Math.min(suggeriteStudio, restano)}` : '0'}
                      disabled={submitting || restano === 0}
                      className={`${INPUT_SM} !w-24 text-right ds-num`}
                    />
                    {restano > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {quickSteps.map((step) => (
                          <button
                            key={step}
                            type="button"
                            disabled={submitting}
                            onClick={() => {
                              const nextVal = Math.min(restano, oggi + step);
                              setPagineStudiateOggi(String(nextVal));
                              if (mostraTermina && nextVal >= restano && !autoCompletedOnceRef.current) {
                                autoCompletedOnceRef.current = true;
                                setCompletaNodo(true);
                              }
                            }}
                            className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-slate-300 hover:border-secondary/60 hover:text-secondary transition-colors ds-num"
                          >
                            +{step}
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => {
                            setPagineStudiateOggi(String(restano));
                            if (mostraTermina) {
                              autoCompletedOnceRef.current = true;
                              setCompletaNodo(true);
                            }
                          }}
                          className="rounded-md border border-secondary/40 bg-secondary/10 px-2.5 py-1 text-xs font-medium text-secondary hover:bg-secondary/20 transition-colors ds-num"
                        >
                          Tutte ({restano})
                        </button>
                      </div>
                    )}
                  </div>
                  {coperteTutte ? (
                    <div className="text-xs text-emerald-300 leading-relaxed rounded-lg border border-emerald-400/25 bg-emerald-500/[0.06] px-2.5 py-2 flex items-center justify-between gap-2.5 flex-wrap">
                      <span className="min-w-0 flex-1">
                        Tutte le pagine coperte: anche se ci hai messo meno del tempo stimato, puoi chiudere l’argomento e avviare Spider-Sense.
                      </span>
                      {mostraTermina && !completaNodo && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => setCompletaNodo(true)}
                          className="rounded-md border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 transition-colors shrink-0"
                        >
                          Segna completato
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Facoltativo: scala le ore residue in base alle pagine davvero studiate e insegna a K.A.R.E.N. la tua velocità reale.
                    </p>
                  )}
                </>
              );
            })()}
          </div>
        ) : (
          <p className="text-xs text-slate-500 leading-relaxed">{WORK_MODE_META.STUDIO.hint}</p>
        ))}

      {mode === WORK_MODE.RIPASSO &&
        (chiediRicordo ? (
          <div className="space-y-2">
            <p className="text-[13px] text-slate-300">Quanto ricordavi, prima di riaprire gli appunti?</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Quanto ricordavi">
              {RECALL_ORDER.map((r) => {
                const meta = REVIEW_RATING_META[r];
                const attivo = recall === r;
                return (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={attivo}
                    disabled={submitting}
                    onClick={() => setRecall(r)}
                    title={meta.hint}
                    className={`rounded-lg border px-2.5 py-2 text-left transition-colors disabled:opacity-40 ${
                      attivo ? `${meta.border} bg-white/[0.05]` : 'border-line bg-surface hover:border-line-strong'
                    }`}
                  >
                    <span className={`block text-sm font-semibold ${attivo ? meta.color : 'text-slate-200'}`}>{meta.label}</span>
                    {anteprima?.[r] != null && <span className="block text-[11px] text-slate-500 mt-0.5 ds-num">ripasso {giorniLabel(anteprima[r])}</span>}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Sii onesto: è il voto con cui lo Spider-Sense decide quando ripresentarti l’argomento. «Non ricordavo» non toglie niente, lo rimette solo
              vicino.
            </p>
          </div>
        ) : (
          <p className="text-xs text-slate-500 leading-relaxed">
            Ripasso libero sulla materia: si registra il tempo. Per aggiornare la memoria di un argomento, avvia il ripasso dal suo nodo o dai ripassi di oggi.
          </p>
        ))}

      {mode === WORK_MODE.ESERCIZI && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-[13px] text-slate-300 mb-1">Esercizi svolti</span>
              <input
                type="number"
                min={0}
                max={200}
                step={1}
                inputMode="numeric"
                value={eserciziFatti}
                onChange={(e) => setEserciziFatti(e.target.value)}
                placeholder="0"
                disabled={submitting}
                className={`${INPUT_SM} text-right ds-num`}
              />
            </label>
            <label className="block">
              <span className="block text-[13px] text-slate-300 mb-1">di cui corretti</span>
              <input
                type="number"
                min={0}
                max={intero(eserciziFatti) || 200}
                step={1}
                inputMode="numeric"
                value={eserciziCorretti}
                onChange={(e) => setEserciziCorretti(e.target.value)}
                placeholder="0"
                disabled={submitting || intero(eserciziFatti) === 0}
                className={`${INPUT_SM} text-right ds-num`}
              />
            </label>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Facoltativi, ma sono il dato con cui si misura la tua pratica per lo scritto: corretti vuol dire senza guardare la soluzione.
          </p>
          {intero(eserciziFatti) > intero(eserciziCorretti) && (
            <div className="pt-1 space-y-1.5">
              <p className="text-xs text-slate-400">Dove hai perso punti? (facoltativo)</p>
              <div className="flex flex-wrap gap-1.5">
                {ERROR_TAG_LIST.map((tag) => {
                  const active = errorTags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      aria-pressed={active}
                      disabled={submitting}
                      title={tag.tip}
                      onClick={() => toggleErrorTag(tag.id)}
                      className={`rounded-full border px-2.5 py-1 text-xs transition-colors disabled:opacity-40 ${
                        active
                          ? 'border-accent/60 bg-accent/15 text-accent font-semibold'
                          : 'border-line bg-surface text-slate-400 hover:border-line-strong hover:text-slate-200'
                      }`}
                    >
                      {tag.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default memo(DebriefModeSection);
