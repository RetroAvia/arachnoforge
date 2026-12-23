import React, { memo } from 'react';
import { Icon } from '../Icons.jsx';
import { minutesToTimeString } from '../../utils/googleCalendar.js';
import { formatHoursMinutes } from '../../utils/dateUtils.js';
import { goTo, ROUTES } from '../../hooks/useArachnoForgeRouter.js';
import { INTENT, requestIntent } from '../../utils/uiIntents.js';

/**
 * V47 — Striscia discreta per gli impegni reali di oggi importati da Google Calendar.
 * Si mostra in Mission Control solo quando l'integrazione è attiva.
 */
function CalendarAgendaStrip({
  gcalSettings,
  todayEvents = [],
  tomorrowCount = 0,
  deductionHours = 0,
  syncing = false,
  onSyncNow,
  canSync = true
}) {
  if (!gcalSettings?.enabled) return null;

  const hasEvents = Array.isArray(todayEvents) && todayEvents.length > 0;
  const shown = hasEvents ? todayEvents.slice(0, 4) : [];
  const extra = hasEvents ? Math.max(0, todayEvents.length - shown.length) : 0;

  return (
    <div className="rounded-xl border border-line bg-panel/70 px-4 py-3 flex items-center gap-3.5">
      <button
        type="button"
        onClick={() => goTo(ROUTES.PIANO)}
        className="flex items-center gap-3.5 min-w-0 flex-1 text-left group"
        title="Apri Web-Swing Route per vedere l'agenda completa"
      >
        <span className="ds-icon-tile text-secondary">
          <Icon name="calendar" className="w-[18px] h-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 flex-wrap">
            <span className="ds-eyebrow !text-secondary">Agenda Google Calendar · Oggi</span>
            {deductionHours > 0.01 && (
              <span className="ds-badge ds-badge-amber">−{formatHoursMinutes(deductionHours)} capacità</span>
            )}
            {!gcalSettings.lastSyncAt && (
              <span className="ds-badge ds-badge-slate">Non ancora sincronizzato</span>
            )}
          </span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-sm">
            {!hasEvents ? (
              <span className="text-slate-400">
                {gcalSettings.lastSyncAt
                  ? tomorrowCount > 0
                    ? `Nessun impegno oggi · domani ${tomorrowCount === 1 ? '1 impegno' : `${tomorrowCount} impegni`}.`
                    : 'Giornata libera su Google Calendar.'
                  : 'Premi Sincronizza per importare gli impegni dei prossimi giorni.'}
              </span>
            ) : (
              <>
                {shown.map((ev) => (
                  <span key={ev.id} className="inline-flex items-center gap-1.5 text-slate-200 max-w-full">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: ev.calendarColor || 'rgb(var(--af-refuel-rgb))' }}
                    />
                    <span className="ds-num text-xs text-slate-400 shrink-0">
                      {ev.allDay ? 'Tutto il giorno' : `${minutesToTimeString(ev.startMin)}–${minutesToTimeString(ev.endMin)}`}
                    </span>
                    <span className="truncate max-w-[220px]">{ev.title}</span>
                  </span>
                ))}
                {extra > 0 && <span className="text-xs text-slate-500 ds-num">+{extra} altri</span>}
              </>
            )}
          </span>
        </span>
      </button>

      <div className="flex items-center gap-1 shrink-0">
        {canSync && onSyncNow && (
          <button
            type="button"
            disabled={syncing}
            onClick={onSyncNow}
            className="ds-icon-btn"
            title="Sincronizza Google Calendar ora"
            aria-label="Sincronizza Google Calendar ora"
          >
            <Icon name="refresh" className={`w-4 h-4 ${syncing ? 'animate-spin text-secondary' : ''}`} />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            goTo(ROUTES.CORE_CONFIG);
            requestIntent(INTENT.SETTINGS_GCAL);
          }}
          className="ds-icon-btn"
          title="Impostazioni Google Calendar"
          aria-label="Impostazioni Google Calendar"
        >
          <Icon name="sliders" className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export default memo(CalendarAgendaStrip);
