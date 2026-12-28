import React, { memo } from 'react';
import { useFocusTimerContext } from '../../context/ArachnoForgeContext.jsx';
import { Icon } from '../Icons.jsx';
import { TIMER_STATUS } from '../../hooks/useTimerEngine.js';
import { BTN_SECONDARY, BTN_GHOST } from '../../utils/designSystem.js';

/**
 * V41 — Dal programma al timer con un clic. Legge lo stato del timer da
 * sé (il contesto del timer cambia ogni secondo: tenerlo qui dentro evita
 * di ridisegnare l'intera pagina a ogni tick).
 */
function StartFocusButton({ materiaId, sfidaId, onStart, label = 'Avvia Focus', variant = 'solid', className = '', intent = null }) {
  const timer = useFocusTimerContext();
  const busy = timer.status !== TIMER_STATUS.IDLE;
  const onThis = busy && timer.activeFocusSfidaId === sfidaId;

  if (onThis) {
    return (
      <button type="button" onClick={() => onStart(null)} className={`${BTN_GHOST} ${className}`}>
        <Icon name="clock" className="w-4 h-4 text-cyan-300" />
        Focus in corso · apri il timer
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onStart({ materiaId, sfidaId, ...(intent ? { intent } : {}) })}
      disabled={busy}
      title={
        busy
          ? "C'è già un blocco del timer in corso: chiudilo prima di iniziarne un altro."
          : 'Apre lo Stark-Web Terminal e fa partire il Focus su questo argomento'
      }
      className={`${variant === 'solid' ? BTN_SECONDARY : BTN_GHOST} ${className}`}
    >
      <Icon name="play" className="w-4 h-4" />
      {busy ? 'Timer già in uso' : label}
    </button>
  );
}

export default memo(StartFocusButton);
