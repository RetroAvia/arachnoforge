import React, { useEffect, useMemo, useState } from 'react';
import { tokenizeMath } from '../utils/mathTokenizer.js';

let cachedKatex = null;
let katexLoadPromise = null;

function loadKatex() {
  if (cachedKatex) return Promise.resolve(cachedKatex);
  if (!katexLoadPromise) {
    katexLoadPromise = Promise.all([
      import('katex'),
      import('katex/dist/katex.min.css')
    ])
      .then(([mod]) => {
        cachedKatex = mod.default || mod;
        return cachedKatex;
      })
      .catch((err) => {
        katexLoadPromise = null;
        throw err;
      });
  }
  return katexLoadPromise;
}

function MathSpan({ expr, display, hiddenDefault }) {
  const [revealed, setRevealed] = useState(false);
  const [katexLib, setKatexLib] = useState(() => cachedKatex);

  useEffect(() => {
    setRevealed(false);
  }, [hiddenDefault]);

  useEffect(() => {
    if (katexLib) return undefined;
    let cancelled = false;
    loadKatex()
      .then((lib) => {
        if (!cancelled) setKatexLib(lib);
      })
      .catch(() => {
        /* fallback al blocco monospace sotto */
      });
    return () => {
      cancelled = true;
    };
  }, [katexLib]);

  const html = useMemo(() => {
    if (!katexLib) return null;
    try {
      return katexLib.renderToString(expr, { displayMode: !!display, throwOnError: false, strict: false });
    } catch {
      return null;
    }
  }, [katexLib, expr, display]);

  if (hiddenDefault && !revealed) {
    return (
      <button
        type="button"
        onClick={() => setRevealed(true)}
        className={`inline-flex items-center gap-1 rounded-md border border-secondary/35 bg-secondary/10 px-2 py-0.5 text-[11px] font-medium text-secondary hover:bg-secondary/20 transition-colors align-middle ${
          display ? 'my-1.5 block' : 'mx-0.5'
        }`}
        title="Tocca per svelare la formula"
      >
        Formula · svela
      </button>
    );
  }

  if (!html) {
    return <code className="font-mono text-secondary">{expr}</code>;
  }

  return (
    <span
      onClick={hiddenDefault ? () => setRevealed(false) : undefined}
      className={`${display ? 'block my-1.5 overflow-x-auto af-scroll py-0.5' : 'inline align-baseline'} ${
        hiddenDefault ? 'cursor-pointer rounded px-1 hover:bg-secondary/10 transition-colors' : ''
      }`}
      title={hiddenDefault ? 'Tocca per nascondere di nuovo' : undefined}
      // L'HTML arriva esclusivamente da `katex.renderToString`; il testo libero resta fuori come nodo React.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/**
 * V46/V47 — Renderizza testo normale misto a formule KaTeX (`$...$` / `$$...$$`),
 * caricando KaTeX + CSS + font in modo pigro solo quando esiste almeno una formula.
 */
export default function MathText({ text, hideFormulas = false, className = '' }) {
  const tokens = useMemo(() => tokenizeMath(text), [text]);
  if (!text) return null;
  return (
    <span className={className}>
      {tokens.map((tok, i) =>
        tok.type === 'text' ? (
          <React.Fragment key={i}>{tok.value}</React.Fragment>
        ) : (
          <MathSpan key={`${i}-${tok.value.slice(0, 12)}`} expr={tok.value} display={tok.display} hiddenDefault={hideFormulas} />
        )
      )}
    </span>
  );
}
