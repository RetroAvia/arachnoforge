import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icons.jsx';
import { useOverlayLayer } from './Modal.jsx';
import { useArachnoForge, useFocusTimerContext } from '../context/ArachnoForgeContext.jsx';
import { ROUTES, goTo } from '../hooks/useArachnoForgeRouter.js';
import { INTENT, requestIntent } from '../utils/uiIntents.js';
import { getDateKey } from '../utils/dateUtils.js';
import { NAV, shortcutLabel } from './CommandPalette.jsx';

function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const SHORTCUTS = [
  { keys: [shortcutLabel('K')], label: 'Apri la palette comandi' },
  { keys: ['Alt', '1…0'], label: 'Vai alle sezioni della barra laterale in ordine (Alt+0: Settings)' },
  { keys: ['?'], label: 'Mostra queste scorciatoie' },
  { keys: ['Spazio'], label: 'Timer: avvia, metti in pausa, riprendi (Stark-Web Terminal)' },
  { keys: ['Esc'], label: 'Sensory Zero on/off (Stark-Web Terminal)' },
  { keys: ['D'], label: 'Mostra/nascondi briefing, quota e missioni (Stark-Web Terminal)' },
  { keys: ['1', '2', '3'], label: 'Debriefing: Flow, Normale o Distratta, a fine sessione' }
];

