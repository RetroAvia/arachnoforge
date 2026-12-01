import React, { useEffect, useMemo, useRef, useState } from 'react';
import Modal from '../../components/Modal.jsx';
import MathText from '../../components/MathText.jsx';
import { Icon } from '../../components/Icons.jsx';
import { useArachnoForge } from '../../context/ArachnoForgeContext.jsx';
import { useKarenBrain } from '../../context/KarenBrainContext.jsx';
import { buildPreExamChecklist } from '../../utils/errorNotebook.js';
import { BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, BTN_SM, BADGE } from '../../utils/designSystem.js';
import { jsonCandidates } from '../../utils/aiIndexParser.js';
import { callGeminiByok, getGeminiByokKey, getGeminiByokModel, hasGeminiByokKey } from '../../services/geminiByokClient.js';

// =====================================================================
// V45 — "INTERROGAZIONE ORALE" con K.A.R.E.N.
//
// Pre-flight rapido (Sprint 3 domande di default + risposta a voce sui
// punti chiave di default per ridurre la fatica su materie dense come
// Ingegneria Aerospaziale), selettore argomenti (fino a 5), progress bar
// live e fallback automatico su Gemini BYOK anche offline/Ospite.
// =====================================================================

const ESITO = {
  SAPEVO: { label: 'Sapevo', cls: BADGE.green },
  PARZIALE: { label: 'A metà', cls: BADGE.amber },
  NO: { label: 'Da rivedere', cls: BADGE.red }
};

async function generateOralWithByok(materia, selectedNodes, sprint, { allMaterie = [], backlinksByKey = null } = {}) {
  const count = sprint ? 3 : 6;
  const matById = new Map((allMaterie || []).filter(Boolean).map((m) => [m.id, m]));
  const checklist = materia ? buildPreExamChecklist(materia) : null;
  const ctx = selectedNodes
    .map((s) => {
      const note = String(s.note || '').trim().slice(0, 1400);
      const outLinks = (Array.isArray(s.relatedNodes) ? s.relatedNodes : [])
        .map((rel) => {
          const rm = matById.get(rel.materiaId);
          const rs = (rm?.sfide || []).find((x) => x.id === rel.sfidaId);
          return rs ? `${rs.nome}${rm.id !== materia?.id ? ` (${rm.nome})` : ''}${rel.label ? ` [${rel.label}]` : ''}` : null;
        })
        .filter(Boolean);
      const backLinks =
        materia?.id && backlinksByKey?.get?.(`${materia.id}:${s.id}`)
          ? backlinksByKey.get(`${materia.id}:${s.id}`).map((b) => `${b.sfidaNome}${b.materiaId !== materia.id ? ` (${b.materiaNome})` : ''}`)
          : [];
      const linkedSummary = [...new Set([...outLinks, ...backLinks])].slice(0, 6);
      const reminders = (Array.isArray(s.examReminders) ? s.examReminders : [])
        .filter((r) => r && !r.done && r.text)
        .slice(0, 4)
        .map((r) => r.text);
      const lines = [
        `- [ID:${s.id}] ${s.nome}${s.obiettivo ? ` (Obiettivo: ${s.obiettivo})` : ''}`,
        `  ${note ? `Appunti: ${note}` : 'Nessun appunto scritto.'}`
      ];
      if (linkedSummary.length > 0) lines.push(`  Collegato a: ${linkedSummary.join('; ')}`);
      if (reminders.length > 0) lines.push(`  Note critiche studente: ${reminders.join(' | ')}`);
      return lines.join('\n');
    })
    .join('\n\n');

  const topErrorsHint =
    checklist?.topErrors?.length > 0
      ? `\nErrori ricorrenti negli esercizi della materia su cui incalzare lo studente: ${checklist.topErrors
          .map((e) => `${e.label} (×${e.count})`)
          .join(', ')}.`
      : '';

  const prompt = [
    `Sei un docente universitario di ${materia?.nome || 'Ingegneria'} all'esame orale.`,
    `Genera esattamente ${count} domande d'orale calibrate per una prova ${sprint ? 'Sprint (rapida, concisa, ad alta resa)' : 'Completa'}.${topErrorsHint}`,
    'Se gli argomenti hanno collegamenti tra nodi o note critiche dello studente, includi almeno 1 domanda su collegamenti o trappole tipiche.',
    'Argomenti tra cui distribuire le domande (copia ESATTAMENTE `sfidaId` dall’ID fornito):',
    ctx,
    '',
    'Rispondi SOLO con JSON valido (nessun markdown o testo attorno):',
    '{"domande":[{"sfidaId":"...","domanda":"...","tipo":"definizione|teorema|esercizio-orale|collegamento","punti_chiave":["punto 1","punto 2","punto 3"]}]}'
  ].join('\n');

  const res = await callGeminiByok({
    apiKey: getGeminiByokKey(),
    model: getGeminiByokModel(),
    prompt,
    jsonMode: true,
    maxOutputTokens: sprint ? 1400 : 2600
  });
  if (res.error) return { error: res.error };

  const validIds = new Set(selectedNodes.map((s) => s.id));
  const fallbackId = selectedNodes[0]?.id || null;
  for (const cand of jsonCandidates(res.text)) {
    try {
      const parsed = JSON.parse(cand);
      const list = Array.isArray(parsed?.domande) ? parsed.domande : Array.isArray(parsed) ? parsed : null;
      if (list && list.length > 0) {
        const clean = list
          .filter((x) => x && typeof x.domanda === 'string' && x.domanda.trim())
          .slice(0, count)
          .map((x) => ({
            sfidaId: validIds.has(x.sfidaId) ? x.sfidaId : fallbackId,
            domanda: x.domanda.trim(),
            tipo: typeof x.tipo === 'string' ? x.tipo.trim() : 'orale',
            punti_chiave: Array.isArray(x.punti_chiave) ? x.punti_chiave.map((p) => String(p).trim()).filter(Boolean).slice(0, 5) : []
          }));
        if (clean.length > 0) {
          const totalNotes = selectedNodes.reduce((acc, s) => acc + String(s.note || '').trim().length, 0);
          return { oral: { domande: clean }, thinContext: totalNotes < 100 };
        }
      }
    } catch {
      // continua coi candidati
    }
  }
  return { error: 'Risposta Gemini non valida per l’interrogazione orale.' };
}

