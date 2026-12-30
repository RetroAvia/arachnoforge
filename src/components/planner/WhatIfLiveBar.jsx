// =====================================================================
// ArachnoForge — src/components/planner/WhatIfLiveBar.jsx (V60)
// Simulatore What-If Live integrato in "Piano & Calendario":
//   - Regola ore/giorno (-2h..+3h) e sposta temporaneamente la data
//     di un esame per vedere l'impatto immediato su ore scoperte e
//     materie critiche tramite lo stesso motore `computeDailyPlan`.
// =====================================================================
import React, { useMemo, useState } from 'react';
import { Icon } from '../Icons.jsx';
import Dropdown from '../Dropdown.jsx';
import { computeDailyPlan } from '../../utils/quotaEngine.js';
import { planPressure } from '../../utils/planScenarios.js';
import { addDaysToDateOnly, formatHoursMinutes } from '../../utils/dateUtils.js';
import { CARD, BTN_GHOST, BTN_SECONDARY, BTN_SM, INPUT_SM } from '../../utils/designSystem.js';

export default function WhatIfLiveBar({
  materiePiano = [],
  planInputs,
  basePlan,
  todayKey,
  onApplyDailyHours,
  onApplyExamDate
}) {
  const [open, setOpen] = useState(false);
  const [hoursDelta, setHoursDelta] = useState(0);
  const [selectedMateriaId, setSelectedMateriaId] = useState('');
  const [shiftedDate, setShiftedDate] = useState('');

  const activeMaterie = useMemo(
    () => (Array.isArray(materiePiano) ? materiePiano.filter((m) => m && !m.examPassed && m.examDate) : []),
    [materiePiano]
  );

  const baseHours = Number(planInputs?.calibration?.hoursPerDay) || 4.5;
  const simulatedHours = Math.max(0.5, Math.min(12, Math.round((baseHours + hoursDelta) * 2) / 2));

  const targetMateria = useMemo(
    () => activeMaterie.find((m) => m.id === selectedMateriaId) || activeMaterie[0] || null,
    [activeMaterie, selectedMateriaId]
  );

  const effectiveShiftDate = shiftedDate || targetMateria?.examDate || '';
  const hasSimulation = hoursDelta !== 0 || (targetMateria && effectiveShiftDate && effectiveShiftDate !== targetMateria.examDate);

  const basePressure = useMemo(() => planPressure(basePlan), [basePlan]);

  const simResult = useMemo(() => {
    if (!open || !hasSimulation || !planInputs) return null;
    const cal = planInputs.calibration || {};
    const nextMaterie = materiePiano.map((m) => {
      if (!targetMateria || m.id !== targetMateria.id || !effectiveShiftDate) return m;
      return { ...m, examDate: effectiveShiftDate };
    });
    const nextPlan = computeDailyPlan(nextMaterie, {
      ...planInputs,
      calibration: { ...cal, manualHours: simulatedHours, bonusHours: 0 },
      timelineDays: 0
    });
    return {
      pressure: planPressure(nextPlan),
      targetQuota: targetMateria ? (nextPlan.quotas || []).find((q) => q.materiaId === targetMateria.id) || null : null
    };
  }, [open, hasSimulation, planInputs, materiePiano, targetMateria, effectiveShiftDate, simulatedHours]);

  const materiaOptions = useMemo(
    () => activeMaterie.map((m) => ({ value: m.id, label: `${m.nome} (${m.examDate})` })),
    [activeMaterie]
  );

  const bumpDays = (days) => {
    const base = effectiveShiftDate || targetMateria?.examDate || todayKey;
    if (!base) return;
    setShiftedDate(addDaysToDateOnly(base, days));
  };

  const reset = () => {
    setHoursDelta(0);
    setShiftedDate('');
  };

  const deltaLate = simResult ? simResult.pressure.lateHours - basePressure.lateHours : 0;

  return (
    <section className={`${CARD} !p-4 space-y-3`} aria-label="Simulatore What-If Live">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex items-center gap-2 text-left min-w-0"
        >
          <span className="ds-icon-tile !w-8 !h-8 text-secondary">
            <Icon name="sliders" className="w-4 h-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-white flex items-center gap-2">
              What-If Live
              {hasSimulation && <span className="ds-badge ds-badge-cyan">Simulazione attiva</span>}
            </p>
            <p className="text-xs text-slate-400">
              Prova a cambiare ore/giorno o spostare una data d’esame senza modificare subito il piano.
            </p>
          </div>
        </button>
        <button type="button" onClick={() => setOpen((v) => !v)} className={`${BTN_GHOST} ${BTN_SM}`}>
          {open ? 'Chiudi' : 'Simula'}
          <Icon name={open ? 'chevronUp' : 'chevronDown'} className="w-3.5 h-3.5" />
        </button>
      </div>

      {open && (
        <div className="pt-3 border-t border-line space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Ore/giorno */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor="whatif-hours" className="text-xs font-medium text-slate-300">
                  Capacità giornaliera simulata
                </label>
                <span className="text-sm font-bold text-secondary ds-num">
                  {formatHoursMinutes(simulatedHours)}
                  {hoursDelta !== 0 ? ` (${hoursDelta > 0 ? '+' : ''}${hoursDelta}h)` : ''}
                </span>
              </div>
              <input
                id="whatif-hours"
                type="range"
                min={-2}
                max={3}
                step={0.5}
                value={hoursDelta}
                onChange={(e) => setHoursDelta(Number(e.target.value))}
                className="ds-range"
                style={{ '--range-pct': `${((hoursDelta + 2) / 5) * 100}%`, '--range-fill': 'rgb(var(--af-defend-rgb))' }}
              />
              <div className="flex justify-between text-[11px] text-slate-500 ds-num">
                <span>−2h</span>
                <span>attuale ({formatHoursMinutes(baseHours)})</span>
                <span>+3h</span>
              </div>
            </div>

            {/* Sposta esame */}
            {activeMaterie.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-300">Sposta temporaneamente un esame</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Dropdown
                    value={targetMateria?.id || ''}
                    onChange={(val) => {
                      setSelectedMateriaId(val);
                      setShiftedDate('');
                    }}
                    options={materiaOptions}
                    ariaLabel="Materia da simulare"
                  />
                  <input
                    type="date"
                    value={effectiveShiftDate}
                    onChange={(e) => setShiftedDate(e.target.value)}
                    className={`${INPUT_SM} ds-num`}
                    aria-label="Nuova data simulata"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[7, 14, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => bumpDays(d)}
                      className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] text-slate-300 hover:border-secondary transition-colors ds-num"
                    >
                      +{d} gg
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Risultato live */}
          {hasSimulation && simResult && (
            <div className="ds-well p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs text-slate-400">Impatto sul piano globale</p>
                <p className="text-sm font-semibold text-white ds-num">
                  Ore scoperte: {formatHoursMinutes(basePressure.lateHours)} →{' '}
                  <span className={deltaLate < -0.25 ? 'text-emerald-300' : deltaLate > 0.25 ? 'text-primary' : 'text-slate-100'}>
                    {formatHoursMinutes(simResult.pressure.lateHours)}
                  </span>
                  {' · '}Critiche: {basePressure.critiche} →{' '}
                  <span className={simResult.pressure.critiche < basePressure.critiche ? 'text-emerald-300' : 'text-slate-100'}>
                    {simResult.pressure.critiche}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={reset} className={`${BTN_GHOST} ${BTN_SM}`}>
                  Reset
                </button>
                {hoursDelta !== 0 && onApplyDailyHours && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplyDailyHours(simulatedHours);
                      setHoursDelta(0);
                    }}
                    className={`${BTN_SECONDARY} ${BTN_SM}`}
                  >
                    Applica {formatHoursMinutes(simulatedHours)}/g
                  </button>
                )}
                {targetMateria && effectiveShiftDate && effectiveShiftDate !== targetMateria.examDate && onApplyExamDate && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplyExamDate(targetMateria, effectiveShiftDate);
                      setShiftedDate('');
                    }}
                    className={`${BTN_SECONDARY} ${BTN_SM}`}
                  >
                    Applica data ({effectiveShiftDate})
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
