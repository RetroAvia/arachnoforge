/**
 * V56 — Metadati reali esportati da Notion (Piano di Studi & Esami + Compiti).
 * Mantenuto separato da `VANVITELLI_COURSES` così la somma ufficiale 180 CFU
 * e tutti gli unit test preesistenti restano invariati al 100%.
 */
export const NOTION_COURSE_META = {
  analisi1: {
    professore: 'Adele Ferone',
    schedaUrl: '',
  },
  fisica: {
    professore: 'Giacomo Rotoli',
    schedaUrl: '',
  },
  algebra: {
    professore: 'Ferdinando Zullo',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=704785&COD_UNITA=A14002&COD_ATTIVITA=A14002&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=MAT/03&CFU=6.00&COD_CORSO_STUDIO=B14',
  },
  chimica: {
    professore: 'Michelina Catauro',
    schedaUrl: '',
  },
  disegno: {
    professore: 'Salvatore Gerbino',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=537887&COD_UNITA=A14007&COD_ATTIVITA=A14007&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=ING-IND/15&CFU=6.00&COD_CORSO_STUDIO=B14',
  },
  economia: {
    professore: 'Alfonso Marino',
    schedaUrl: '',
  },
  analisi2: {
    professore: 'Biagio Cassano',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=077961&COD_UNITA=A14009&COD_ATTIVITA=A14009&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=MAT/05&CFU=9.00&COD_CORSO_STUDIO=B14',
  },
  meccanica: {
    professore: 'Anna Abbatiello',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=704786&COD_UNITA=A14006&COD_ATTIVITA=A14006&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=MAT/07&CFU=6.00&COD_CORSO_STUDIO=B14',
  },
  elettrotecnica: {
    professore: 'Massimo Vitelli',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=057322&COD_UNITA=A14043&COD_ATTIVITA=A14043&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=ING-IND/31&CFU=6.00&COD_CORSO_STUDIO=B14',
  },
  aerodinamica: {
    professore: 'Antonio Viviani',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=056373&COD_UNITA=03588&COD_ATTIVITA=03588&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=ING-IND/06&CFU=15.00&COD_CORSO_STUDIO=B14',
  },
  materiali: {
    professore: 'Alberto D’Amore',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=058413&COD_UNITA=A14045&COD_ATTIVITA=A14045&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=ING-IND/22&CFU=6.00&COD_CORSO_STUDIO=B14',
  },
  calcoloNumerico: {
    professore: 'Gerardo Toraldo',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=901191&COD_UNITA=A14074&COD_ATTIVITA=A14074&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=MAT/08&CFU=6.00&COD_CORSO_STUDIO=B14',
  },
  scienzaCostruzioni: {
    professore: 'Vincenzo Minutolo',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=057589&COD_UNITA=A14011&COD_ATTIVITA=A14011&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=ICAR/08&CFU=9.00&COD_CORSO_STUDIO=B14',
  },
  costruzioniAero: {
    professore: 'Aniello Riccio',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=083767&COD_UNITA=A14088&COD_ATTIVITA=A14088&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=ING-IND/04&CFU=9.00&COD_CORSO_STUDIO=B14',
  },
  meccanicaVolo: {
    professore: 'Luciano Blasi',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=057406&COD_UNITA=A14050&COD_ATTIVITA=A14050&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=ING-IND/03&CFU=9.00&COD_CORSO_STUDIO=B14',
  },
  sistemiAvionici: {
    professore: 'Salvatore Ponte',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=057338&COD_UNITA=A14100&COD_ATTIVITA=A14100&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=ING-IND/05&CFU=6.00&COD_CORSO_STUDIO=B14',
  },
  trasmissioneCalore: {
    professore: 'Sergio Nardini',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=058293&COD_UNITA=A14046&COD_ATTIVITA=A14046&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=ING-IND/10&CFU=6.00&COD_CORSO_STUDIO=B14',
  },
};

