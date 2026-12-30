import React, { useRef } from 'react';
import { Icon } from './Icons.jsx';
import { getPillarForRoute } from '../hooks/useArachnoForgeRouter.js';

/**
 * V60 — Sub-navigazione orizzontale Aerospace Instrument per i pilastri
 * con più viste (Materie, Piano & Calendario, Analisi & Energia).
 */
export default function PillarSubNav({ currentPage, navigate, badges = {} }) {
  const tabRefs = useRef([]);
  const pillar = getPillarForRoute(currentPage);

  if (!pillar || !Array.isArray(pillar.subTabs) || pillar.subTabs.length <= 1) {
    return null;
  }

  const handleKeyDown = (e, idx) => {
    const total = pillar.subTabs.length;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % total;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + total) % total;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = total - 1;
    if (nextIdx < 0) return;
    e.preventDefault();
    const target = pillar.subTabs[nextIdx];
    tabRefs.current[nextIdx]?.focus();
    if (target) navigate(target.route);
  };

  return (
    <nav className="af-subnav" aria-label={`Sezioni di ${pillar.label}`}>
      {pillar.subTabs.map((tab, idx) => {
        const active = currentPage === tab.route;
        const count = Number(badges[tab.route]) || 0;
        return (
          <button
            key={tab.route}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            onClick={() => navigate(tab.route)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            aria-current={active ? 'page' : undefined}
            className="af-subnav-tab shrink-0"
          >
            <Icon
              name={tab.icon}
              className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-primary' : 'text-fg-subtle'}`}
            />
            <span>{tab.label}</span>
            {count > 0 && (
              <span className="ml-0.5 min-w-[1.2rem] h-[1.125rem] px-1.5 rounded-full bg-secondary/15 text-secondary text-[10.5px] font-semibold flex items-center justify-center ds-num">
                {count}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