async function evaluateOralWithByok({ domanda, puntiChiave, risposta }) {
  const prompt = [
    'Sei un docente universitario all’esame orale. Valuta in italiano la risposta dello studente.',
    `Domanda: ${domanda}`,
    puntiChiave?.length ? `Punti chiave attesi:\n- ${puntiChiave.join('\n- ')}` : '',
    `Risposta studente:\n${risposta}`,
    '',
    'Rispondi SOLO con JSON valido:',
    '{"esito":"SAPEVO|PARZIALE|NO","punteggio":8,"feedback":"giudizio sintetico in max 2 frasi","punti_coperti":["..."],"punti_mancanti":["..."]}'
  ]
    .filter(Boolean)
    .join('\n');

  const res = await callGeminiByok({
    apiKey: getGeminiByokKey(),
    model: getGeminiByokModel(),
    prompt,
    jsonMode: true,
    maxOutputTokens: 900
  });
  if (res.error) return { error: res.error };

  for (const cand of jsonCandidates(res.text)) {
    try {
      const parsed = JSON.parse(cand);
      if (parsed && typeof parsed === 'object' && parsed.esito) {
        const esito = ['SAPEVO', 'PARZIALE', 'NO'].includes(String(parsed.esito).toUpperCase())
          ? String(parsed.esito).toUpperCase()
          : 'PARZIALE';
        return {
          valutazione: {
            esito,
            punteggio: Number.isFinite(Number(parsed.punteggio)) ? Math.max(0, Math.min(10, Math.round(Number(parsed.punteggio)))) : undefined,
            feedback: typeof parsed.feedback === 'string' ? parsed.feedback.trim() : '',
            punti_coperti: Array.isArray(parsed.punti_coperti) ? parsed.punti_coperti.map(String) : [],
            punti_mancanti: Array.isArray(parsed.punti_mancanti) ? parsed.punti_mancanti.map(String) : []
          }
        };
      }
    } catch {
      // continua
    }
  }
  return { error: 'Valutazione Gemini non valida.' };
}

