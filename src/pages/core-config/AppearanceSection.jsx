import React from 'react';
import { Icon } from '../../components/Icons.jsx';
import { SUITS } from '../../data/defaultSchema.js';
import { BADGE } from '../../utils/designSystem.js';
import { Panel, Section, SettingRow, Switch } from './CorePrimitives.jsx';

export const SUIT_OPTIONS = [
  { id: SUITS.CLASSIC, nome: 'Classic Suit', descrizione: 'Rosso cremisi e blu elettrico', swatch: ['#ec4848', '#3890f5'], surface: '#0a0b0f', card: '#12141a' },
  { id: SUITS.SYMBIOTE, nome: 'Symbiote Suit', descrizione: 'Nero e argento, bagliore viola', swatch: ['#9d74fa', '#cbd5e1'], surface: '#060608', card: '#0e0e12' },
  { id: SUITS.Y2099, nome: '2099 Suit', descrizione: 'Ciano e magenta futuristici', swatch: ['#e25cf4', '#22d3ee'], surface: '#0a0711', card: '#130e1e' },
  { id: SUITS.PAPER, nome: 'Paper Lab (Chiaro)', descrizione: 'Sfondo chiaro riposante per iPad e biblioteca', swatch: ['#dc2626', '#2563eb'], surface: '#f4f6fa', card: '#ffffff' }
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
              <div
                className="relative rounded-lg border p-2 mb-3 overflow-hidden"
                style={{
                  backgroundColor: suit.surface,
                  borderColor: suit.id === SUITS.PAPER ? 'rgb(15 23 42 / 0.14)' : 'rgb(255 255 255 / 0.08)',
                  filter: locked ? 'grayscale(0.7)' : 'none'
                }}
                aria-hidden="true"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="h-1.5 w-10 rounded-full" style={{ backgroundColor: suit.swatch[0] }} />
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: suit.swatch[1] }} />
                </div>
                <div
                  className="rounded-md p-1.5 space-y-1 border"
                  style={{
                    backgroundColor: suit.card,
                    borderColor: suit.id === SUITS.PAPER ? 'rgb(15 23 42 / 0.1)' : 'rgb(255 255 255 / 0.06)'
                  }}
                >
                  <span
                    className="block h-1 w-3/4 rounded-full"
                    style={{ backgroundColor: suit.id === SUITS.PAPER ? 'rgb(15 23 42 / 0.65)' : 'rgb(241 245 249 / 0.7)' }}
                  />
                  <div className="flex items-center gap-1">
                    <span className="h-1 flex-1 rounded-full" style={{ backgroundColor: suit.swatch[1], opacity: 0.85 }} />
                    <span className="h-1 w-4 rounded-full" style={{ backgroundColor: suit.swatch[0], opacity: 0.6 }} />
                  </div>
                </div>
                <div className="absolute top-1.5 right-1.5">
                  {active ? (
                    <span className={`${BADGE.blue} !text-[10px] !py-0 !px-1.5 shadow-sm`}>
                      <Icon name="check" className="w-2.5 h-2.5" />
                      In uso
                    </span>
                  ) : locked ? (
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-black/50 text-slate-300">
                      <Icon name="lock" className="w-3 h-3" />
                    </span>
                  ) : null}
                </div>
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
