import React from 'react';
import { Icon } from './Icons.jsx';

/**
 * V41 — Testata di pagina unica per tutta l'app: etichetta di contesto,
 * titolo (i nomi a tema restano), sottotitolo e azioni allineate a destra.
 * Prima ogni pagina componeva la propria con misure e colori diversi.
 */
export default function PageHeader({ eyebrow, icon, title, subtitle, actions = null, stats = null, children = null }) {
  return (
    <header className="flex flex-col gap-3 pb-4 border-b border-line">
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          {eyebrow && (
            <p className="ds-eyebrow flex items-center gap-1.5 mb-1.5">
              {icon && <Icon name={icon} className="w-3.5 h-3.5 text-primary" />}
              {eyebrow}
            </p>
          )}
          <h1 className="ds-h1">{title}</h1>
          {subtitle && <p className="ds-subtitle mt-1 max-w-3xl">{subtitle}</p>}
          {children}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>
      {stats && <div className="flex flex-wrap items-center gap-2">{stats}</div>}
    </header>
  );
}

/** Piccola statistica per la testata (es. "Oggi 1h 24m"). */
export function HeaderStat({ icon, label, value, tone = 'text-fg', title }) {
  return (
    <div
      className="flex items-center gap-2 rounded-[10px] border border-line bg-surface px-3 py-1.5 hover:border-line-strong transition-colors"
      title={title}
    >
      {icon && <Icon name={icon} className={`w-3.5 h-3.5 shrink-0 ${tone}`} />}
      <div className="leading-tight">
        <p className={`text-[13px] font-semibold font-mono ds-num ${tone}`}>{value}</p>
        <p className="text-[10.5px] text-fg-subtle">{label}</p>
      </div>
    </div>
  );
}
