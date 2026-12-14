import React, { Suspense, lazy, useEffect, useState } from 'react';
import { ROUTES, goTo } from '../hooks/useArachnoForgeRouter.js';

const OPEN_EVENT = 'af:command-palette';

const LazyPaletteDialog = lazy(() => import('./CommandPaletteDialog.jsx'));

export const NAV = [
  { route: ROUTES.MISSION_CONTROL, label: 'Stark-Web Terminal', hint: 'Home, timer e piano del giorno', icon: 'terminal', key: '1', kw: 'home timer oggi piano quota adesso' },
  { route: ROUTES.QUADRANT_HUB, label: 'The Web-Matrix', hint: 'Materie, nodi e Skill Tree', icon: 'web', key: '2', kw: 'materie esami nodi argomenti skill tree' },
  { route: ROUTES.PIANO, label: 'Web-Swing Route', hint: 'Piano della sessione giorno per giorno', icon: 'trendUp', key: '0', kw: 'piano sessione calendario scadenze appelli settimane scenari' },
  { route: ROUTES.CAMPUS, label: 'Empire State University', hint: 'Semestre, orario e lezioni', icon: 'calendar', key: '3', kw: 'lezioni orario semestre campus sintesi' },
  { route: ROUTES.BOSS_FIGHT, label: 'Sinister Six Simulator', hint: 'Simulazione d’esame a tempo', icon: 'crosshair', key: '4', kw: 'boss fight simulazione esame villain' },
  { route: ROUTES.STAR_LOG, label: 'Daily Bugle Archives', hint: 'Storico, heatmap e statistiche', icon: 'newspaper', key: '5', kw: 'storico statistiche heatmap sessioni star log' },
  { route: ROUTES.ARMORY, label: 'Suit Lab & Trophies', hint: 'Premi, trofei e Skill Tree', icon: 'flask', key: '6', kw: 'premi shop trofei inventario skill token armory' },
  { route: ROUTES.MULTIVERSE_SIMULATOR, label: 'Multiverse Simulator', hint: 'Media, laurea e scenari', icon: 'multiverse', key: '7', kw: 'media voto laurea gpa what if' },
  { route: ROUTES.SUIT_TELEMETRY, label: 'Suit Telemetry', hint: 'Readiness e dati biometrici', icon: 'heart', key: '8', kw: 'salute sonno battito readiness telemetria' },
  { route: ROUTES.CORE_CONFIG, label: 'Karen OS Settings', hint: 'Impostazioni, backup e dati', icon: 'chip', key: '9', kw: 'impostazioni settings backup esporta importa timer suoni tema' }
];

export function openCommandPalette(section = null) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { section } }));
}

function isMac() {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');
}

/** "Ctrl K" oppure "⌘K" a seconda del sistema. */
export function shortcutLabel(key) {
  return isMac() ? `⌘${key}` : `Ctrl ${key}`;
}

function isTypingTarget(el) {
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

/**
 * Sempre montata nella Shell: ascolta le scorciatoie globali e carica/monta
 * `CommandPaletteDialog` in modo pigro solo alla prima apertura.
 */
export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState(null);

  useEffect(() => {
    const onOpen = (e) => {
      setSection(e?.detail?.section || null);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setSection(null);
        setOpen((v) => !v);
        return;
      }
      if (e.defaultPrevented || open) return;
      if (isTypingTarget(e.target)) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      if (e.altKey && !mod && /^Digit[0-9]$/.test(e.code)) {
        const target = NAV.find((t) => t.key === e.code.slice(5));
        if (target) {
          e.preventDefault();
          goTo(target.route);
        }
        return;
      }
      if (!mod && !e.altKey && e.key === '?') {
        e.preventDefault();
        setSection('shortcuts');
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <LazyPaletteDialog onClose={() => setOpen(false)} initialSection={section} />
    </Suspense>
  );
}
