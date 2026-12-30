/**
 * V56 — Formulario Rapido Aerospaziale (KaTeX) importato e potenziato da Notion.
 * Ogni formula usa LaTeX puro renderizzato da `MathText.jsx` (KaTeX lazy).
 */
export const FORMULARY_CATEGORIES = [
  'Tutte',
  'Meccanica del Volo & Aerodinamica',
  'Analisi Matematica',
  'Costruzioni & Strutture',
  'Propulsione & Termodinamica',
  'Personalizzate',
];

export const DEFAULT_AEROSPACE_FORMULAS = [
  // --- Meccanica del Volo & Aerodinamica (da Notion) ---
  {
    id: 'mv-lift-drag',
    category: 'Meccanica del Volo & Aerodinamica',
    title: 'Equazioni di Portanza & Resistenza',
    latex: 'L = \\frac{1}{2} \\rho V^2 S C_L \\quad , \\quad D = \\frac{1}{2} \\rho V^2 S C_D',
    description: 'Forze aerodinamiche fondamentali su una superficie alare di area S a velocità V.',
    variables: 'ρ densità aria, V velocità, S superficie alare, C_L/C_D coefficienti aerodinamici',
  },
  {
    id: 'mv-polare',
    category: 'Meccanica del Volo & Aerodinamica',
    title: 'Polare Parabolica & Resistenza Indotta',
    latex: 'C_D = C_{D0} + K C_L^2 \\quad \\text{con} \\quad K = \\frac{1}{\\pi e AR}',
    description: 'Relazione fra resistenza totale, resistenza parassita e resistenza indotta dalla portanza.',
    variables: 'e fattore di Oswald, AR allungamento alare (b²/S)',
  },
  {
    id: 'mv-virata',
    category: 'Meccanica del Volo & Aerodinamica',
    title: 'Fattore di Carico & Raggio di Virata Corretta',
    latex: 'n = \\frac{L}{W} = \\frac{1}{\\cos\\phi} \\quad , \\quad R = \\frac{V^2}{g \\sqrt{n^2 - 1}}',
    description: 'Parametri cinematici e strutturali in virata livellata coordinata ad angolo di bank φ.',
    variables: 'W peso velivolo, φ angolo di rollio, g accelerazione di gravità',
  },
  {
    id: 'mv-breguet',
    category: 'Meccanica del Volo & Aerodinamica',
    title: 'Formula di Breguet (Autonomia Jet)',
    latex: 'R = \\frac{V}{c_t} \\frac{C_L}{C_D} \\ln\\left(\\frac{W_0}{W_1}\\right)',
    description: 'Stima dell’autonomia chilometrica in crociera a quota e assetto ottimali per turbogetto.',
    variables: 'c_t consumo specifico di spinta, W_0 peso iniziale, W_1 peso finale',
  },
  // --- Analisi Matematica & Formule Notevoli (da Notion) ---
  {
    id: 'an-eulero',
    category: 'Analisi Matematica',
    title: 'Formula di Eulero & Identità',
    latex: 'e^{i\\theta} = \\cos\\theta + i\\sin\\theta \\quad \\implies \\quad e^{i\\pi} + 1 = 0',
    description: 'Legame fondamentale tra esponenziale complesso e funzioni trigonometriche.',
    variables: 'θ argomento reale, i unità immaginaria (i² = -1)',
  },
  {
    id: 'an-maclaurin',
    category: 'Analisi Matematica',
    title: 'Sviluppi Notevoli di Maclaurin (x → 0)',
    latex: 'e^x = 1 + x + \\frac{x^2}{2!} + o(x^2) \\quad , \\quad \\sin x = x - \\frac{x^3}{3!} + o(x^4) \\quad , \\quad \\ln(1+x) = x - \\frac{x^2}{2} + o(x^2)',
    description: 'Espansioni asintotiche di uso frequente per il calcolo di limiti e linearizzazioni.',
    variables: 'o(xⁿ) infinitesimo di ordine superiore rispetto a xⁿ',
  },
  {
    id: 'an-tfci',
    category: 'Analisi Matematica',
    title: 'Teorema Fondamentale del Calcolo Integrale',
    latex: '\\int_a^b f(x)\\,dx = F(b) - F(a)',
    description: 'Calcolo dell’integrale definito tramite una primitiva F della funzione continua f.',
    variables: "F'(x) = f(x) su [a, b]",
  },
  // --- Costruzioni Aeronautiche & Strutture (da Notion) ---
  {
    id: 'ca-bredt',
    category: 'Costruzioni & Strutture',
    title: 'Formula di Bredt (Cassone Alare Chiuso)',
    latex: '\\tau = \\frac{T}{2 A_m t} \\quad , \\quad \\theta = \\frac{T}{4 A_m^2 G} \\oint \\frac{ds}{t}',
    description: 'Tensione tangenziale e angolo unitario di torsione in sezioni sottili chiuse monocella.',
    variables: 'T momento torcente, A_m area media racchiusa, t spessore, G modulo di taglio',
  },
  {
    id: 'ca-jourawski',
    category: 'Costruzioni & Strutture',
    title: 'Formula di Jourawski (Flusso di Taglio)',
    latex: 'q = \\frac{V S_x}{I_x}',
    description: 'Distribuzione del flusso di taglio dovuto alla forza di taglio V in travi inflesse.',
    variables: 'S_x momento statico dell’area tagliata, I_x momento d’inerzia',
  },
  // --- Propulsione & Termodinamica ---
  {
    id: 'pr-tsiolkovsky',
    category: 'Propulsione & Termodinamica',
    title: 'Equazione del Razzo di Tsiolkovsky',
    latex: '\\Delta v = I_{sp} g_0 \\ln\\left(\\frac{m_0}{m_f}\\right)',
    description: 'Variazione massima di velocità ideale in assenza di resistenza e gravità esterna.',
    variables: 'I_sp impulso specifico, m_0 massa iniziale, m_f massa finale a vuoto',
  },
  {
    id: 'pr-mach',
    category: 'Propulsione & Termodinamica',
    title: 'Numero di Mach & Velocità del Suono',
    latex: 'a = \\sqrt{\\gamma R T} \\quad , \\quad M = \\frac{V}{a}',
    description: 'Rapporto tra velocità del flusso e velocità di propagazione delle onde di pressione.',
    variables: 'γ rapporto calori specifici (1.4 aria), R costante gas, T temperatura in Kelvin',
  },
];
