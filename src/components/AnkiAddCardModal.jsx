import React, { useEffect, useMemo, useState } from 'react';
import Modal from './Modal.jsx';
import Dropdown from './Dropdown.jsx';
import MathText from './MathText.jsx';
import { Icon } from './Icons.jsx';
import { addAnkiNote } from '../services/ankiClient.js';
import { BADGE, BTN_GHOST, BTN_PRIMARY, BTN_SECONDARY, BTN_SM, INPUT, LABEL } from '../utils/designSystem.js';

function slugTag(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

export default function AnkiAddCardModal({
  open,
  onClose,
  defaultDeckName = '',
  availableDecks = [],
  defaultFront = '',
  defaultBack = '',
  sfidaNome = '',
  materiaNome = '',
  ankiconnectUrl,
  isLive = false,
  onCreated = null,
  pushToast = null
}) {
  const [deckName, setDeckName] = useState(defaultDeckName || '');
  const [front, setFront] = useState(defaultFront || '');
  const [back, setBack] = useState(defaultBack || '');
  const [tagsText, setTagsText] = useState('');
  const [saving, setSaving] = useState(false);
  const [createdCount, setCreatedCount] = useState(0);
  const [error, setError] = useState(null);

  const deckOptions = useMemo(() => {
    const uniq = Array.from(new Set([defaultDeckName, ...(Array.isArray(availableDecks) ? availableDecks : [])].filter(Boolean)));
    return uniq.map((d) => ({ value: d, label: d.split('::').slice(-2).join(' · ') }));
  }, [defaultDeckName, availableDecks]);

  useEffect(() => {
    if (!open) return;
    setDeckName(defaultDeckName || availableDecks[0] || '');
    setFront(defaultFront || '');
    setBack(defaultBack || '');
    const mTag = slugTag(materiaNome);
    setTagsText(['arachnoforge', mTag].filter(Boolean).join(' '));
    setCreatedCount(0);
    setError(null);
    setSaving(false);
  }, [open, defaultDeckName, availableDecks, defaultFront, defaultBack, materiaNome]);

  const hasMath = front.includes('$') || back.includes('$') || front.includes('\\(') || back.includes('\\(');

  const handleCopyFallback = async () => {
    const txt = `FRONTE:\n${front.trim()}\n\nRETRO:\n${back.trim()}`;
    try {
      await navigator.clipboard.writeText(txt);
      pushToast?.('Fronte/Retro copiati negli appunti.', 'success');
    } catch {
      pushToast?.('Copia non riuscita.', 'danger');
    }
  };

  const submitCard = async (keepOpen) => {
    if (!isLive) {
      setError('Apri Anki Desktop con AnkiConnect (2055492159) per inviare la carta in diretta.');
      return;
    }
    const cleanFront = front.trim();
    const cleanBack = back.trim();
    if (!deckName || !cleanFront || !cleanBack) {
      setError('Seleziona un mazzo e compila sia Fronte sia Retro.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const tags = tagsText
        .split(/[,\s]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      await addAnkiNote(ankiconnectUrl, {
        deckName,
        front: cleanFront,
        back: cleanBack,
        tags: tags.length > 0 ? tags : ['arachnoforge']
      });
      setCreatedCount((c) => c + 1);
      pushToast?.('Carta aggiunta su Anki Desktop.', 'success');
      onCreated?.();
      if (keepOpen) {
        setFront('');
        setBack('');
      } else {
        onClose();
      }
    } catch (err) {
      setError(err?.message || 'Errore durante la creazione della carta su Anki.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={sfidaNome ? `Nuova carta Anki · ${sfidaNome}` : 'Nuova carta Anki'}
      maxWidth="max-w-xl"
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submitCard(false);
        }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            {isLive ? <span className={BADGE.green}>AnkiConnect Live</span> : <span className={BADGE.slate}>Offline</span>}
            {createdCount > 0 && <span className={BADGE.blue}>{createdCount} create</span>}
          </div>
          <span className="text-[11px] text-slate-500">Supporta formule LaTeX $...$ e $$...$$</span>
        </div>

        {!isLive && (
          <div className="rounded-lg border border-accent/35 bg-accent/10 px-3.5 py-2.5 text-xs text-slate-200 space-y-1.5">
            <p className="font-semibold text-accent">Anki Desktop non rilevato</p>
            <p className="text-slate-300">
              Puoi preparare qui Fronte/Retro e copiarli, oppure aprire Anki Desktop (add-on 2055492159) per inviarla con un click.
            </p>
          </div>
        )}

        <div>
          <label className={LABEL}>Mazzo di destinazione</label>
          <Dropdown
            value={deckName}
            onChange={setDeckName}
            options={deckOptions}
            placeholder="Scegli un mazzo Anki"
            ariaLabel="Mazzo Anki di destinazione"
            disabled={saving || deckOptions.length === 0}
          />
        </div>

        <div>
          <label className={LABEL} htmlFor="anki-add-front">
            Fronte (domanda / teorema / trappola)
          </label>
          <textarea
            id="anki-add-front"
            rows={3}
            value={front}
            onChange={(e) => setFront(e.target.value)}
            placeholder="Es. Quali ipotesi servono per il teorema di Weierstrass?"
            className={`${INPUT} resize-y text-sm`}
            disabled={saving}
          />
        </div>

        <div>
          <label className={LABEL} htmlFor="anki-add-back">
            Retro (risposta / formula / nota errore)
          </label>
          <textarea
            id="anki-add-back"
            rows={4}
            value={back}
            onChange={(e) => setBack(e.target.value)}
            placeholder="Es. Funzione $f:[a,b]\to\mathbb{R}$ continua su un intervallo chiuso e limitato..."
            className={`${INPUT} resize-y text-sm`}
            disabled={saving}
          />
        </div>

        {hasMath && (front.trim() || back.trim()) && (
          <div className="ds-well p-3 space-y-1.5 text-xs">
            <p className="ds-eyebrow">Anteprima formule</p>
            {front.trim() && (
              <p className="text-slate-200">
                <strong className="text-slate-400">F:</strong> <MathText text={front} />
              </p>
            )}
            {back.trim() && (
              <p className="text-slate-200">
                <strong className="text-slate-400">R:</strong> <MathText text={back} />
              </p>
            )}
          </div>
        )}

        <div>
          <label className={LABEL} htmlFor="anki-add-tags">
            Tag (separati da spazio)
          </label>
          <input
            id="anki-add-tags"
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            className={`${INPUT} text-xs font-mono`}
            placeholder="arachnoforge analisi_1"
            disabled={saving}
          />
        </div>

        {error && (
          <p className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-primary">{error}</p>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-line flex-wrap">
          <button type="button" onClick={handleCopyFallback} className={`${BTN_GHOST} ${BTN_SM}`}>
            <Icon name="copy" className="w-3.5 h-3.5" />
            Copia Fronte/Retro
          </button>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={saving || !isLive || !deckName || !front.trim() || !back.trim()}
              onClick={() => submitCard(true)}
              className={`${BTN_SECONDARY} ${BTN_SM}`}
            >
              Invia e crea un’altra
            </button>
            <button
              type="submit"
              disabled={saving || !isLive || !deckName || !front.trim() || !back.trim()}
              className={`${BTN_PRIMARY} ${BTN_SM}`}
            >
              <Icon name="plus" className="w-3.5 h-3.5" />
              {saving ? 'Invio…' : 'Invia ad Anki'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
