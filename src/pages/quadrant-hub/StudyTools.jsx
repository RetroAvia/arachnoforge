import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/Icons.jsx';
import Modal from '../../components/Modal.jsx';
import { useKarenBrain } from '../../context/KarenBrainContext.jsx';
import { BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, BTN_SM, INPUT, INPUT_SM, LABEL, BADGE } from '../../utils/designSystem.js';
import { ERROR_TAG_LIST } from '../../utils/errorNotebook.js';
import { todayDateOnlyKey } from '../../utils/dateUtils.js';
import { haProvaScritta } from '../../utils/appelli.js';
import { extractFlashQuestionsFromNotes } from '../../utils/aiNotes.js';
import { jsonCandidates } from '../../utils/aiIndexParser.js';
import { callGeminiByok, getGeminiByokKey, getGeminiByokModel, hasGeminiByokKey } from '../../services/geminiByokClient.js';

// =====================================================================
// V42 — GLI STRUMENTI DI PRATICA di un argomento e di una materia.
//
//  - Interrogazione K.A.R.E.N.: ora ogni domanda si segna (sapevo / a
//    metà / no) e l'esito si REGISTRA: su un argomento completato vale
//    come ripasso Spider-Sense, e alimenta il pilastro Esercizi della
//    prontezza. Prima le domande si leggevano e basta.
//  - Esercizi fatti fuori dal timer (su carta, a ricevimento): due numeri.
//  - Simulazione d'esame: il punteggio di una prova completa a tempo.
//  - Ricomincia da zero: per le materie che ricostruisci in sessione.
// =====================================================================

const MARK = {
  S: { label: 'Sapevo', cls: 'border-emerald-400/50 bg-emerald-500/10 text-emerald-300' },
  P: { label: 'A metà', cls: 'border-accent/50 bg-accent/10 text-accent' },
  N: { label: 'No', cls: 'border-primary/50 bg-primary/10 text-primary' }
};

async function generateNodeQuizWithByok(node, sprint) {
  const count = sprint ? 3 : 6;
  const noteTrimmed = String(node.note || '').trim().slice(0, 2600);
  const prompt = [
    `Sei K.A.R.E.N., tutor di ingegneria universitaria. Genera esattamente ${count} domande di richiamo attivo (active recall) per l'argomento "${node.nome}".`,
    node.obiettivo ? `Obiettivo: ${node.obiettivo}` : '',
    noteTrimmed ? `Appunti dello studente:\n${noteTrimmed}` : 'Appunti assenti: resta sui concetti fondamentali, formule e trappole tipiche.',
    '',
    'Rispondi SOLO con JSON valido (nessun markdown o testo attorno):',
    '{"domande":[{"domanda":"...","traccia":"risposta sintetica con formule/criteri in max 220 caratteri","tipo":"concetto|formula|dimostrazione|applicazione"}]}',
    sprint ? 'Stile Sprint: domande brevi, ad alto rendimento d’esame.' : 'Stile Completo: copri teoria, formule e applicazioni.'
  ]
    .filter(Boolean)
    .join('\n');

  const res = await callGeminiByok({
    apiKey: getGeminiByokKey(),
    model: getGeminiByokModel(),
    prompt,
    jsonMode: true,
    maxOutputTokens: sprint ? 1200 : 2200
  });
  if (res.error) return { error: res.error };
  for (const cand of jsonCandidates(res.text)) {
    try {
      const parsed = JSON.parse(cand);
      const list = Array.isArray(parsed?.domande) ? parsed.domande : Array.isArray(parsed) ? parsed : null;
      if (list && list.length > 0) {
        const clean = list
          .filter((x) => x && typeof x.domanda === 'string' && x.domanda.trim())
          .slice(0, count)
          .map((x) => ({
            domanda: x.domanda.trim(),
            traccia: typeof x.traccia === 'string' ? x.traccia.trim() : '',
            tipo: typeof x.tipo === 'string' ? x.tipo.trim() : 'concetto'
          }));
        if (clean.length > 0) {
          return {
            quiz: { domande: clean, generatedAt: new Date().toISOString(), argomento: node.nome, sprint: !!sprint, byok: true },
            thinContext: noteTrimmed.length < 80
          };
        }
      }
    } catch {
      // continua coi candidati
    }
  }
  return { error: 'Risposta Gemini non valida per il quiz.' };
}

