import React, { useMemo, useState } from 'react';
import Drawer from './Drawer.jsx';
import { Icon } from './Icons.jsx';
import MathText from './MathText.jsx';
import { DEFAULT_AEROSPACE_FORMULAS, FORMULARY_CATEGORIES } from '../data/aerospaceFormulary.js';
import { useArachnoForge } from '../context/ArachnoForgeContext.jsx';
import { INPUT, LABEL, BTN_PRIMARY, BTN_GHOST, BADGE } from '../utils/designSystem.js';

/**
 * V56 — Formulario Rapido Aerospaziale (KaTeX) richiamabile da ovunque
 * (Sidebar, Web-Matrix, Boss Fight, Ctrl+K). Compatibile Dark Suit e Paper Lab.
 */
export default function FormularyDrawer({ open, onClose }) {
  const { state, actions, pushToast } = useArachnoForge();
  const [category, setCategory] = useState('Tutte');
  const [query, setQuery] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newLatex, setNewLatex] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCat, setNewCat] = useState('Personalizzate');

  const customFormulas = useMemo(
    () => (Array.isArray(state?.customFormulas) ? state.customFormulas : []),
    [state?.customFormulas]
  );

  const allFormulas = useMemo(
    () => [...customFormulas, ...DEFAULT_AEROSPACE_FORMULAS],
    [customFormulas]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allFormulas.filter((f) => {
      if (category !== 'Tutte' && f.category !== category) return false;
      if (q) {
        const hay = `${f.title} ${f.category} ${f.description || ''} ${f.variables || ''} ${f.latex}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allFormulas, category, query]);

  const handleCopy = async (latex, title) => {
    try {
      await navigator.clipboard.writeText(latex);
      pushToast(`LaTeX copiato: ${title}`, 'success');
    } catch {
      pushToast('Impossibile copiare negli appunti', 'error');
    }
  };

  const handleAdd = (e) => {
    e.preventDefault();
    if (!newTitle.trim() || !newLatex.trim()) return;
    actions.addCustomFormula({
      id: `cf-${Date.now().toString(36)}`,
      category: newCat,
      title: newTitle.trim(),
      latex: newLatex.trim(),
      description: newDesc.trim(),
      variables: '',
      custom: true,
    });
    setNewTitle('');
    setNewLatex('');
    setNewDesc('');
    setShowAdd(false);
    pushToast('Formula salvata nel Formulario', 'success');
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Formulario Aerospaziale (KaTeX)"
      subtitle={`${filtered.length} formule pronte · ricerca e aggiunta rapida`}
      width="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca formula (es. Breguet, Bredt, Eulero…)"
            className={`${INPUT} flex-1 min-w-[200px]`}
          />
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className={`${BTN_PRIMARY} !py-2 !px-3 !text-xs`}
          >
            <Icon name="plus" className="w-3.5 h-3.5" />
            Nuova
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FORMULARY_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                category === cat
                  ? 'border-secondary/60 bg-secondary/15 text-secondary'
                  : 'border-line bg-surface/60 text-slate-400 hover:border-line-strong hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {showAdd && (
          <form onSubmit={handleAdd} className="rounded-xl border border-secondary/35 bg-surface/70 p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className={LABEL} htmlFor="cf-title">Titolo</label>
                <input id="cf-title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Es. Numero di Reynolds" className={INPUT} />
              </div>
              <div>
                <label className={LABEL} htmlFor="cf-cat">Categoria</label>
                <select id="cf-cat" value={newCat} onChange={(e) => setNewCat(e.target.value)} className={INPUT}>
                  {FORMULARY_CATEGORIES.filter((c) => c !== 'Tutte').map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className={LABEL} htmlFor="cf-latex">Equazione LaTeX</label>
              <input id="cf-latex" value={newLatex} onChange={(e) => setNewLatex(e.target.value)} placeholder="Re = \\frac{\\rho V L}{\\mu}" className={`${INPUT} font-mono text-xs`} />
            </div>
            {newLatex.trim() && (
              <div className="rounded-lg border border-line bg-background/60 p-3 text-center text-slate-100 overflow-x-auto">
                <MathText text={`$$${newLatex}$$`} />
              </div>
            )}
            <div>
              <label className={LABEL} htmlFor="cf-desc">Nota / Descrizione</label>
              <input id="cf-desc" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="Facoltativo" className={INPUT} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className={BTN_GHOST}>Annulla</button>
              <button type="submit" className={BTN_PRIMARY}>Salva formula</button>
            </div>
          </form>
        )}

        <div className="space-y-3">
          {filtered.map((f) => (
            <article key={f.id} className="rounded-xl border border-line bg-surface/65 p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-semibold text-white">{f.title}</h3>
                    <span className={BADGE.slate}>{f.category}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy(f.latex, f.title)}
                    className="ds-icon-btn"
                    title="Copia codice LaTeX"
                    aria-label="Copia codice LaTeX"
                  >
                    <Icon name="copy" className="w-3.5 h-3.5" />
                  </button>
                  {f.custom && (
                    <button
                      type="button"
                      onClick={() => actions.deleteCustomFormula(f.id)}
                      className="ds-icon-btn hover:!text-primary"
                      title="Elimina formula personalizzata"
                      aria-label="Elimina formula"
                    >
                      <Icon name="trash" className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="rounded-lg border border-line bg-background/60 px-3 py-3 text-center text-slate-100 overflow-x-auto">
                <MathText text={`$$${f.latex}$$`} />
              </div>
              {f.description && <p className="text-xs text-slate-300 leading-relaxed">{f.description}</p>}
              {f.variables && <p className="text-[11px] text-slate-500 font-mono">{f.variables}</p>}
            </article>
          ))}
        </div>
      </div>
    </Drawer>
  );
}
