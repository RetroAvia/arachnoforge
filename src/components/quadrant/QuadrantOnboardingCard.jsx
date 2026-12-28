import React, { memo } from 'react';
import { Icon } from '../Icons.jsx';

/**
 * Stato vuoto iniziale del Web-Matrix (zero materie ancora create).
 */
function QuadrantOnboardingCard({ onAddMateria }) {
  return (
    <section className="ds-card-hero p-6 sm:p-10 text-center space-y-6" aria-label="Inizia con il Web-Matrix">
      <div className="max-w-xl mx-auto space-y-2.5">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[rgb(var(--af-attack-rgb)/0.12)] border border-[rgb(var(--af-attack-rgb)/0.28)] flex items-center justify-center text-primary">
          <Icon name="web" className="w-7 h-7" />
        </div>
        <h2 className="text-2xl font-bold text-white tracking-tight">Costruisci il tuo Web-Matrix</h2>
        <p className="text-sm sm:text-[15px] text-slate-400 leading-relaxed">
          Aggiungi la prima materia dal piano di studi per attivare l’albero degli argomenti, le scadenze intelligenti e i ripassi FSRS di Spider-Sense.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 max-w-3xl mx-auto text-left">
        <div className="ds-bento-tile space-y-1">
          <p className="ds-eyebrow text-primary">01 · Materia</p>
          <p className="text-sm font-semibold text-white">Scegli il corso</p>
          <p className="text-xs text-slate-400 leading-relaxed">Seleziona dal piano di studi o crea una materia libera con CFU e appelli.</p>
        </div>
        <div className="ds-bento-tile space-y-1">
          <p className="ds-eyebrow text-secondary">02 · Argomenti</p>
          <p className="text-sm font-semibold text-white">Mappa il programma</p>
          <p className="text-xs text-slate-400 leading-relaxed">Aggiungi capitoli e sotto-nodi oppure importa l’indice con AI Index Matrix.</p>
        </div>
        <div className="ds-bento-tile space-y-1">
          <p className="ds-eyebrow text-accent">03 · Piano &amp; FSRS</p>
          <p className="text-sm font-semibold text-white">Studia in automatico</p>
          <p className="text-xs text-slate-400 leading-relaxed">Karen ordina le priorità e programma i ripassi prima che la memoria cali.</p>
        </div>
      </div>
      <div className="pt-1">
        <button type="button" onClick={onAddMateria} className="ds-btn ds-btn-primary ds-btn-lg">
          <Icon name="plus" className="w-4 h-4" />
          Aggiungi la prima materia
        </button>
      </div>
    </section>
  );
}

export default memo(QuadrantOnboardingCard);