export const NOTION_ELECTIVES = [
  {
    id: 'sistemiAvioniciAppr',
    nome: 'Sistemi Avionici di Navigazione Aerospaziale (Approfondimento)',
    cfu: 6,
    anno: 3,
    semestre: '2',
    professore: 'Salvatore Ponte',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=057338&COD_UNITA=A14115&COD_ATTIVITA=A14115&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=ING-IND/05&CFU=6.00&COD_CORSO_STUDIO=B14',
  },
  {
    id: 'costruzioniAeroAppr',
    nome: 'Costruzioni Aeronautiche (Approfondimento)',
    cfu: 6,
    anno: 3,
    semestre: '2',
    professore: 'Luigi Iuspa',
    schedaUrl:
      'https://www.ingegneria.unicampania.it/dipartimento/docenti?MATRICOLA=058123&COD_UNITA=A14102&COD_ATTIVITA=A14102&CODICE_PARTIZIONE=N0&AA_OFFERTA=2024&SETTORE=ING-IND/04&CFU=6.00&COD_CORSO_STUDIO=B14',
  },
];

export const NOTION_EXAM_SNAPSHOT = [
  { courseId: 'algebra', nome: 'Algebra Lineare e Geometria Analitica', cfu: 6, stato: 'Superato', voto: 21 },
  { courseId: 'programmazione', nome: 'Elementi di Programmazione', cfu: 6, stato: 'Superato', voto: 25 },
  { courseId: 'disegno', nome: 'Disegno Industriale', cfu: 6, stato: 'Superato', voto: 19 },
  { courseId: 'economia', nome: 'Economia e Organizzazione Aziendale', cfu: 6, stato: 'Superato', voto: 19 },
  { courseId: 'fisica', nome: 'Fisica', cfu: 12, stato: 'Superato', voto: 28 },
  { courseId: 'chimica', nome: 'Chimica', cfu: 6, stato: 'Superato', voto: 18 },
  { courseId: 'inglese', nome: 'Inglese', cfu: 3, stato: 'Superato', voto: null, ungraded: true },
  { courseId: 'analisi1', nome: 'Analisi Matematica 1', cfu: 12, stato: 'In Preparazione', voto: null, examDate: '2027-01-11' },
];

export const NOTION_COMPITI_SEED = [
  { id: 'nt-compito-1', title: 'Esercizi Prestazioni di Volo (Salita/Crociera)', materiaLabel: 'Meccanica del Volo & Costruzioni', done: false, dueDate: '' },
  { id: 'nt-compito-2', title: 'Esercizi Strutture Aeronautiche (Bredt / Taglio)', materiaLabel: 'Meccanica del Volo & Costruzioni', done: false, dueDate: '' },
  { id: 'nt-compito-3', title: 'Schematizzazione Polare Aerodinamica', materiaLabel: 'Meccanica del Volo & Costruzioni', done: false, dueDate: '' },
  { id: 'nt-compito-4', title: 'Modellazione CAD & Assonometrie', materiaLabel: 'Disegno Tecnico Industriale', done: false, dueDate: '' },
  { id: 'nt-compito-5', title: 'Esercizio Proiezioni Ortogonali', materiaLabel: 'Disegno Tecnico Industriale', done: false, dueDate: '' },
  { id: 'nt-compito-6', title: 'Sezioni e Quotature', materiaLabel: 'Disegno Tecnico Industriale', done: false, dueDate: '' },
  { id: 'nt-compito-7', title: 'Limiti di Successione', materiaLabel: 'Analisi Matematica', done: false, dueDate: '' },
  { id: 'nt-compito-8', title: 'Integrali indefiniti e definiti', materiaLabel: 'Analisi Matematica', done: false, dueDate: '' },
  { id: 'nt-compito-9', title: 'Derivate & Studio di Funzione', materiaLabel: 'Analisi Matematica', done: false, dueDate: '' },
  { id: 'nt-compito-10', title: 'Limiti di Funzione', materiaLabel: 'Analisi Matematica', done: false, dueDate: '' },
  { id: 'nt-compito-11', title: 'Numeri Complessi', materiaLabel: 'Analisi Matematica', done: false, dueDate: '' },
];
