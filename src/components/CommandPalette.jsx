import React, { Suspense, lazy, useEffect, useState } from 'react';
import { ROUTES, goTo } from '../hooks/useArachnoForgeRouter.js';

const OPEN_EVENT = 'af:command-palette';

const LazyPaletteDialog = lazy(() => import('./CommandPaletteDialog.jsx'));

export const NAV = [
  { route: ROUTES.MISSION_CONTROL, label: 'Oggi', hint: 'Focus, timer e piano del giorno', icon: 'target', key: '1', kw: 'home oggi stark terminal timer piano quota adesso' },
  { route: ROUTES.QUADRANT_HUB, label: 'Materie · Argomenti & Risorse', hint: 'Argomenti, risorse e ripassi FSRS', icon: 'web', key: '2', kw: 'materie web matrix esami nodi argomenti skill tree fsrs' },
  { route: ROUTES.PIANO, label: 'Piano · Tabella di Marcia', hint: 'Piano della sessione giorno per giorno', icon: 'trendUp', key: '3', kw: 'piano route web swing calendario scadenze appelli settimane' },
  { route: ROUTES.CAMPUS, label: 'Piano · Lezioni & Appelli', hint: 'Semestre, orario e lezioni', icon: 'calendar', key: '4', kw: 'lezioni orario semestre campus empire sintesi appelli' },
  { route: ROUTES.BOSS_FIGHT, label: 'Materie · Simulatore Esami', hint: 'Simulazione d’esame a tempo', icon: 'crosshair', key: '5', kw: 'boss fight sinister six simulazione esame villain' },
  { route: ROUTES.STAR_LOG, label: 'Analisi · Storico & Bilancio', hint: 'Storico, heatmap e bilancio S/T/E/R', icon: 'newspaper', key: '6', kw: 'analisi storico statistiche heatmap sessioni star log daily bugle' },
  { route: ROUTES.ARMORY, label: 'Analisi · Traguardi & Suit', hint: 'Trofei, badge e temi estetici', icon: 'flask', key: '7', kw: 'premi shop trofei inventario skill token armory suit lab' },
  { route: ROUTES.MULTIVERSE_SIMULATOR, label: 'Piano · Scenari What-If', hint: 'Media, laurea e scenari', icon: 'multiverse', key: '8', kw: 'multiverse media voto laurea gpa what if scenari' },
  { route: ROUTES.SUIT_TELEMETRY, label: 'Analisi · Readiness & Energia', hint: 'Readiness e dati biometrici', icon: 'heart', key: '9', kw: 'energia salute sonno battito readiness telemetria suit' },
  { route: ROUTES.CORE_CONFIG, label: 'Impostazioni', hint: 'Cloud, Anki, Calendar, backup e AI', icon: 'chip', key: '0', kw: 'impostazioni settings karen config backup esporta importa timer suoni tema' }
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