export default function OralExamModal({ open, onClose, materia, sfide = [], preselectedIds = null, onRegister }) {
  const { state, derived } = useArachnoForge();
  const karen = useKarenBrain();
  const [fase, setFase] = useState('setup'); // setup | carico | errore | domande | fine
  const [sprintMode, setSprintMode] = useState(true);
  const [defaultVoice, setDefaultVoice] = useState(true);
  const [selectedIds, setSelectedIds] = useState([]);
  const [oral, setOral] = useState(null);
  const [errore, setErrore] = useState(null);
  const [thin, setThin] = useState(false);
  const [i, setI] = useState(0);
  const [risposta, setRisposta] = useState('');
  const [aVoce, setAVoce] = useState(true);
  const [valutazioni, setValutazioni] = useState({}); // idx -> { esito, feedback, mancanti, coperti }
  const [valuto, setValuto] = useState(false);
  const [registrato, setRegistrato] = useState(false);
  // Ogni apertura ha il suo numero: la risposta di un'interrogazione chiusa
  // (magari su un'altra materia) arriva tardi e viene ignorata.
  const richiesta = useRef(0);
  const wasOpenRef = useRef(false);
  const prevMateriaIdRef = useRef(null);
  const defaultVoiceRef = useRef(defaultVoice);
  defaultVoiceRef.current = defaultVoice;

  const nomeDi = useMemo(() => new Map(sfide.map((s) => [s.id, s.nome])), [sfide]);
  const byId = useMemo(() => new Map(sfide.map((s) => [s.id, s])), [sfide]);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      richiesta.current += 1;
      return;
    }
    const matId = materia?.id || null;
    if (wasOpenRef.current && prevMateriaIdRef.current === matId) return;
    wasOpenRef.current = true;
    prevMateriaIdRef.current = matId;

    const baseIds =
      Array.isArray(preselectedIds) && preselectedIds.length > 0
        ? preselectedIds.filter((id) => byId.has(id)).slice(0, 5)
        : sfide.slice(0, 5).map((s) => s.id);
    setSelectedIds(baseIds);
    setFase('setup');
    setOral(null);
    setErrore(null);
    setThin(false);
    setI(0);
    setRisposta('');
    setAVoce(defaultVoiceRef.current);
    setValutazioni({});
    setRegistrato(false);
  }, [open, materia?.id, sfide, preselectedIds, byId]);

  const toggleTopic = (id) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };

  const avviaInterrogazione = async () => {
    if (!materia || selectedIds.length === 0) return;
    const mia = ++richiesta.current;
    setFase('carico');
    setOral(null);
    setErrore(null);
    setI(0);
    setRisposta('');
    setAVoce(defaultVoice);
    setValutazioni({});
    setRegistrato(false);

    const chosenNodes = selectedIds.map((id) => byId.get(id)).filter(Boolean);
    const oralCtx = { allMaterie: state.materie, backlinksByKey: derived.backlinksByKey };
    let res = null;
    if (karen.userId) {
      res = await karen.generateOralExam(materia.id, selectedIds, { sprint: sprintMode });
      if ((res?.error || !res?.oral?.domande?.length) && hasGeminiByokKey()) {
        res = await generateOralWithByok(materia, chosenNodes, sprintMode, oralCtx);
      }
    } else if (hasGeminiByokKey()) {
      res = await generateOralWithByok(materia, chosenNodes, sprintMode, oralCtx);
    } else {
      res = await karen.generateOralExam(materia.id, selectedIds, { sprint: sprintMode });
    }

    if (richiesta.current !== mia) return;
    if (!res || res.error || !res.oral?.domande?.length) {
      setErrore(res?.error || 'Nessuna domanda generata.');
      setFase('errore');
      return;
    }
    setOral(res.oral);
    setThin(!!res.thinContext);
    setFase('domande');
  };

  const domande = useMemo(() => (Array.isArray(oral?.domande) ? oral.domande : []), [oral]);
  const d = domande[i] || null;
  const v = valutazioni[i] || null;

  const valuta = async () => {
    if (!d || !risposta.trim() || valuto) return;
    setValuto(true);
    let res = null;
    if (karen.userId) {
      res = await karen.evaluateOralAnswer({
        materiaId: materia.id,
        sfidaId: d.sfidaId || null,
        domanda: d.domanda,
        puntiChiave: d.punti_chiave || [],
        risposta: risposta.trim().slice(0, 4000)
      });
      if ((res?.error || !res?.valutazione) && hasGeminiByokKey()) {
        res = await evaluateOralWithByok({
          domanda: d.domanda,
          puntiChiave: d.punti_chiave || [],
          risposta: risposta.trim().slice(0, 4000)
        });
      }
    } else if (hasGeminiByokKey()) {
      res = await evaluateOralWithByok({
        domanda: d.domanda,
        puntiChiave: d.punti_chiave || [],
        risposta: risposta.trim().slice(0, 4000)
      });
    } else {
      res = await karen.evaluateOralAnswer({
        materiaId: materia.id,
        sfidaId: d.sfidaId || null,
        domanda: d.domanda,
        puntiChiave: d.punti_chiave || [],
        risposta: risposta.trim().slice(0, 4000)
      });
    }
    setValuto(false);
    if (!res || res.error || !res.valutazione) {
      setErrore(res?.error || 'Valutazione non disponibile: giudicati sui punti chiave.');
      setAVoce(true);
      return;
    }
    setErrore(null);
    setValutazioni((prev) => ({ ...prev, [i]: res.valutazione }));
  };

  const segna = (esito) => setValutazioni((prev) => ({ ...prev, [i]: { esito, autovalutata: true } }));

  const avanti = () => {
    setRisposta('');
    setAVoce(defaultVoice);
    setErrore(null);
    if (i + 1 < domande.length) setI(i + 1);
    else setFase('fine');
  };

  // Esito per argomento, per la registrazione.
  const perArgomento = useMemo(() => {
    const m = new Map();
    domande.forEach((q, idx) => {
      const val = valutazioni[idx];
      if (!val || !q.sfidaId || !nomeDi.has(q.sfidaId)) return;
      const x = m.get(q.sfidaId) || { sapevo: 0, parziale: 0, no: 0 };
      if (val.esito === 'SAPEVO') x.sapevo += 1;
      else if (val.esito === 'PARZIALE') x.parziale += 1;
      else x.no += 1;
      m.set(q.sfidaId, x);
    });
    return m;
  }, [domande, valutazioni, nomeDi]);

  const complete = Object.values(valutazioni).filter((x) => x.esito === 'SAPEVO').length;

  const registra = () => {
    if (registrato || perArgomento.size === 0) return;
    perArgomento.forEach((esito, sfidaId) => onRegister(sfidaId, { ...esito, modo: 'ORALE' }));
    setRegistrato(true);
  };

  return (
    <Modal open={open} onClose={onClose} title={`Interrogazione orale${materia ? ` · ${materia.nome}` : ''}`} maxWidth="max-w-2xl">
      <div className="space-y-4">
        {fase === 'setup' && (
          <div className="space-y-4">
            <p className="text-xs text-slate-400 leading-relaxed">
              Simulazione orale mirata sugli argomenti della materia. Scegli formato breve per non appesantire lo studio: alla fine puoi registrare l’esito per aggiornare lo Spider-Sense.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-line bg-surface/60 p-3 space-y-2">
                <p className="ds-eyebrow">Formato prova</p>
                <div className="ds-segmented w-full !grid grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setSprintMode(true)}
                    data-active={sprintMode}
                    className="ds-segmented-btn text-xs"
                  >
                    Sprint · 3 dom.
                  </button>
                  <button
                    type="button"
                    onClick={() => setSprintMode(false)}
                    data-active={!sprintMode}
                    className="ds-segmented-btn text-xs"
                  >
                    Completa · 6 dom.
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  {sprintMode ? 'Alta resa (~5 min): definizioni chiave e collegamenti essenziali.' : 'Sessione estesa (~15 min) su più sfaccettature.'}
                </p>
              </div>

              <div className="rounded-xl border border-line bg-surface/60 p-3 space-y-2">
                <p className="ds-eyebrow">Modalità risposta</p>
                <div className="ds-segmented w-full !grid grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDefaultVoice(true);
                      setAVoce(true);
                    }}
                    data-active={defaultVoice}
                    className="ds-segmented-btn text-xs"
                  >
                    A voce (rapido)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDefaultVoice(false);
                      setAVoce(false);
                    }}
                    data-active={!defaultVoice}
                    className="ds-segmented-btn text-xs"
                  >
                    Scritta + IA
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  {defaultVoice ? 'Rispondi ad alta voce e confronta subito i punti chiave.' : 'Scrivi la dimostrazione o la risposta e K.A.R.E.N. la corregge.'}
                </p>
              </div>
            </div>

            {sfide.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="ds-eyebrow">Argomenti selezionati ({selectedIds.length}/5)</p>
                  {sfide.length > 1 && <span className="text-[11px] text-slate-500">Puoi scegliere fino a 5 nodi</span>}
                </div>
                <div className="max-h-44 overflow-y-auto af-scroll rounded-xl border border-line bg-surface/50 divide-y divide-line">
                  {sfide.map((s) => {
                    const checked = selectedIds.includes(s.id);
                    const locked = sfide.length === 1;
                    return (
                      <label
                        key={s.id}
                        className={`flex items-center justify-between gap-2.5 px-3 py-2 text-xs transition-colors ${
                          locked ? 'cursor-default' : 'cursor-pointer hover:bg-white/[0.03]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={locked || (!checked && selectedIds.length >= 5)}
                            onChange={() => toggleTopic(s.id)}
                            className="rounded border-line bg-surface text-secondary focus:ring-secondary/40"
                          />
                          <span className={`truncate ${checked ? 'text-slate-100 font-medium' : 'text-slate-400'}`}>{s.nome}</span>
                        </span>
                        <span className="text-[11px] text-slate-500 shrink-0 ds-num">
                          {String(s.note || '').trim().length > 40 ? 'con appunti' : 'solo titolo'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
              <span className="text-[11px] text-slate-500">
                {!karen.userId && hasGeminiByokKey()
                  ? 'Motore locale: Gemini BYOK pronto'
                  : !karen.userId
                  ? 'Richiede Cloud o chiave Gemini BYOK in Impostazioni'
                  : 'Connesso a K.A.R.E.N. Cloud'}
              </span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={onClose} className={BTN_GHOST}>
                  Annulla
                </button>
                <button type="button" onClick={avviaInterrogazione} disabled={selectedIds.length === 0} className={BTN_PRIMARY}>
                  <Icon name="sparkles" className="w-4 h-4" />
                  Avvia interrogazione
                </button>
              </div>
            </div>
          </div>
        )}

        {fase === 'carico' && (
          <p className="text-sm text-slate-400 flex items-center gap-2 py-4">
            <Icon name="refresh" className="w-4 h-4 animate-spin" />
            K.A.R.E.N. prepara le domande dai tuoi appunti…
          </p>
        )}

        {fase === 'errore' && (
          <div className="space-y-3">
            <p className="text-sm text-primary">{errore}</p>
            <p className="text-xs text-slate-500">Serve una connessione al Cloud oppure una chiave Gemini BYOK gratuita configurata in Karen OS Settings.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setFase('setup')} className={BTN_GHOST}>
                Configura
              </button>
              <button type="button" onClick={onClose} className={BTN_GHOST}>
                Chiudi
              </button>
            </div>
          </div>
        )}

        {fase === 'domande' && d && (
          <>
            <div className="space-y-2">
              <div className="ds-progress !h-1.5">
                <span className="bg-secondary" style={{ width: `${Math.round(((i + 1) / domande.length) * 100)}%` }} />
              </div>
              <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
                <span className="ds-num">
                  Domanda {i + 1} di {domande.length}
                  {d.sfidaId && nomeDi.has(d.sfidaId) ? ` · ${nomeDi.get(d.sfidaId)}` : ''}
                </span>
                {d.tipo && <span className={BADGE.slate}>{d.tipo}</span>}
              </div>
            </div>
            {thin && i === 0 && <p className="text-xs text-accent">Poco materiale negli appunti di questi argomenti: le domande restano sui fondamenti.</p>}
            <div className="text-[17px] text-white leading-relaxed font-medium">
              <MathText text={d.domanda} />
            </div>

            {!v && !aVoce && (
              <div className="space-y-2.5">
                <textarea
                  value={risposta}
                  onChange={(e) => setRisposta(e.target.value)}
                  rows={6}
                  maxLength={4000}
                  className="ds-input !h-auto min-h-[140px] leading-relaxed"
                  placeholder="Rispondi come se fossi davanti al docente: definizioni, passaggi, collegamenti."
                />
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <button type="button" onClick={() => setAVoce(true)} className={`${BTN_GHOST} ${BTN_SM}`}>
                    <Icon name="speaker" className="w-3.5 h-3.5" />
                    Ho risposto a voce
                  </button>
                  <button type="button" onClick={valuta} disabled={!risposta.trim() || valuto} className={BTN_PRIMARY}>
                    <Icon name={valuto ? 'refresh' : 'sparkles'} className={`w-4 h-4 ${valuto ? 'animate-spin' : ''}`} />
                    {valuto ? 'Valuto…' : 'Valuta la risposta'}
                  </button>
                </div>
              </div>
            )}

            {!v && aVoce && (
              <div className="space-y-3">
                {errore && <p className="text-xs text-accent">{errore}</p>}
                {Array.isArray(d.punti_chiave) && d.punti_chiave.length > 0 && (
                  <div className="ds-well p-3.5">
                    <p className="ds-eyebrow mb-1.5">Punti chiave attesi</p>
                    <ul className="list-disc pl-5 space-y-1 text-sm text-slate-300">
                      {d.punti_chiave.map((p, k) => (
                        <li key={`${k}-${p}`}>
                          <MathText text={p} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-slate-400">Com’è andata?</span>
                  <button type="button" onClick={() => segna('SAPEVO')} className={`${BTN_SECONDARY} ${BTN_SM}`}>
                    Sapevo
                  </button>
                  <button type="button" onClick={() => segna('PARZIALE')} className={`${BTN_GHOST} ${BTN_SM}`}>
                    A metà
                  </button>
                  <button type="button" onClick={() => segna('NO')} className={`${BTN_GHOST} ${BTN_SM}`}>
                    Da rivedere
                  </button>
                </div>
              </div>
            )}

            {v && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className={(ESITO[v.esito] || ESITO.NO).cls}>{(ESITO[v.esito] || ESITO.NO).label}</span>
                  {Number.isFinite(v.punteggio) && <span className="text-xs text-slate-500 ds-num">{v.punteggio}/10</span>}
                </div>
                {v.feedback && <p className="text-sm text-slate-300 leading-relaxed">{v.feedback}</p>}
                {!v.autovalutata && risposta.trim() && (
                  <p className="text-xs text-slate-500 leading-relaxed line-clamp-4">
                    <span className="text-slate-400 font-medium">La tua risposta: </span>
                    {risposta.trim()}
                  </p>
                )}
                {Array.isArray(v.punti_coperti) && v.punti_coperti.length > 0 && (
                  <p className="text-sm text-slate-300 leading-relaxed">
                    <span className="text-emerald-300 font-medium">Hai coperto: </span>
                    {v.punti_coperti.join(' · ')}
                  </p>
                )}
                {Array.isArray(v.punti_mancanti) && v.punti_mancanti.length > 0 && (
                  <div className="ds-well p-3.5">
                    <p className="ds-eyebrow mb-1.5">Da aggiungere</p>
                    <ul className="list-disc pl-5 space-y-1 text-sm text-slate-300">
                      {v.punti_mancanti.map((p, k) => (
                        <li key={`${k}-${p}`}>{p}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="flex justify-end">
                  <button type="button" onClick={avanti} className={BTN_PRIMARY}>
                    {i + 1 < domande.length ? 'Prossima domanda' : 'Fine interrogazione'}
                    <Icon name="arrowRight" className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {fase === 'fine' && (
          <div className="space-y-4">
            <p className="text-sm text-slate-300">
              {complete} {complete === 1 ? 'risposta completa' : 'risposte complete'} su {domande.length}.
            </p>
            {perArgomento.size > 0 && (
              <ul className="space-y-1.5">
                {[...perArgomento.entries()].map(([id, x]) => (
                  <li key={id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-slate-200 truncate">{nomeDi.get(id)}</span>
                    <span className="text-xs text-slate-500 ds-num shrink-0">
                      {x.sapevo} {x.sapevo === 1 ? 'saputa' : 'sapute'} · {x.parziale} a metà · {x.no} da rivedere
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={onClose} className={BTN_GHOST}>
                Chiudi
              </button>
              <button type="button" onClick={registra} disabled={registrato || perArgomento.size === 0} className={BTN_PRIMARY}>
                <Icon name="check" className="w-4 h-4" />
                {registrato ? 'Registrato' : 'Registra l’esito'}
              </button>
            </div>
            <p className="text-xs text-slate-500">Sugli argomenti già completati l’esito vale come ripasso: lo Spider-Sense ricalcola quando ripresentarteli.</p>
          </div>
        )}
      </div>
    </Modal>
  );
}
