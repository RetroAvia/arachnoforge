import React from 'react';
import { Icon } from '../../components/Icons.jsx';
import { SUITS } from '../../data/defaultSchema.js';
import { BADGE } from '../../utils/designSystem.js';
import { Panel, Section, SettingRow, Switch } from './CorePrimitives.jsx';

export const SUIT_OPTIONS = [
  { id: SUITS.CLASSIC, nome: 'Classic Suit', descrizione: 'Rosso cremisi e blu elettrico', swatch: ['#E23636', '#1D83F0'] },
  { id: SUITS.SYMBIOTE, nome: 'Symbiote Suit', descrizione: 'Nero e argento, bagliore viola', swatch: ['#cbd5e1', '#8b5cf6'] },
  { id: SUITS.Y2099, nome: '2099 Suit', descrizione: 'Ciano e magenta futuristici', swatch: ['#d946ef', '#22d3ee'] },
  { id: SUITS.PAPER, nome: 'Paper Lab (Chiaro)', descrizione: 'Sfondo chiaro riposante per iPad e biblioteca', swatch: ['#f8fafc', '#2563eb'] }
];

export default function AppearanceSection({
  settings,
  profile,
  shakingSuitId,
  triggerSuitShake,
  onUpdateSettings,
  pushToast
}) {
  return (
    <Section id="cfg-aspetto" title="Aspetto" subtitle="Il costume cambia i colori di tutta l'app; gli interruttori, quanto si muove.">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {SUIT_OPTIONS.map((suit) => {
          const active = settings.suit === suit.id;
          let locked = false;
          let lockReason = '';
          if (suit.id === SUITS.SYMBIOTE) {
            locked = !active && profile.symbioteSuitUnlocked !== true;
            lockReason = 'Si sblocca attivando almeno una volta il Maximum Carnage Mode (5 azioni critiche di fila).';
          } else if (suit.id === SUITS.Y2099) {
            locked = !active && (profile.level || 1) < 50;
            lockReason = 'Si sblocca al Livello 50, Difensore del Multiverso.';
          }
          return (
            <button
              key={suit.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                if (locked) {
                  pushToast(lockReason, 'info');
                  triggerSuitShake(suit.id);
                  return;
                }
                onUpdateSettings({ suit: suit.id });
              }}
              className={`text-left p-4 rounded-[var(--af-radius-card)] border transition-colors ${shakingSuitId === suit.id ? 'af-locked-shake' : ''} ${
                active ? 'border-secondary/60 bg-secondary/[0.07]' : locked ? 'border-line bg-panel opacity-60' : 'border-line bg-panel hover:border-line-strong'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex -space-x-1.5">
                  {suit.swatch.map((color, i) => (
                    <span
                      key={i}
                      className="w-6 h-6 rounded-full border-2 border-panel"
                      style={{ backgroundColor: color, filter: locked ? 'grayscale(0.7)' : 'none' }}
                    />
                  ))}
                </div>
                {active ? (
                  <span className={BADGE.blue}>
                    <Icon name="check" className="w-3 h-3" />
                    In uso
                  </span>
                ) : locked ? (
                  <Icon name="lock" className="w-4 h-4 text-slate-500" />
                ) : null}
              </div>
              <p className="text-sm font-semibold text-slate-100">{suit.nome}</p>
              <p className="text-xs text-slate-500 mt-0.5">{locked ? lockReason : suit.descrizione}</p>
            </button>
          );
        })}
      </div>
      <Panel>
        <SettingRow
          title="Sensory Zero · basso stimolo"
          description="Niente screen-shake, flash e animazioni intense (Sinister Six, interfaccia di fatica): solo concentrazione."
        >
          <Switch checked={!!settings.calmMode} onChange={() => onUpdateSettings({ calmMode: !settings.calmMode })} ariaLabel="Sensory Zero" />
        </SettingRow>
        <SettingRow
          title="Effetti pesanti"
          description="Sfocature, particelle e interferenza. Spegnili su computer o telefoni meno recenti: l'informazione resta identica."
        >
          <Switch
            checked={settings.heavyEffects !== false}
            onChange={() => onUpdateSettings({ heavyEffects: settings.heavyEffects === false })}
            ariaLabel="Effetti pesanti"
          />
        </SettingRow>
        <SettingRow
          title="Una cosa alla volta"
          description="Lo Stark-Web Terminal si apre sulla decisione del momento: il briefing di Karen e la quota di oggi restano chiusi, a un clic da «Briefing e quota». La Daily Patrol resta sempre in vista."
        >
          <Switch
            checked={settings.focusFirstHome !== false}
            onChange={() => onUpdateSettings({ focusFirstHome: settings.focusFirstHome === false })}
            ariaLabel="Una cosa alla volta"
          />
        </SettingRow>
      </Panel>
    </Section>
  );
}
