import React, { memo, useState } from 'react';
import Modal from '../Modal.jsx';
import { Icon } from '../Icons.jsx';
import { PROTOCOL_MAX_STAMINA, PROTOCOL_MAX_XP, PROTOCOL_STAMINA_DAY_CAP, PROTOCOL_XP_DAY_CAP } from '../../state/reducer.js';
import { BTN_SECONDARY, INPUT, LABEL } from '../../utils/designSystem.js';

/**
 * Modale creazione nuovo Daily Protocol (ricarica Stamina).
 */
function QuickQuestModal({ open, onClose, onAddQuickQuest }) {
  const [questNome, setQuestNome] = useState('');
  const [questReward, setQuestReward] = useState(20);
  const [questXpReward, setQuestXpReward] = useState(0);

  const handleSubmit = () => {
    if (!questNome.trim()) return;
    const stamina = Math.min(PROTOCOL_MAX_STAMINA, Math.max(1, Math.round(Number(questReward) || 0)));
    const xp = Math.min(PROTOCOL_MAX_XP, Math.max(0, Math.round(Number(questXpReward) || 0)));
    onAddQuickQuest(questNome.trim(), stamina, xp);
    setQuestNome('');
    setQuestReward(20);
    setQuestXpReward(0);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Nuovo Daily Protocol">
      <div className="space-y-4">
        <div>
          <label className={LABEL} htmlFor="af-quest-nome">
            Nome attività
          </label>
          <input
            id="af-quest-nome"
            type="text"
            value={questNome}
            onChange={(e) => setQuestNome(e.target.value)}
            className={INPUT}
            placeholder="Es. Doccia fredda"
            maxLength={60}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL} htmlFor="af-quest-stamina">
              Ricarica Stamina
            </label>
            <input
              id="af-quest-stamina"
              type="number"
              min={1}
              max={PROTOCOL_MAX_STAMINA}
              value={questReward}
              onChange={(e) => setQuestReward(e.target.value)}
              className={INPUT}
            />
          </div>
          <div>
            <label className={LABEL} htmlFor="af-quest-xp">
              Bonus XP (facoltativo)
            </label>
            <input
              id="af-quest-xp"
              type="number"
              min={0}
              max={PROTOCOL_MAX_XP}
              value={questXpReward}
              onChange={(e) => setQuestXpReward(e.target.value)}
              className={INPUT}
            />
          </div>
        </div>
        <p className="text-xs text-slate-500 leading-relaxed">
          Stamina da 1 a {PROTOCOL_MAX_STAMINA}, bonus XP da 0 a {PROTOCOL_MAX_XP}. Ogni protocollo vale una volta al giorno; in tutto, i protocolli ricaricano al
          massimo {PROTOCOL_STAMINA_DAY_CAP} Stamina e {PROTOCOL_XP_DAY_CAP} XP al giorno: gli XP veri arrivano dallo studio.
        </p>
        <button
          type="button"
          disabled={!questNome.trim()}
          onClick={handleSubmit}
          className={`w-full ${BTN_SECONDARY}`}
        >
          <Icon name="plus" className="w-4 h-4" />
          Aggiungi protocollo
        </button>
      </div>
    </Modal>
  );
}

export default memo(QuickQuestModal);
