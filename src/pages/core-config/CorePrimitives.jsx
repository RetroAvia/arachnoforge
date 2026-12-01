import React from 'react';
import { CARD_NOPAD } from '../../utils/designSystem.js';

/** Interruttore (role="switch") nello stile dell'app. */
export function Switch({ checked, onChange, ariaLabel, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onChange}
      disabled={disabled}
      className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary/60 disabled:opacity-40"
    >
      <span className="ds-switch" data-on={checked ? 'true' : 'false'} />
    </button>
  );
}

/** Riga di impostazione: titolo e spiegazione a sinistra, controllo a destra. */
export function SettingRow({ title, description, children, note }) {
  return (
    <div className="flex items-start justify-between gap-6 px-5 py-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-100">{title}</p>
        {description && <p className="text-[13px] text-slate-400 mt-0.5 leading-relaxed">{description}</p>}
        {note}
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </div>
  );
}

/** Sezione della pagina impostazioni, ancorabile dall'indice. */
export function Section({ id, title, subtitle, children, tone }) {
  return (
    <section id={id} className="scroll-mt-6 space-y-3" aria-labelledby={`${id}-title`}>
      <div>
        <h2 id={`${id}-title`} className={`ds-h2 ${tone || ''}`}>
          {title}
        </h2>
        {subtitle && <p className="text-[13px] text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

export function Panel({ children, className = '' }) {
  return <div className={`${CARD_NOPAD} divide-y divide-white/[0.06] ${className}`}>{children}</div>;
}