/**
 * Interrogazione K.A.R.E.N. su un argomento: rispondi a mente, riveli la
 * traccia, segni come è andata, registri.
 */
export function NodeQuizPanel({ node, materiaId, onSaveQuiz, onRegister }) {
  const karen = useKarenBrain();
  const [revealed, setRevealed] = useState(() => new Set());
  const [marks, setMarks] = useState({});
  const [error, setError] = useState(null);
  const [thin, setThin] = useState(false);
  const [registrato, setRegistrato] = useState(false);
  const [sprintMode, setSprintMode] = useState(true);
  const [viewMode, setViewMode] = useState('flashcard'); // flashcard | list
  const [flashIdx, setFlashIdx] = useState(0);
  const [byokBusy, setByokBusy] = useState(false);

  const quiz = node.quiz && Array.isArray(node.quiz.domande) ? node.quiz : null;
  const flashFromNotes = useMemo(() => extractFlashQuestionsFromNotes(node.note), [node.note]);
  const isBusy = karen.quizGenerating || byokBusy;

  useEffect(() => {
    setMarks({});
    setRevealed(new Set());
    setRegistrato(false);
    setFlashIdx(0);
  }, [node.id, quiz?.generatedAt]);

  const toggleReveal = (idx) =>
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });

  const handleGenerate = async () => {
    setError(null);
    let result = null;
    if (karen.userId) {
      result = await karen.generateNodeQuiz(materiaId, node.id, { sprint: sprintMode });
      if (result?.error && hasGeminiByokKey()) {
        setByokBusy(true);
        result = await generateNodeQuizWithByok(node, sprintMode);
        setByokBusy(false);
      }
    } else if (hasGeminiByokKey()) {
      setByokBusy(true);
      result = await generateNodeQuizWithByok(node, sprintMode);
      setByokBusy(false);
    } else {
      result = await karen.generateNodeQuiz(materiaId, node.id, { sprint: sprintMode });
    }

    if (!result || result.error || !result.quiz?.domande?.length) {
      setError(result?.error || 'Nessuna domanda generata.');
      return;
    }
    setThin(!!result.thinContext);
    setRevealed(new Set());
    setMarks({});
    setRegistrato(false);
    setFlashIdx(0);
    onSaveQuiz(result.quiz);
  };

  const handleFromNotes = () => {
    if (flashFromNotes.length === 0) return;
    setError(null);
    setThin(false);
    setRevealed(new Set());
    setMarks({});
    setRegistrato(false);
    setFlashIdx(0);
    setViewMode('flashcard');
    onSaveQuiz({
      domande: sprintMode ? flashFromNotes.slice(0, 4) : flashFromNotes,
      generatedAt: new Date().toISOString(),
      argomento: node.nome,
      fromNotes: true
    });
  };

  const conteggio = Object.values(marks).reduce(
    (acc, m) => {
      if (m === 'S') acc.sapevo += 1;
      else if (m === 'P') acc.parziale += 1;
      else if (m === 'N') acc.no += 1;
      return acc;
    },
    { sapevo: 0, parziale: 0, no: 0 }
  );
  const segnate = conteggio.sapevo + conteggio.parziale + conteggio.no;

  const registra = () => {
    if (segnate === 0 || !onRegister) return;
    onRegister({ ...conteggio, modo: 'QUIZ' });
    setRegistrato(true);
  };

  const renderQuestionBody = (d, idx, autoAdvance = false) => (
    <div className="min-w-0 flex-1">
      <p className="text-sm text-slate-100 leading-relaxed">{d.domanda}</p>
      <div className="flex items-center gap-3 mt-1.5 flex-wrap">
        {d.tipo && <span className="text-[11px] text-slate-500">{d.tipo}</span>}
        {d.traccia && (
          <button
            type="button"
            onClick={() => toggleReveal(idx)}
            aria-expanded={revealed.has(idx)}
            className="text-[11px] font-semibold text-secondary hover:underline transition-colors"
          >
            {revealed.has(idx) ? 'Nascondi traccia' : 'Mostra traccia'}
          </button>
        )}
      </div>
      {revealed.has(idx) && d.traccia && (
        <p className="text-xs text-slate-200 mt-2 leading-relaxed border-l-2 border-secondary/50 pl-2.5 bg-secondary/[0.04] py-1.5 rounded-r-md">{d.traccia}</p>
      )}
      <div className="flex items-center gap-1.5 mt-2.5 flex-wrap" role="radiogroup" aria-label={`Esito della domanda ${idx + 1}`}>
        {Object.entries(MARK).map(([k, m]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={marks[idx] === k}
            disabled={registrato}
            onClick={() => {
              setMarks((prev) => ({ ...prev, [idx]: prev[idx] === k ? undefined : k }));
              if (autoAdvance && marks[idx] !== k && quiz && idx + 1 < quiz.domande.length) {
                setTimeout(() => setFlashIdx((cur) => (cur === idx && idx + 1 < quiz.domande.length ? idx + 1 : cur)), 180);
              }
            }}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
              marks[idx] === k ? m.cls : 'border-line text-slate-400 hover:text-slate-200'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );

  const safeIdx = quiz && quiz.domande.length > 0 ? Math.min(flashIdx, quiz.domande.length - 1) : 0;
  const activeCard = quiz?.domande?.[safeIdx] || null;
  const flashPct = quiz?.domande?.length ? Math.round((segnate / quiz.domande.length) * 100) : 0;

  return (
    <div className="rounded-xl border border-line bg-surface/70">
      <div className="flex items-center justify-between gap-2 flex-wrap px-3.5 py-3 border-b border-line">
        <p className="text-sm font-semibold text-slate-100 flex items-center gap-2">
          <Icon name="chip" className="w-4 h-4 text-secondary" />
          Interrogazione K.A.R.E.N.
          {quiz && <span className="text-xs font-normal text-slate-500 ds-num">· {quiz.domande.length} dom.</span>}
        </p>
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="ds-segmented !p-0.5" role="group" aria-label="Lunghezza quiz">
            <button
              type="button"
              onClick={() => setSprintMode(true)}
              data-active={sprintMode}
              className="ds-segmented-btn !min-h-0 !py-1 !px-2 text-[11px]"
              title="3 domande ad alta resa (~3 min)"
            >
              Sprint 3
            </button>
            <button
              type="button"
              onClick={() => setSprintMode(false)}
              data-active={!sprintMode}
              className="ds-segmented-btn !min-h-0 !py-1 !px-2 text-[11px]"
              title="6 domande complete"
            >
              6 dom.
            </button>
          </div>
          {flashFromNotes.length >= 2 && (
            <button
              type="button"
              onClick={handleFromNotes}
              className="ds-btn ds-btn-ghost ds-btn-sm text-emerald-300 border-emerald-400/25"
              title="Estrai le flashcard già presenti negli appunti (0 chiamate AI)"
            >
              <Icon name="bolt" className="w-3.5 h-3.5" />
              Da appunti ({flashFromNotes.length})
            </button>
          )}
          <button type="button" onClick={handleGenerate} disabled={isBusy} className="ds-btn ds-btn-ghost ds-btn-sm">
            <Icon name={isBusy ? 'refresh' : 'sparkles'} className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
            {isBusy ? 'In preparazione…' : quiz ? 'Rigenera' : 'Prepara domande'}
          </button>
        </div>
      </div>

      <div className="p-3.5 space-y-2.5">
        {error && <p className="text-xs text-primary leading-relaxed">{error}</p>}
        {thin && (
          <p className="text-xs text-accent leading-relaxed">
            Su questo argomento c’è poco materiale scritto: le domande restano sui fondamenti. Aggiungi due righe negli appunti e rigenerala per averle mirate sul tuo
            contenuto.
          </p>
        )}

        {!quiz ? (
          <p className="text-xs text-slate-400 leading-relaxed">
            Rispondere a mente prima di rileggere è ciò che fissa la memoria (active recall). Scegli <span className="text-slate-200 font-medium">Sprint 3</span> per un ripasso lampo da esame o usa <span className="text-slate-200 font-medium">Da appunti</span> se le schede includono domande flash.
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="ds-segmented !p-0.5" role="group" aria-label="Vista interrogazione">
                <button
                  type="button"
                  onClick={() => setViewMode('flashcard')}
                  data-active={viewMode === 'flashcard'}
                  className="ds-segmented-btn !min-h-0 !py-1 !px-2.5 text-[11px]"
                >
                  Flashcard
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  data-active={viewMode === 'list'}
                  className="ds-segmented-btn !min-h-0 !py-1 !px-2.5 text-[11px]"
                >
                  Lista completa
                </button>
              </div>
              {viewMode === 'flashcard' && (
                <div className="flex items-center gap-1.5">
                  {quiz.domande.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setFlashIdx(idx)}
                      aria-label={`Domanda ${idx + 1}`}
                      className={`w-6 h-6 rounded-md text-[11px] font-semibold ds-num border transition-colors ${
                        idx === safeIdx
                          ? 'border-secondary bg-secondary/15 text-secondary'
                          : marks[idx] === 'S'
                          ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300'
                          : marks[idx] === 'P'
                          ? 'border-accent/40 bg-accent/10 text-accent'
                          : marks[idx] === 'N'
                          ? 'border-primary/40 bg-primary/10 text-primary'
                          : 'border-line text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {viewMode === 'flashcard' && activeCard ? (
              <div className="space-y-2.5">
                <div className="ds-progress !h-1">
                  <span className="bg-secondary" style={{ width: `${flashPct}%` }} />
                </div>
                <div className="rounded-lg border border-line bg-panel px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[11px] font-semibold text-secondary ds-num">
                      Domanda {safeIdx + 1} di {quiz.domande.length}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setFlashIdx((c) => Math.max(0, c - 1))}
                        disabled={safeIdx === 0}
                        className="rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-white disabled:opacity-35"
                      >
                        ← Prec.
                      </button>
                      <button
                        type="button"
                        onClick={() => setFlashIdx((c) => Math.min(quiz.domande.length - 1, c + 1))}
                        disabled={safeIdx >= quiz.domande.length - 1}
                        className="rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-white disabled:opacity-35"
                      >
                        Succ. →
                      </button>
                    </div>
                  </div>
                  {renderQuestionBody(activeCard, safeIdx, true)}
                </div>
              </div>
            ) : (
              <ol className="space-y-2">
                {quiz.domande.map((d, idx) => (
                  <li key={`${d.domanda}-${idx}`} className="rounded-lg border border-line bg-panel px-3 py-2.5">
                    <div className="flex items-start gap-2.5">
                      <span className="text-[11px] font-semibold text-secondary ds-num shrink-0 mt-0.5 w-5">{idx + 1}.</span>
                      {renderQuestionBody(d, idx, false)}
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {onRegister && (
              <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
                <p className="text-xs text-slate-500">
                  {registrato
                    ? 'Esito registrato.'
                    : segnate === 0
                    ? 'Segna come è andata ogni domanda, poi registra.'
                    : `${conteggio.sapevo} sapute · ${conteggio.parziale} a metà · ${conteggio.no} no${node.status === 'COMPLETED' ? ' — vale come ripasso' : ''}`}
                </p>
                <button type="button" onClick={registra} disabled={segnate === 0 || registrato} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                  <Icon name="check" className="w-3.5 h-3.5" />
                  Registra l’esito
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Esercizi fatti fuori dal timer (somma completa su tutto lo storico del nodo + target minimo). */
export function EserciziLogger({ node, onLog, onAddReminder = null, exerciseMinutes = 15 }) {
  const [fatti, setFatti] = useState('');
  const [corretti, setCorretti] = useState('');
  const [errorTags, setErrorTags] = useState([]);
  const [notaRapida, setNotaRapida] = useState('');
  const f = Math.max(0, Math.round(Number(fatti) || 0));
  const c = Math.max(0, Math.min(f, Math.round(Number(corretti) || 0)));
  const haErrori = f > c;
  const tutti = Array.isArray(node.esercizi) ? node.esercizi : [];
  const totAll = tutti.reduce((a, e) => ({ f: a.f + (Number(e?.fatti) || 0), c: a.c + (Number(e?.corretti) || 0) }), { f: 0, c: 0 });
  const minimi = Math.max(0, Math.round(Number(node?.eserciziMinimi) || 0));
  const mancanti = Math.max(0, minimi - totAll.f);
  const targetPct = minimi > 0 ? Math.min(100, Math.round((totAll.f / minimi) * 100)) : 0;
  const estMinResidui = Math.round(mancanti * (Number(exerciseMinutes) > 0 ? Number(exerciseMinutes) : 15));

  const toggleTag = (tagId) => {
    setErrorTags((prev) => (prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]));
  };

  return (
    <div className="ds-well p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-sm font-semibold text-slate-100 flex items-center gap-2">
          <Icon name="grid" className="w-4 h-4 text-cyan-300" />
          Esercizi
          {minimi > 0 && (
            <span className={`${totAll.f >= minimi ? BADGE.green : BADGE.cyan} !text-[10px] !py-0 !px-1.5 ds-num`}>
              {totAll.f} / {minimi} · Target minimo
            </span>
          )}
        </p>
        {totAll.f > 0 && (
          <span className="text-xs text-slate-500 ds-num">
            {totAll.c}/{totAll.f} corretti ({Math.round((totAll.c / totAll.f) * 100)}%)
          </span>
        )}
      </div>
      {minimi > 0 && (
        <div className="space-y-1">
          <div className="ds-progress !h-1.5">
            <span className={totAll.f >= minimi ? 'bg-emerald-400' : 'bg-cyan-400'} style={{ width: `${targetPct}%` }} />
          </div>
          <p className="text-[11px] text-slate-400 ds-num">
            {mancanti === 0
              ? 'Target minimo raggiunto!'
              : `Mancano ${mancanti} esercizi (~${estMinResidui} min al tuo ritmo)`}
          </p>
        </div>
      )}
      <div className="flex items-end gap-2.5 flex-wrap">
        <label className="block">
          <span className="block text-[11px] text-slate-500 mb-1">Svolti</span>
          <input type="number" min={0} max={100} value={fatti} onChange={(e) => setFatti(e.target.value)} className={`${INPUT_SM} !w-20 text-right ds-num`} />
        </label>
        <label className="block">
          <span className="block text-[11px] text-slate-500 mb-1">Corretti</span>
          <input
            type="number"
            min={0}
            max={f || 100}
            value={corretti}
            onChange={(e) => setCorretti(e.target.value)}
            disabled={f === 0}
            className={`${INPUT_SM} !w-20 text-right ds-num`}
          />
        </label>
        <button
          type="button"
          disabled={f === 0}
          onClick={() => {
            onLog(f, c, haErrori ? errorTags : []);
            if (onAddReminder && notaRapida.trim()) {
              onAddReminder(notaRapida.trim(), true);
              setNotaRapida('');
            }
            setFatti('');
            setCorretti('');
            setErrorTags([]);
          }}
          className={`${BTN_GHOST} ${BTN_SM}`}
        >
          <Icon name="plus" className="w-3.5 h-3.5" />
          Registra
        </button>
      </div>
      {haErrori && (
        <div className="space-y-1.5 pt-0.5">
          <p className="text-[11px] text-slate-400">Motivo degli errori (facoltativo):</p>
          <div className="flex flex-wrap gap-1.5">
            {ERROR_TAG_LIST.map((tag) => {
              const active = errorTags.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  aria-pressed={active}
                  title={tag.tip}
                  onClick={() => toggleTag(tag.id)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                    active
                      ? 'border-accent/60 bg-accent/15 text-accent font-semibold'
                      : 'border-line bg-panel text-slate-400 hover:border-line-strong hover:text-slate-200'
                  }`}
                >
                  {tag.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {onAddReminder && f > 0 && (
        <input
          type="text"
          maxLength={240}
          value={notaRapida}
          onChange={(e) => setNotaRapida(e.target.value)}
          placeholder="Nota da ricordare per l'esame su questo esercizio (facoltativa)…"
          className={`${INPUT_SM} text-xs`}
        />
      )}
      <p className="text-[11px] text-slate-500 leading-relaxed">Per quelli fatti fuori dal timer. Corretto = risolto senza guardare la soluzione.</p>
    </div>
  );
}

/** Registra una simulazione d'esame completa. */
export function SimulazioneModal({ open, onClose, materia, onSave }) {
  const [tipo, setTipo] = useState('SCRITTO');
  const [data, setData] = useState(todayDateOnlyKey());
  const [punti, setPunti] = useState('');
  const [su, setSu] = useState('30');
  const [durata, setDurata] = useState('');
  const [nota, setNota] = useState('');

  useEffect(() => {
    if (!open) return;
    setTipo(materia && !haProvaScritta(materia) ? 'ORALE' : 'SCRITTO');
    setData(todayDateOnlyKey());
    setPunti('');
    setSu('30');
    setDurata('');
    setNota('');
  }, [open, materia]);

  const p = Number(punti);
  const t = Number(su);
  const valido = Number.isFinite(p) && Number.isFinite(t) && t > 0 && p >= 0 && p <= t;
  const pct = valido ? Math.round((p / t) * 100) : null;

  return (
    <Modal open={open} onClose={onClose} title={`Simulazione d’esame${materia ? ` · ${materia.nome}` : ''}`} maxWidth="max-w-md">
      <div className="space-y-4">
        <p className="text-sm text-slate-400 leading-relaxed">
          Una prova completa a tempo, come all’esame (una traccia vecchia, un compito del docente, un orale simulato). È il dato più forte della prontezza d’esame.
        </p>
        <div className="ds-segmented grid grid-cols-2" role="radiogroup" aria-label="Tipo di prova">
          {[
            ['SCRITTO', 'Scritto'],
            ['ORALE', 'Orale']
          ].map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={tipo === v} onClick={() => setTipo(v)} className="justify-center">
              {l}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-3">
          <label className="block col-span-1">
            <span className={LABEL}>Punti</span>
            <input type="number" min={0} value={punti} onChange={(e) => setPunti(e.target.value)} className={`${INPUT} ds-num`} placeholder="24" />
          </label>
          <label className="block col-span-1">
            <span className={LABEL}>su</span>
            <input type="number" min={1} value={su} onChange={(e) => setSu(e.target.value)} className={`${INPUT} ds-num`} />
          </label>
          <label className="block col-span-1">
            <span className={LABEL}>Minuti</span>
            <input type="number" min={0} max={480} value={durata} onChange={(e) => setDurata(e.target.value)} className={`${INPUT} ds-num`} placeholder="120" />
          </label>
        </div>
        <label className="block">
          <span className={LABEL}>Data</span>
          <input type="date" value={data} max={todayDateOnlyKey()} onChange={(e) => setData(e.target.value)} className={INPUT} />
        </label>
        <label className="block">
          <span className={LABEL}>Nota (facoltativa)</span>
          <input type="text" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} className={INPUT} placeholder="Es. traccia di gennaio 2025, esercizio 3 sbagliato" />
        </label>
        <div className="flex items-center justify-between gap-3">
          <span className={pct != null ? (pct >= 60 ? BADGE.green : BADGE.amber) : BADGE.slate}>{pct != null ? `${pct}%` : 'punteggio'}</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={BTN_GHOST}>
              Annulla
            </button>
            <button
              type="button"
              disabled={!valido}
              onClick={() =>
                onSave({
                  tipo,
                  at: `${data || todayDateOnlyKey()}T12:00:00.000Z`,
                  punteggioPct: pct,
                  voto: t === 30 ? p : null,
                  durataMin: Math.round(Number(durata) || 0),
                  nota
                })
              }
              className={BTN_PRIMARY}
            >
              Registra
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** "Ricomincio da zero" su una materia. */
export function RicostruisciModal({ open, onClose, materia, onConfirm }) {
  return (
    <Modal open={open} onClose={onClose} title={`Ricomincia da zero${materia ? ` · ${materia.nome}` : ''}`} maxWidth="max-w-md">
      <div className="space-y-4">
        <p className="text-sm text-slate-300 leading-relaxed">
          Per quando ricostruisci una materia in sessione. Gli argomenti tornano da studiare e lo studio già tracciato non conta più nel residuo: il piano la ricalcola
          da capo.
        </p>
        <p className="text-xs text-slate-500 leading-relaxed">
          La memoria stimata resta (quello che sai non sparisce) e puoi annullare dalla notifica per qualche secondo.
        </p>
        <div className="grid grid-cols-1 gap-2">
          <button type="button" onClick={() => onConfirm({ rifaiAppunti: false })} className="rounded-xl border border-line bg-surface hover:border-line-strong px-4 py-3 text-left">
            <span className="block text-sm font-semibold text-white">Ristudio, gli appunti li tengo</span>
            <span className="block text-xs text-slate-500 mt-0.5">Le sintesi fatte restano: riparte solo lo studio sui tuoi appunti.</span>
          </button>
          <button type="button" onClick={() => onConfirm({ rifaiAppunti: true })} className="rounded-xl border border-line bg-surface hover:border-line-strong px-4 py-3 text-left">
            <span className="block text-sm font-semibold text-white">Rifaccio anche gli appunti</span>
            <span className="block text-xs text-slate-500 mt-0.5">Anche le fonti tornano da snellire: sintesi e studio da capo.</span>
          </button>
        </div>
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className={BTN_GHOST}>
            Annulla
          </button>
        </div>
      </div>
    </Modal>
  );
}
