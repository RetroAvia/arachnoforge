import { useState, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';

/**
 * Router SPA custom basato su window.location.hash — nessuna dipendenza
 * esterna (niente react-router-dom). Sincronizzato con l'evento nativo
 * 'hashchange' per supportare avanti/indietro del browser.
 */
export const ROUTES = {
  MISSION_CONTROL: 'mission-control',
  QUADRANT_HUB: 'quadrant-hub',
  // V39.0 — Empire State University: semestre, orario, lezioni/sessione.
  CAMPUS: 'campus',
  // V42 — il piano della sessione, giorno per giorno fino agli esami.
  PIANO: 'piano-sessione',
  BOSS_FIGHT: 'boss-fight',
  STAR_LOG: 'star-log',
  ARMORY: 'armory',
  CORE_CONFIG: 'core-config',
  MULTIVERSE_SIMULATOR: 'multiverse-simulator',
  SUIT_TELEMETRY: 'suit-telemetry'
};

const VALID_ROUTES = new Set(Object.values(ROUTES));
const DEFAULT_ROUTE = ROUTES.MISSION_CONTROL;

/**
 * Alias amichevoli per deep-link veloci (#/route, #/settings, #/matrix...).
 * Gli hash sconosciuti continuano a ricadere su DEFAULT_ROUTE.
 */
export const ROUTE_ALIASES = {
  home: ROUTES.MISSION_CONTROL,
  terminal: ROUTES.MISSION_CONTROL,
  mission: ROUTES.MISSION_CONTROL,
  matrix: ROUTES.QUADRANT_HUB,
  'web-matrix': ROUTES.QUADRANT_HUB,
  materie: ROUTES.QUADRANT_HUB,
  route: ROUTES.PIANO,
  piano: ROUTES.PIANO,
  plan: ROUTES.PIANO,
  'web-swing-route': ROUTES.PIANO,
  university: ROUTES.CAMPUS,
  lezioni: ROUTES.CAMPUS,
  simulator: ROUTES.BOSS_FIGHT,
  'sinister-six': ROUTES.BOSS_FIGHT,
  archives: ROUTES.STAR_LOG,
  log: ROUTES.STAR_LOG,
  storico: ROUTES.STAR_LOG,
  trophies: ROUTES.ARMORY,
  shop: ROUTES.ARMORY,
  'suit-lab': ROUTES.ARMORY,
  multiverse: ROUTES.MULTIVERSE_SIMULATOR,
  gpa: ROUTES.MULTIVERSE_SIMULATOR,
  telemetry: ROUTES.SUIT_TELEMETRY,
  readiness: ROUTES.SUIT_TELEMETRY,
  settings: ROUTES.CORE_CONFIG,
  config: ROUTES.CORE_CONFIG,
  impostazioni: ROUTES.CORE_CONFIG
};

/**
 * Estrae la rotta dall'hash ignorando eventuale query string (?sandbox=1, ecc.)
 * e slash finali. Esportata pura per verifica automatica.
 */
export function parseHashRoute(hash) {
  const raw = String(hash || '').replace(/^#\/?/, '').trim();
  const route = raw.split('?')[0].replace(/\/+$/, '').trim();
  if (VALID_ROUTES.has(route)) return route;
  const alias = ROUTE_ALIASES[route.toLowerCase()];
  return alias || DEFAULT_ROUTE;
}

function parseHash() {
  return parseHashRoute(window.location.hash);
}

/**
 * V39.0 — Navigazione da qualunque pagina, senza passare l'hook come
 * prop: il router ascolta `hashchange`, quindi basta cambiare l'hash. Usata
 * per esempio da Empire State University, che avvia una sessione di
 * sintesi e porta direttamente al timer.
 */
export function goTo(route) {
  if (!VALID_ROUTES.has(route)) return;
  if (parseHash() === route) return;
  window.location.hash = `/${route}`;
}

export function useArachnoForgeRouter() {
  const [currentPage, setCurrentPage] = useState(parseHash);

  useEffect(() => {
    const onHashChange = () => {
      const next = parseHash();
      const canTransition =
        typeof document !== 'undefined' &&
        typeof document.startViewTransition === 'function' &&
        document.body?.dataset?.effects !== 'lite' &&
        !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      if (!canTransition) {
        setCurrentPage(next);
        return;
      }
      try {
        document.startViewTransition(() => {
          flushSync(() => setCurrentPage(next));
        });
      } catch {
        setCurrentPage(next);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    if (!window.location.hash) {
      window.location.hash = `/${DEFAULT_ROUTE}`;
    }
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((route) => {
    if (!VALID_ROUTES.has(route)) return;
    if (parseHash() === route) return;
    window.location.hash = `/${route}`;
  }, []);

  return { currentPage, navigate, ROUTES };
}
