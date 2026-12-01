import React, { useMemo, useState } from 'react';
import { Icon } from '../../components/Icons.jsx';
import MathText from '../../components/MathText.jsx';
import { parseNoteSections } from '../../utils/aiNotes.js';

const COLLAPSE_THRESHOLD = 1350;

function QaFlashRow({ line, hideFormulas }) {
  const [open, setOpen] = useState(false);
  const m = line.replace(/^[\s\-*•\d.)]+/, '').trim().match(/^(.{4,}?)\s*(?:→|->)\s*(.+)$/);
  if (!m) {
    return (
      <p className="text-[13px] text-slate-200 leading-relaxed">
        <MathText text={line} hideFormulas={hideFormulas} />
      </p>
    );
  }
  return (
    <div className="rounded-lg border border-line bg-panel/60 px-3 py-2">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] text-slate-100 leading-snug">
          <MathText text={m[1].trim()} hideFormulas={hideFormulas} />
        </p>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="text-[11px] font-semibold text-secondary hover:text-white shrink-0 transition-colors min-h-[28px] px-1"
        >
          {open ? 'Nascondi' : 'Risposta'}
        </button>
      </div>
      {open && (
        <p className="mt-1.5 pt-1.5 border-t border-line text-xs text-emerald-300 leading-relaxed">
          <MathText text={m[2].trim()} hideFormulas={false} />
        </p>
      )}
    </div>
  );
}

/**
 * V46 — Visualizzatore strutturato "NoteViewer 2.0":
 * renderizza formule matematiche KaTeX (`$...$` / `$$...$$`), separa Formulario,
 * Trappole d'esame e Domande flash cliccabili, e include la modalità
 * "Copri formule" per richiamo attivo immediato.
 */
export default function NoteViewer({ note, compactHeader = false }) {
  const [expanded, setExpanded] = useState(false);
  const [hideFormulas, setHideFormulas] = useState(false);
  const sections = useMemo(() => parseNoteSections(note), [note]);
  const hasMath = useMemo(() => /\$\$?[^$\n]+\$\$?/.test(String(note || '')), [note]);
  const hasFormulaSection = sections.some((s) => s.kind === 'formula');

  if (!note || sections.length === 0) return null;

  const isLong = note.length > COLLAPSE_THRESHOLD;
  const shown = isLong && !expanded ? sections.slice(0, 3) : sections;
  const hiddenCount = sections.length - shown.length;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {!compactHeader ? (
          <p className="ds-eyebrow flex items-center gap-1.5">
            <Icon name="note" className="w-3.5 h-3.5 text-secondary" />
            Appunti
          </p>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2 flex-wrap">
          {(hasMath || hasFormulaSection) && (
            <button
              type="button"
              onClick={() => setHideFormulas((v) => !v)}
              aria-pressed={hideFormulas}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                hideFormulas
                  ? 'border-secondary/50 bg-secondary/15 text-secondary'
                  : 'border-line text-slate-400 hover:text-slate-100 hover:border-line-strong'
              }`}
              title="Nasconde formule/equazioni per ripassarle a mente"
            >
              <Icon name={hideFormulas ? 'eyeOff' : 'eye'} className="w-3.5 h-3.5" />
              {hideFormulas ? 'Mostra formule' : 'Copri formule'}
            </button>
          )}
          {isLong && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="text-[11px] font-semibold text-secondary hover:text-white transition-colors"
            >
              {expanded ? 'Comprimi vista' : `Mostra tutte (${sections.length})`}
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3 divide-y divide-line">
        {shown.map((sec, idx) => {
          const pad = idx > 0 ? 'pt-3' : '';
          if (sec.kind === 'formula') {
            return (
              <div key={`${sec.title}-${idx}`} className={pad}>
                <div className="rounded-lg border border-secondary/25 bg-secondary/[0.04] p-3 space-y-1.5">
                  {sec.title && <p className="text-[11px] font-semibold uppercase tracking-wider text-secondary">{sec.title}</p>}
                  {hideFormulas && !hasMath ? (
                    <div className="text-xs text-slate-400 italic">
                      Sezione formule nascosta — clicca “Mostra formule” in alto per verificare.
                    </div>
                  ) : (
                    <div className="text-[13px] text-slate-100 whitespace-pre-wrap break-words leading-relaxed">
                      <MathText text={sec.body} hideFormulas={hideFormulas} />
                    </div>
                  )}
                </div>
              </div>
            );
          }
          if (sec.kind === 'warning') {
            return (
              <div key={`${sec.title}-${idx}`} className={pad}>
                <div className="border-l-2 border-accent pl-3 py-0.5 space-y-1">
                  {sec.title && <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">{sec.title}</p>}
                  <p className="text-[13px] text-slate-200 whitespace-pre-wrap leading-relaxed">
                    <MathText text={sec.body} hideFormulas={hideFormulas} />
                  </p>
                </div>
              </div>
            );
          }
          if (sec.kind === 'qa') {
            const lines = sec.body.split('\n').map((l) => l.trim()).filter(Boolean);
            return (
              <div key={`${sec.title}-${idx}`} className={`${pad} space-y-1.5`}>
                {sec.title && <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">{sec.title}</p>}
                <div className="space-y-1.5">
                  {lines.map((line, i) => (
                    <QaFlashRow key={`${i}-${line.slice(0, 12)}`} line={line} hideFormulas={hideFormulas} />
                  ))}
                </div>
              </div>
            );
          }
          return (
            <div key={`${sec.title}-${idx}`} className={`${pad} space-y-1`}>
              {sec.title && <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{sec.title}</p>}
              <p className="text-[13px] text-slate-200 whitespace-pre-wrap leading-relaxed">
                <MathText text={sec.body} hideFormulas={hideFormulas} />
              </p>
            </div>
          );
        })}
      </div>

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="w-full py-2 rounded-lg border border-line bg-panel/50 text-xs font-medium text-slate-300 hover:text-white hover:border-line-strong transition-colors"
        >
          Espandi altre {hiddenCount} {hiddenCount === 1 ? 'sezione' : 'sezioni'}
        </button>
      )}
    </div>
  );
}
