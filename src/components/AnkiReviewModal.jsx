import React, { useEffect, useState, useCallback, useRef } from 'react';
import Modal from './Modal.jsx';
import { Icon } from './Icons.jsx';
import { sanitizeAnkiCardHtml } from '../utils/ankiBridge.js';
import {
  openAnkiDeckReview,
  showAnkiCardAnswer,
  answerAnkiCard,
  hydrateAnkiCardMedia
} from '../services/ankiClient.js';
import { BADGE, BTN_GHOST, BTN_PRIMARY, BTN_SM } from '../utils/designSystem.js';

let cachedKatex = null;
async function ensureKatex() {
  if (cachedKatex) return cachedKatex;
  const [mod] = await Promise.all([import('katex'), import('katex/dist/katex.min.css')]);
  cachedKatex = mod.default || mod;
  return cachedKatex;
}

function renderInlineMath(html, katex) {
  if (!katex || !html) return html || '';
  const replace = (src, re, displayMode) =>
    src.replace(re, (_, expr) => {
      try {
        return katex.renderToString(expr.trim(), { displayMode, throwOnError: false, strict: false });
      } catch {
        return expr;
      }
    });
  let out = replace(html, /\\\[([\s\S]+?)\\\]/g, true);
  out = replace(out, /\$\$([\s\S]+?)\$\$/g, true);
  out = replace(out, /\\\(([\s\S]+?)\\\)/g, false);
  return out;
}

const EASE_BUTTONS = [
  { ease: 1, label: 'Ripeti', key: '1', cls: 'border-primary/50 bg-primary/10 text-primary hover:bg-primary/20' },
  { ease: 2, label: 'Difficile', key: '2', cls: 'border-af-attack/50 bg-af-attack/10 text-af-attack hover:bg-af-attack/20' },
  { ease: 3, label: 'Bene', key: '3', cls: 'border-emerald-400/50 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20' },
  { ease: 4, label: 'Facile', key: '4', cls: 'border-secondary/50 bg-secondary/10 text-secondary hover:bg-secondary/20' }
];

