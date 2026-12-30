import React, { memo } from 'react';

/**
 * Set di icone SVG inline, purissime (nessuna libreria esterna).
 * Ogni icona eredita `currentColor` e anima stroke/scale on hover
 * tramite le classi del contenitore (transition-all duration-300).
 */
const PATHS = {
  radar: ['M12 2a10 10 0 1 0 10 10', 'M12 2v10l7 4', 'M12 6a6 6 0 1 1-6 6'],
  grid: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h6v6h-6z'],
  crosshair: ['M12 2v4', 'M12 18v4', 'M2 12h4', 'M18 12h4', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z'],
  chartBar: ['M4 20V10', 'M11 20V4', 'M18 20v-7'],
  shield: ['M12 2 4 6v6c0 5 3.8 9.5 8 10 4.2-.5 8-5 8-10V6l-8-4Z'],
  gear: [
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
    'M19.4 13a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 17.4a1.7 1.7 0 0 0-1 1.55V19a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 17.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 13a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 7a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 2.6a1.7 1.7 0 0 0 1-1.55V1a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 2.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 7a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1Z'
  ],
  menu: ['M3 6h18', 'M3 12h18', 'M3 18h18'],
  close: ['M18 6 6 18', 'M6 6l12 12'],
  play: ['M6 4l14 8-14 8V4Z'],
  pause: ['M7 4h4v16H7z', 'M13 4h4v16h-4z'],
  stop: ['M5 5h14v14H5z'],
  bolt: ['M13 2 3 14h7l-1 8 11-14h-7l1-6Z'],
  flame: ['M12 2c1 4-3 5-3 9a5 5 0 0 0 10 0c0-2-1-3-1-3s0 2-2 2c-2 0-1.5-2-1.5-4C14.5 3 12 2 12 2Z'],
  plus: ['M12 5v14', 'M5 12h14'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13'],
  check: ['M4 12l6 6L20 6'],
  alertTriangle: ['M12 3 2 20h20L12 3Z', 'M12 10v4', 'M12 17h.01'],
  trophy: [
    'M7 4h10v4a5 5 0 0 1-10 0V4Z',
    'M7 5H4a3 3 0 0 0 3 5',
    'M17 5h3a3 3 0 0 1-3 5',
    'M10 16v3H8v2h8v-2h-2v-3'
  ],
  book: ['M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3V4Z', 'M4 17a3 3 0 0 1 3-3h11'],
  edit: ['M4 20h4l10.5-10.5a1.5 1.5 0 0 0 0-2.1l-1.9-1.9a1.5 1.5 0 0 0-2.1 0L4 16v4Z'],
  skull: [
    'M12 3a7 7 0 0 0-7 7c0 2.6 1.4 4.2 2.5 5.4.4.4.5 1 .5 1.6v2h8v-2c0-.6.1-1.2.5-1.6C17.6 14.2 19 12.6 19 10a7 7 0 0 0-7-7Z',
    'M9 11a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
    'M15 11a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
    'M10 17h4'
  ],
  eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'],
  eyeOff: [
    'M9.9 5.2A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.2 3.2',
    'M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6',
    'M9.9 9.9a3 3 0 0 0 4.2 4.2',
    'M3 3l18 18'
  ],
  heart: ['M12 21s-7-5-7-11a4.5 4.5 0 0 1 7-3.5A4.5 4.5 0 0 1 19 10c0 6-7 11-7 11Z'],
  drop: ['M12 2s7 8 7 13a7 7 0 0 1-14 0c0-5 7-13 7-13Z'],
  moon: ['M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z'],
  download: ['M12 3v12', 'M7 10l5 5 5-5', 'M5 21h14'],
  upload: ['M12 21V9', 'M7 14l5-5 5 5', 'M5 3h14'],
  archive: ['M3 4h18v4H3z', 'M5 8v12h14V8', 'M10 12h4'],
  target: ['M12 2v3', 'M12 19v3', 'M2 12h3', 'M19 12h3', 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z', 'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z'],
  speaker: ['M4 9v6h4l5 4V5L8 9H4Z', 'M17 8a5 5 0 0 1 0 8', 'M19.5 5.5a9 9 0 0 1 0 13'],
  flag: ['M5 21V4', 'M5 4h13l-3 4 3 4H5'],
  chevronDown: ['M6 9l6 6 6-6'],
  // V36.0 — icone aggiunte per la card "ADESSO", gli appunti dei nodi e
  // l'Exam Readiness Index.
  chevronUp: ['M6 15l6-6 6 6'],
  clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 7v5l3.5 2'],
  note: ['M5 3h9l5 5v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z', 'M14 3v5h5', 'M8 13h8', 'M8 17h5'],
  gauge: ['M12 21a9 9 0 1 1 9-9', 'M12 12l5-3'],
  // V17.0 — "Insomniac Overhaul": iconografia più aggressiva/tech per la
  // nuova identità Stark-Web Terminal / Web-Matrix / Karen OS.
  web: [
    'M12 2v20', 'M2 12h20', 'M4.5 4.5l15 15', 'M19.5 4.5l-15 15',
    'M12 2a10 10 0 0 1 8 16', 'M12 2a10 10 0 0 0-8 16',
    'M7 7a7 7 0 0 0 5 12 7 7 0 0 0 5-12'
  ],
  terminal: ['M3 4h18v16H3z', 'M6 9l4 3-4 3', 'M12 15h6'],
  chip: [
    'M8 3v3', 'M12 3v3', 'M16 3v3', 'M8 18v3', 'M12 18v3', 'M16 18v3',
    'M3 8h3', 'M3 12h3', 'M3 16h3', 'M18 8h3', 'M18 12h3', 'M18 16h3',
    'M7 7h10v10H7z', 'M10.5 10.5h3v3h-3z'
  ],
  newspaper: [
    'M4 4h12v16H6a2 2 0 0 1-2-2V4Z', 'M16 8h4v10a2 2 0 0 1-2 2h-2V8Z',
    'M7 7h6', 'M7 10.5h6', 'M7 14h4'
  ],
  flask: [
    'M9 2h6', 'M10 2v6.5L4.5 19a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 8.5V2',
    'M7.5 15h9'
  ],
  satellite: [
    'M4 4l4 4-3 3-4-4Z', 'M14 12l4 4-3 3-4-4Z', 'M8 8l6 6',
    'M17 3l2 2-2 2-2-2Z', 'M2 15l3 3'
  ],
  // V18.0 — "The Multiverse Projection": portali multiversali concentrici per il Multiverse Simulator.
  multiverse: [
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
    'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z',
    'M8 3c-2 3-2 15 0 18', 'M16 3c2 3 2 15 0 18',
    'M3 8c3-2 15-2 18 0', 'M3 16c3 2 15 2 18 0'
  ],
  // V26.0 — "The Nexus Gate": iconografia per autenticazione + Cloud State Sync.
  cloud: ['M7 18a4.5 4.5 0 0 1-.4-8.98A5.5 5.5 0 0 1 17 9.5a3.5 3.5 0 0 1-.8 6.9', 'M7 18h9.2'],
  cloudCheck: ['M7 17a4.5 4.5 0 0 1-.4-8.98A5.5 5.5 0 0 1 17 8.5a3.5 3.5 0 0 1-.8 6.9', 'M7 17h9.2', 'M9.5 12.5l2 2 3.5-4'],
  cloudOff: ['M3 3l18 18', 'M9.5 6.6A5.5 5.5 0 0 1 17 9.5a3.5 3.5 0 0 1-.5 6.9H7.2', 'M6.1 8.6A4.5 4.5 0 0 0 7 17h.5'],
  lock: ['M6 11V8a6 6 0 0 1 12 0v3', 'M5 11h14v10H5z', 'M12 15v3'],
  mail: ['M4 5h16v14H4z', 'M4 6.5l8 6.5 8-6.5'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M4 21c1.4-4.6 5-6.5 8-6.5s6.6 1.9 8 6.5'],
  logout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
  // V33.0 — "Aesthetic Level-Up": due icone dedicate che mancavano, prima
  // riusate da icone tematicamente vicine ma imprecise (flag/chartBar).
  calendar: ['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z'],
  trendUp: ['M3 17l6-6 4 4 8-8', 'M15 7h6v6'],
  // V34.4 — freccia "rotate-ccw" per il bottone "Riporta a da completare"
  // (undo di un Nodo completato per errore): arco + punta di freccia,
  // stesso linguaggio stroke-only delle altre icone di questo set.
  undo: ['M4 9a9 9 0 1 1 2.6 8.4', 'M4 4v5h5'],
  // V41 — palette comandi, scorciatoie, backup e stato di rete.
  search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z', 'M20 20l-4-4'],
  keyboard: ['M3 6h18v12H3z', 'M7 10h.01', 'M11 10h.01', 'M15 10h.01', 'M7 14h10'],
  chevronRight: ['M9 6l6 6-6 6'],
  chevronLeft: ['M15 6l-6 6 6 6'],
  arrowRight: ['M5 12h14', 'M13 6l6 6-6 6'],
  refresh: ['M20 11a8 8 0 0 0-14.9-3.5', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14.9 3.5', 'M20 20v-4h-4'],
  info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 11v5', 'M12 8h.01'],
  star: ['M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z'],
  history: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v4h4', 'M12 8v4l3 2'],
  wifiOff: ['M3 3l18 18', 'M8.5 16.5a5 5 0 0 1 7 0', 'M5 12.5a10 10 0 0 1 4.3-2.4', 'M14.7 10.1A10 10 0 0 1 19 12.5', 'M2 9a15 15 0 0 1 4.2-2.6', 'M12 20h.01'],
  sparkles: ['M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z', 'M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z'],
  command: ['M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6Z'],
  layers: ['M12 3l9 5-9 5-9-5 9-5Z', 'M3 13l9 5 9-5'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3.5 6h.01', 'M3.5 12h.01', 'M3.5 18h.01'],
  sliders: ['M4 6h10', 'M18 6h2', 'M16 4v4', 'M4 12h4', 'M12 12h8', 'M10 10v4', 'M4 18h12', 'M20 18h0', 'M18 16v4'],
  copy: ['M8 8h11v12H8z', 'M5 16H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v1'],
  // V46 — Nodi Vivi & Comunicanti, Note da ricordare e Focus Zen.
  link: [
    'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71',
    'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'
  ],
  pin: ['M12 17v5', 'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z'],
  maximize: ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'],
  minimize: ['M4 14h6v6', 'M20 10h-6V4', 'M14 10l7-7', 'M3 21l7-7'],
  // V47 — Day/Night (Paper Lab) toggle
  sun: [
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
    'M12 2v2', 'M12 20v2', 'M4.93 4.93l1.41 1.41', 'M17.66 17.66l1.41 1.41',
    'M2 12h2', 'M20 12h2', 'M6.34 17.66l-1.41 1.41', 'M19.07 4.93l-1.41 1.41'
  ],
  // V50 — fix icona mancante `wave` (Brown Noise in Focus Zen) + multi-argomento
  wave: ['M2 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0'],
  swap: ['M7 16l-4-4 4-4', 'M3 12h18', 'M17 8l4 4-4 4'],
  plusCircle: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 8v8', 'M8 12h8'],
  // V60 — Grafi interattivi, Ignition e Navigazione
  zoomIn: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z', 'M20 20l-4-4', 'M11 8v6', 'M8 11h6'],
  zoomOut: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z', 'M20 20l-4-4', 'M8 11h6'],
  map: ['M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z', 'M9 3v15', 'M15 6v15'],
  rocket: ['M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09Z', 'M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2Z', 'M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0', 'M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5'],
  compass: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z', 'M16.24 7.76l-2.12 6.36-6.36 2.12 2.12-6.36 6.36-2.12Z']
};

function IconBase({ name, className = 'w-5 h-5', strokeWidth = 1.8 }) {
  const paths = PATHS[name];
  if (!paths) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`transition-all duration-300 ${className}`}
      aria-hidden="true"
    >
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

// Memoizzata: renderizzata decine di volte per pagina (righe di Skill Tree,
// pillole di stato, nav della Sidebar...) e non dipende mai da props che
// cambiano rapidamente — evita di ridisegnare l'SVG ad ogni render del
// genitore quando `name`/`className`/`strokeWidth` restano identici.
export const Icon = memo(IconBase);

export default Icon;