export default function CommandPaletteDialog({ onClose, initialSection }) {
  const { state, actions, gcalSync, derived, setSensoryZero, storageMode, pushToast } = useArachnoForge();
  const timer = useFocusTimerContext();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(initialSection === 'shortcuts');
  const inputRef = useRef(null);
  const panelRef = useRef(null);
  const listRef = useRef(null);

  const handleClose = useCallback(() => {
    if (showShortcuts) setShowShortcuts(false);
    else onClose();
  }, [showShortcuts, onClose]);

  useOverlayLayer({ open: true, onClose: handleClose, panelRef, initialFocusRef: inputRef, priority: 30 });

  const run = useCallback(
    (fn) => {
      onClose();
      setTimeout(fn, 0);
    },
    [onClose]
  );

  const commands = useMemo(() => {
    const out = [];
    NAV.forEach((n) =>
      out.push({
        id: `nav-${n.route}`,
        group: 'Vai a',
        label: n.label,
        hint: n.hint,
        icon: n.icon,
        shortcut: ['Alt', n.key],
        kw: n.kw,
        action: () => goTo(n.route)
      })
    );

    const s = timer.status;
    if (timer.awaitingDebrief) {
      out.push({
        id: 'timer-debrief',
        group: 'Tactical Timer',
        label: `Chiudi la sessione in sospeso (${timer.pendingFocusMinutes} min)`,
        hint: 'Apre lo Stark-Web Terminal sul Debriefing',
        icon: 'check',
        kw: 'timer debriefing salva termina sessione',
        action: () => goTo(ROUTES.MISSION_CONTROL)
      });
    } else if (s === 'IDLE') {
      out.push({
        id: 'timer-start',
        group: 'Tactical Timer',
        label: 'Avvia Focus sull’obiettivo del momento',
        hint: derived.primaryTarget ? `Primary Target: ${derived.primaryTarget.materia.nome}` : 'Focus generico',
        icon: 'play',
        kw: 'timer avvia focus pomodoro start studia',
        action: () => {
          goTo(ROUTES.MISSION_CONTROL);
          requestIntent(INTENT.TIMER_START_NOW);
        }
      });
    }
    if (s === 'FOCUS' || s === 'BREAK') {
      out.push({
        id: 'timer-pause',
        group: 'Tactical Timer',
        label: s === 'FOCUS' ? 'Metti in pausa il Focus' : 'Sospendi la pausa',
        icon: 'pause',
        kw: 'timer pausa stop ferma',
        action: () => timer.pause()
      });
    }
    if (s === 'PAUSED') {
      out.push({
        id: 'timer-resume',
        group: 'Tactical Timer',
        label: 'Riprendi il timer',
        icon: 'play',
        kw: 'timer riprendi continua resume',
        action: () => timer.resume()
      });
    }
    out.push({
      id: 'timer-sensory-zero',
      group: 'Tactical Timer',
      label: 'Sensory Zero',
      hint: 'Solo il countdown, a tutto schermo',
      icon: 'eye',
      kw: 'sensory zero concentrazione schermo intero focus',
      action: () => {
        goTo(ROUTES.MISSION_CONTROL);
        setSensoryZero(true);
      }
    });

    out.push({
      id: 'act-manual-session',
      group: 'Azioni',
      label: 'Registra sessione manuale / offline',
      hint: 'Recupera una sessione sui libri o timer dimenticato',
      icon: 'clock',
      kw: 'manuale offline sessione dimenticata aggiungi ore studio star log',
      action: () => {
        goTo(ROUTES.MISSION_CONTROL);
        requestIntent(INTENT.OPEN_MANUAL_SESSION);
      }
    });
    out.push({
      id: 'act-intelligence-bridge',
      group: 'Azioni',
      label: 'K.A.R.E.N. Intelligence Bridge (Dossier & Patch)',
      hint: 'Esporta dossier per IA esterna o analizza con Gemini BYOK',
      icon: 'sparkles',
      kw: 'dossier patch ai claude gemini intelligence bridge ottimizza piano',
      action: () => {
        goTo(ROUTES.MISSION_CONTROL);
        requestIntent(INTENT.OPEN_INTELLIGENCE_BRIDGE);
      }
    });
    out.push({
      id: 'act-recovery-day',
      group: 'Azioni',
      label: derived.recoveryDayActive ? 'Disattiva Giornata No (ripristina 100%)' : 'Attiva Giornata No (carico 35%)',
      hint: 'Ricalibra la giornata proteggendo la costanza senza penalità',
      icon: 'heart',
      kw: 'giornata no stanco burnout recovery ricalibra 35 riposo',
      action: () => {
        const nextKey = derived.recoveryDayActive ? null : getDateKey();
        actions.setRecoveryDay(nextKey);
        pushToast(
          nextKey
            ? 'Giornata No attiva: carico di oggi ridotto al 35%.'
            : 'Giornata No disattivata: capacità giornaliera ripristinata.',
          'info'
        );
      }
    });
    out.push({
      id: 'act-close-day',
      group: 'Azioni',
      label: 'Chiudi la giornata e pianifica domani',
      hint: 'Bilancio rapido e primo blocco di domani con ora di avvio',
      icon: 'moon',
      kw: 'chiudi giornata sera domani piano bilancio',
      action: () => {
        goTo(ROUTES.MISSION_CONTROL);
        requestIntent(INTENT.OPEN_CLOSE_DAY);
      }
    });
    out.push({
      id: 'act-sinister-six',
      group: 'Azioni',
      label: 'Avvia Simulazione Sinister Six',
      hint: 'Apri il simulatore d’esame a tempo',
      icon: 'crosshair',
      kw: 'simulazione sinister six boss fight esame prova tempo',
      action: () => goTo(ROUTES.BOSS_FIGHT)
    });
    out.push({
      id: 'act-new-materia',
      group: 'Azioni',
      label: 'Nuova materia nel Web-Matrix',
      icon: 'plus',
      kw: 'nuova materia esame aggiungi corso',
      action: () => {
        goTo(ROUTES.QUADRANT_HUB);
        requestIntent(INTENT.WEBMATRIX_NEW_MATERIA);
      }
    });
    out.push({
      id: 'act-piano',
      group: 'Azioni',
      label: 'Piano della sessione (scadenze e scenari)',
      icon: 'trendUp',
      kw: 'piano sessione scadenze appelli inizia entro chiusura appunti scenari ritardo',
      action: () => goTo(ROUTES.PIANO)
    });
    out.push({
      id: 'act-spider-sense',
      group: 'Azioni',
      label: `Ripassi Spider-Sense${derived.upcomingReviews.length ? ` (${derived.upcomingReviews.length} in scadenza)` : ''}`,
      icon: 'radar',
      kw: 'ripassi spider sense ripetizione memoria review',
      action: () => {
        goTo(ROUTES.QUADRANT_HUB);
        requestIntent(INTENT.WEBMATRIX_SPIDER_SENSE);
      }
    });
    out.push({
      id: 'act-toggle-paper',
      group: 'Azioni',
      label: state.settings?.suit === 'paper' ? 'Passa a tema scuro' : 'Passa a Paper Lab (tema chiaro)',
      hint: 'Cambia istantaneamente contrasto giorno/notte',
      icon: state.settings?.suit === 'paper' ? 'moon' : 'sun',
      kw: 'tema chiaro scuro paper lab giorno notte contrasto',
      action: () => {
        const isPaper = state.settings?.suit === 'paper';
        if (isPaper) {
          let lastDark = 'classic';
          try {
            const saved = localStorage.getItem('af_last_dark_suit');
            if (saved && saved !== 'paper') lastDark = saved;
          } catch {
            /* storage non disponibile */
          }
          actions.updateSettings({ suit: lastDark });
        } else {
          try {
            if (state.settings?.suit) localStorage.setItem('af_last_dark_suit', state.settings.suit);
          } catch {
            /* storage non disponibile */
          }
          actions.updateSettings({ suit: 'paper' });
        }
      }
    });
    if (state.settings?.googleCalendar?.enabled && storageMode === 'cloud') {
      out.push({
        id: 'act-gcal-sync',
        group: 'Azioni',
        label: 'Sincronizza Google Calendar ora',
        hint: 'Importa impegni reali ed esporta blocchi studio e appelli',
        icon: 'refresh',
        kw: 'google calendar sync sincronizza eventi agenda',
        action: () => gcalSync?.syncNow({ silent: false })
      });
    }
    out.push({
      id: 'act-gcal-settings',
      group: 'Azioni',
      label: 'Configura Google Calendar',
      hint: 'Bridge bidirezionale, capacità e filtri calendari',
      icon: 'calendar',
      kw: 'google calendar impostazioni bridge apps script',
      action: () => {
        goTo(ROUTES.CORE_CONFIG);
        requestIntent(INTENT.SETTINGS_GCAL);
      }
    });
    out.push({
      id: 'act-backup',
      group: 'Azioni',
      label: 'Backup e ripristino dei dati',
      hint: 'Esporta, importa, punti di ripristino automatici',
      icon: 'archive',
      kw: 'backup esporta importa ripristino dati json salvataggio',
      action: () => {
        goTo(ROUTES.CORE_CONFIG);
        requestIntent(INTENT.SETTINGS_BACKUP);
      }
    });
    out.push({
      id: 'act-armory-skilltree',
      group: 'Azioni',
      label: 'Suit Lab · Skill Tree',
      hint: 'Abilità passive permanenti e Tech Token',
      icon: 'chip',
      kw: 'suit lab armory skill tree abilita token passive',
      action: () => {
        goTo(ROUTES.ARMORY);
        requestIntent(INTENT.ARMORY_OPEN_TAB, 'skilltree');
      }
    });
    out.push({
      id: 'act-armory-blueprints',
      group: 'Azioni',
      label: 'Suit Lab · Blueprints',
      hint: 'Formulari e appunti degli argomenti completati',
      icon: 'book',
      kw: 'suit lab armory blueprints formulari riassunti completati',
      action: () => {
        goTo(ROUTES.ARMORY);
        requestIntent(INTENT.ARMORY_OPEN_TAB, 'blueprints');
      }
    });
    out.push({
      id: 'act-settings-calibrazione',
      group: 'Azioni',
      label: 'Impostazioni · Calibrazione',
      hint: 'Capacità giornaliera, bias delle stime e ritmo di lettura',
      icon: 'gauge',
      kw: 'impostazioni settings calibrazione ritmo capacita bias stime',
      action: () => {
        goTo(ROUTES.CORE_CONFIG);
        requestIntent(INTENT.SETTINGS_SECTION, 'cfg-calibrazione');
      }
    });
    out.push({
      id: 'act-settings-anki',
      group: 'Azioni',
      label: 'Impostazioni · Anki FSRS',
      hint: 'Collegamento AnkiConnect, mazzi e sync automatica',
      icon: 'layers',
      kw: 'impostazioni settings anki flashcard fsrs mazzi ankiconnect',
      action: () => {
        goTo(ROUTES.CORE_CONFIG);
        requestIntent(INTENT.SETTINGS_SECTION, 'cfg-anki');
      }
    });
    out.push({
      id: 'act-settings-aspetto',
      group: 'Azioni',
      label: 'Impostazioni · Aspetto & Costumi',
      hint: 'Classic, Symbiote, 2099, Paper Lab ed effetti visivi',
      icon: 'shield',
      kw: 'impostazioni settings aspetto temi costumi suit classic symbiote 2099 paper lab',
      action: () => {
        goTo(ROUTES.CORE_CONFIG);
        requestIntent(INTENT.SETTINGS_SECTION, 'cfg-aspetto');
      }
    });
    out.push({
      id: 'act-shortcuts',
      group: 'Azioni',
      label: 'Scorciatoie da tastiera',
      icon: 'keyboard',
      kw: 'scorciatoie tastiera shortcut tasti aiuto help',
      keepOpen: true,
      action: () => setShowShortcuts(true)
    });

    const materie = (Array.isArray(state.materie) ? state.materie : []).filter((m) => m && !m.examPassed);
    materie.forEach((m) => {
      out.push({
        id: `mat-${m.id}`,
        group: 'Materie',
        label: m.nome,
        hint: m.examDate ? `Esame ${m.examDate.split('-').reverse().join('/')} · ${m.cfu} CFU` : `${m.cfu} CFU · senza data`,
        icon: 'book',
        kw: `materia ${m.nome}`,
        action: () => {
          goTo(ROUTES.QUADRANT_HUB);
          requestIntent(INTENT.WEBMATRIX_OPEN, { materiaId: m.id });
        }
      });
    });
    materie.forEach((m) => {
      (Array.isArray(m.sfide) ? m.sfide : []).forEach((sf) => {
        if (!sf || !sf.nome) return;
        out.push({
          id: `nodo-${sf.id}`,
          group: 'Argomenti',
          label: sf.nome,
          hint: m.nome,
          icon: sf.status === 'COMPLETED' ? 'check' : 'target',
          kw: `${sf.nome} ${m.nome} ${sf.obiettivo || ''}`,
          onlyOnSearch: true,
          action: () => {
            goTo(ROUTES.QUADRANT_HUB);
            requestIntent(INTENT.WEBMATRIX_OPEN, { materiaId: m.id, sfidaId: sf.id });
          }
        });
      });
    });
    out.push({
      id: 'open-formulary',
      group: 'Strumenti',
      label: 'Apri Formulario Aerospaziale (KaTeX)',
      hint: 'Formule rapide di Meccanica del Volo, Analisi, Strutture e Propulsione',
      icon: 'book',
      kw: 'formulario formule katex latex breguet bredt analisi meccanica',
      action: () => window.dispatchEvent(new CustomEvent('af:open-formulary'))
    });
    return out;
  }, [
    state.materie,
    state.settings?.suit,
    state.settings?.googleCalendar?.enabled,
    actions,
    gcalSync,
    storageMode,
    timer,
    derived.primaryTarget,
    derived.upcomingReviews.length,
    derived.recoveryDayActive,
    pushToast,
    setSensoryZero
  ]);

  const results = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return commands.filter((c) => !c.onlyOnSearch);
    const terms = q.split(/\s+/).filter(Boolean);
    return commands
      .map((c) => {
        const hay = normalize(`${c.label} ${c.hint || ''} ${c.kw || ''} ${c.group}`);
        if (!terms.every((t) => hay.includes(t))) return null;
        const label = normalize(c.label);
        const score = (label.startsWith(terms[0]) ? 0 : label.includes(terms[0]) ? 1 : 2) + (c.onlyOnSearch ? 0.5 : 0);
        return { c, score };
      })
      .filter(Boolean)
      .sort((a, b) => a.score - b.score)
      .slice(0, 60)
      .map((r) => r.c);
  }, [commands, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-index="${activeIndex}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const execute = useCallback(
    (cmd) => {
      if (!cmd) return;
      if (cmd.keepOpen) {
        cmd.action();
        return;
      }
      run(cmd.action);
    },
    [run]
  );

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (showShortcuts) setShowShortcuts(false);
      else onClose();
      return;
    }
    if (showShortcuts) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      if (e.nativeEvent?.isComposing || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      execute(results[activeIndex]);
    }
  };

  const grouped = useMemo(() => {
    const groups = [];
    const byName = new Map();
    results.forEach((c, i) => {
      if (!byName.has(c.group)) {
        const g = { name: c.group, items: [] };
        byName.set(c.group, g);
        groups.push(g);
      }
      byName.get(c.group).items.push({ c, i });
    });
    return groups;
  }, [results]);

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[12vh] bg-black/55 backdrop-blur-[3px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Palette comandi"
        onKeyDown={onKeyDown}
        className="w-full max-w-[640px] rounded-2xl border border-line-strong bg-panel shadow-pop overflow-hidden af-dropdown-in"
      >
        <div className="flex items-center gap-3 px-4 border-b border-line">
          <Icon name="search" className="w-[18px] h-[18px] text-slate-500 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (showShortcuts) setShowShortcuts(false);
            }}
            placeholder="Cerca sezioni, materie, argomenti o comandi…"
            className="flex-1 bg-transparent py-4 text-[15px] text-white placeholder:text-slate-500 outline-none"
            aria-label="Cerca"
            role="combobox"
            aria-expanded="true"
            aria-controls="af-palette-list"
            aria-activedescendant={results[activeIndex] ? `af-cmd-${activeIndex}` : undefined}
          />
          <span className="ds-kbd">Esc</span>
        </div>

        {showShortcuts ? (
          <div className="p-4 space-y-1">
            <p className="ds-eyebrow mb-2">Scorciatoie da tastiera</p>
            {SHORTCUTS.map((s) => (
              <div key={s.label} className="flex items-center justify-between gap-4 rounded-lg px-2 py-2 hover:bg-white/[0.03]">
                <span className="text-sm text-slate-300">{s.label}</span>
                <span className="flex items-center gap-1 shrink-0">
                  {s.keys.map((k) => (
                    <span key={k} className="ds-kbd">
                      {k}
                    </span>
                  ))}
                </span>
              </div>
            ))}
            <button type="button" onClick={() => setShowShortcuts(false)} className="ds-btn ds-btn-ghost ds-btn-sm mt-3">
              <Icon name="chevronLeft" className="w-4 h-4" />
              Torna ai comandi
            </button>
          </div>
        ) : (
          <div ref={listRef} id="af-palette-list" role="listbox" className="max-h-[56vh] overflow-y-auto af-scroll p-2">
            {results.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-slate-500">Nessun risultato per “{query}”.</p>
            ) : (
              grouped.map((g) => (
                <div key={g.name} className="mb-1.5 last:mb-0">
                  <p className="ds-eyebrow px-3 pt-2 pb-1">{g.name}</p>
                  {g.items.map(({ c, i }) => {
                    const active = i === activeIndex;
                    return (
                      <button
                        key={c.id}
                        id={`af-cmd-${i}`}
                        type="button"
                        role="option"
                        aria-selected={active}
                        data-index={i}
                        onMouseMove={() => {
                          if (!active) setActiveIndex(i);
                        }}
                        onClick={() => execute(c)}
                        className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                          active ? 'bg-white/[0.07]' : ''
                        }`}
                      >
                        <span className={`ds-icon-tile !w-8 !h-8 ${active ? 'text-white border-line-strong' : 'text-slate-400'}`}>
                          <Icon name={c.icon} className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-slate-100 truncate">{c.label}</span>
                          {c.hint && <span className="block text-xs text-slate-500 truncate">{c.hint}</span>}
                        </span>
                        {c.shortcut && (
                          <span className="hidden sm:flex items-center gap-1 shrink-0">
                            {c.shortcut.map((k) => (
                              <span key={k} className="ds-kbd">
                                {k}
                              </span>
                            ))}
                          </span>
                        )}
                        {active && <Icon name="arrowRight" className="w-4 h-4 text-slate-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-line text-[11px] text-slate-500">
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="ds-kbd">↑</span>
              <span className="ds-kbd">↓</span>
              per scegliere
            </span>
            <span className="flex items-center gap-1">
              <span className="ds-kbd">↵</span>
              per aprire
            </span>
          </span>
          <button type="button" onClick={() => setShowShortcuts((v) => !v)} className="hover:text-slate-300 transition-colors">
            Scorciatoie <span className="ds-kbd ml-1">?</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