export default function AnkiReviewModal({ open, onClose, deckName, ankiconnectUrl, sfidaNome, onSessionClosed }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [card, setCard] = useState(null);
  const [questionHtml, setQuestionHtml] = useState('');
  const [answerHtml, setAnswerHtml] = useState('');
  const [showAnswer, setShowAnswer] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [done, setDone] = useState(false);
  const busyRef = useRef(false);

  const loadCardHtml = useCallback(
    async (rawCard) => {
      if (!rawCard) {
        setCard(null);
        setDone(true);
        return;
      }
      setDone(false);
      setCard(rawCard);
      setShowAnswer(false);
      const qClean = sanitizeAnkiCardHtml(rawCard.question || '');
      const aClean = sanitizeAnkiCardHtml(rawCard.answer || '');
      const [qHydr, aHydr, katex] = await Promise.all([
        hydrateAnkiCardMedia(ankiconnectUrl, qClean),
        hydrateAnkiCardMedia(ankiconnectUrl, aClean),
        ensureKatex().catch(() => null)
      ]);
      setQuestionHtml(renderInlineMath(qHydr, katex));
      setAnswerHtml(renderInlineMath(aHydr, katex));
    },
    [ankiconnectUrl]
  );

  useEffect(() => {
    if (!open || !deckName) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setReviewedCount(0);
    setElapsedSec(0);
    setDone(false);
    setShowAnswer(false);
    openAnkiDeckReview(ankiconnectUrl, deckName)
      .then((c) => {
        if (!cancelled) return loadCardHtml(c);
        return null;
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Impossibile aprire il mazzo su AnkiConnect.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [open, deckName, ankiconnectUrl, loadCardHtml]);

  const handleShowAnswer = useCallback(async () => {
    if (!card || showAnswer || busyRef.current) return;
    busyRef.current = true;
    try {
      await showAnkiCardAnswer(ankiconnectUrl);
      setShowAnswer(true);
    } catch (err) {
      setError(err?.message || 'Errore nel mostrare la risposta.');
    } finally {
      busyRef.current = false;
    }
  }, [ankiconnectUrl, card, showAnswer]);

  const handleAnswer = useCallback(
    async (ease) => {
      if (!card || !showAnswer || busyRef.current) return;
      busyRef.current = true;
      setLoading(true);
      try {
        const nextCard = await answerAnkiCard(ankiconnectUrl, ease);
        setReviewedCount((c) => c + 1);
        await loadCardHtml(nextCard);
      } catch (err) {
        setError(err?.message || 'Errore nel registrare la risposta su Anki.');
      } finally {
        setLoading(false);
        busyRef.current = false;
      }
    },
    [ankiconnectUrl, card, showAnswer, loadCardHtml]
  );

  useEffect(() => {
    if (!open || done) return undefined;
    const onKey = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (!showAnswer && (e.code === 'Space' || e.key === 'Enter')) {
        e.preventDefault();
        handleShowAnswer();
      } else if (showAnswer && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleAnswer(Number(e.key));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, done, showAnswer, handleShowAnswer, handleAnswer]);

  const handleClose = () => {
    onClose();
    if (onSessionClosed) onSessionClosed();
  };

  const mins = Math.floor(elapsedSec / 60);
  const secs = String(elapsedSec % 60).padStart(2, '0');
  const nextReviews = Array.isArray(card?.nextReviews) ? card.nextReviews : [];
  const shortDeck = deckName ? deckName.split('::').slice(-2).join(' · ') : '';

  return (
    <Modal open={open} onClose={handleClose} title={sfidaNome ? `Anki · ${sfidaNome}` : 'Studio Anki FSRS'} maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={BADGE.blue}>
              <Icon name="layers" className="w-3 h-3" />
              {shortDeck}
            </span>
            <span className="text-xs text-slate-400 ds-num">{reviewedCount} riviste</span>
          </div>
          <span className="text-xs text-slate-400 ds-num flex items-center gap-1">
            <Icon name="clock" className="w-3.5 h-3.5" />
            {mins}:{secs}
          </span>
        </div>

        {error && (
          <div className="rounded-lg border border-primary/40 bg-primary/10 px-4 py-3 text-xs text-slate-200 space-y-1">
            <p className="font-semibold text-primary">Connessione AnkiConnect non riuscita</p>
            <p>{error}</p>
            <p className="text-slate-400">Assicurati che Anki Desktop sia aperto sul PC con l'add-on AnkiConnect (2055492159) attivo.</p>
          </div>
        )}

        {done ? (
          <div className="ds-well p-6 text-center space-y-3">
            <p className="text-base font-semibold text-emerald-300">Mazzo completato per ora</p>
            <p className="text-xs text-slate-400">
              Hai rivisto <strong className="text-white ds-num">{reviewedCount}</strong> carte in{' '}
              <strong className="text-white ds-num">{mins}:{secs}</strong>. Chiudendo questa finestra i minuti e gli XP vengono accreditati subito su ArachnoForge.
            </p>
            <button type="button" onClick={handleClose} className={BTN_PRIMARY}>
              Chiudi e sincronizza XP
            </button>
          </div>
        ) : card ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-surface p-5 min-h-[160px] text-sm text-slate-100 leading-relaxed overflow-x-auto af-scroll">
              <div
                className="anki-card-body [&_img]:max-h-72 [&_img]:rounded-lg [&_img]:my-2"
                // Sanitizzato con sanitizeAnkiCardHtml + media hydrateAnkiCardMedia + KaTeX
                dangerouslySetInnerHTML={{ __html: showAnswer ? answerHtml : questionHtml }}
              />
            </div>

            {!showAnswer ? (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-500">Scorciatoia: Spazio o Invio</span>
                <button type="button" onClick={handleShowAnswer} disabled={loading} className={BTN_PRIMARY}>
                  Mostra risposta
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {EASE_BUTTONS.map((btn, idx) => (
                  <button
                    key={btn.ease}
                    type="button"
                    disabled={loading}
                    onClick={() => handleAnswer(btn.ease)}
                    className={`rounded-lg border px-3 py-2.5 text-center transition-colors ${btn.cls}`}
                  >
                    <span className="block text-xs font-semibold">{btn.label}</span>
                    <span className="block text-[10px] opacity-75 ds-num mt-0.5">
                      {nextReviews[idx] || `[${btn.key}]`}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : loading ? (
          <div className="ds-well p-8 text-center text-xs text-slate-400">Caricamento carta da Anki Desktop…</div>
        ) : null}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
          <span className="text-[11px] text-slate-500">FSRS calcolato direttamente da Anki</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleClose} className={`${BTN_GHOST} ${BTN_SM}`}>
              Chiudi e sincronizza
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
