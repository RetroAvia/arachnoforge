import React, { memo } from 'react';
import { Icon } from '../Icons.jsx';
import { BTN_GHOST, BTN_SM, INPUT_SM, BADGE } from '../../utils/designSystem.js';

const FILTER_CHIPS = [
  { id: 'ALL', label: 'Tutti' },
  { id: 'TODO', label: 'Da studiare' },
  { id: 'IN_PROGRESS', label: 'In corso' },
  { id: 'REVIEW', label: 'Da ripassare' },
  { id: 'NOTES', label: 'Con appunti' },
  { id: 'HARD', label: 'Ostici' },
  { id: 'NO_EX', label: 'Senza es.' }
];

/**
 * Intestazione, azioni rapide, filtri e barra selezione multipla dello Skill Tree.
 */
function SkillTreeToolbar({
  selectedSfideCount,
  rootNodesCount,
  selectionMode,
  toggleSelectionMode,
  goblinActive,
  onOpenAiIndex,
  onOpenAiNotes,
  onOpenAiEnrich,
  showMissingExBadge,
  missingExCount,
  onOpenAddSfida,
  searchInputRef,
  searchQuery,
  setSearchQuery,
  nodeFilter,
  setNodeFilter,
  hasActiveFilter,
  filteredMatchCount,
  onExpandAll,
  onCollapseAll,
  selectedCount,
  tuttiSelezionati,
  toggleSelectAll,
  onOpenBulkDelete
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h2 className="ds-h2 flex items-center gap-2">
            Skill Tree
            {selectedSfideCount > 0 && <span className={BADGE.slate}>{selectedSfideCount}</span>}
          </h2>
          <p className="text-[13px] text-slate-500 mt-0.5">Un argomento con sotto-argomenti è un Boss: si chiude per ultimo.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleSelectionMode}
            disabled={rootNodesCount === 0}
            title={rootNodesCount === 0 ? 'Nessun argomento da selezionare' : 'Seleziona più argomenti per eliminarli insieme'}
            className={`ds-btn ds-btn-sm ${selectionMode ? 'ds-btn-secondary' : 'ds-btn-ghost'}`}
          >
            <Icon name={selectionMode ? 'close' : 'check'} className="w-3.5 h-3.5" />
            {selectionMode ? 'Fine selezione' : 'Seleziona'}
          </button>
          <button
            type="button"
            onClick={onOpenAiIndex}
            disabled={goblinActive}
            title={goblinActive ? 'Goblin Protocol attivo: importazione bloccata' : "Importa l'indice del programma generato con l'IA"}
            className="ds-btn ds-btn-ghost ds-btn-sm"
          >
            <Icon name="chip" className="w-3.5 h-3.5" />
            AI Index Matrix
          </button>
          <button
            type="button"
            onClick={onOpenAiNotes}
            disabled={selectedSfideCount === 0}
            title={selectedSfideCount === 0 ? 'Prima crea gli argomenti' : 'Fai preparare gli appunti a un’IA esterna dal tuo materiale'}
            className="ds-btn ds-btn-ghost ds-btn-sm"
          >
            <Icon name="sparkles" className="w-3.5 h-3.5" />
            Appunti IA
          </button>
          <button
            type="button"
            onClick={onOpenAiEnrich}
            disabled={selectedSfideCount === 0}
            title={selectedSfideCount === 0 ? 'Prima crea gli argomenti' : 'Stima con l’IA esercizi minimi e obiettivi su nodi già esistenti'}
            className="ds-btn ds-btn-ghost ds-btn-sm"
          >
            <Icon name="bolt" className="w-3.5 h-3.5 text-cyan-300" />
            Arricchisci IA
            {showMissingExBadge && missingExCount > 0 && (
              <span className={`${BADGE.amber} !text-[10px] !py-0 !px-1.5 ds-num`}>{missingExCount}</span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenAddSfida}
            disabled={goblinActive}
            title={goblinActive ? 'Goblin Protocol attivo: niente argomenti nuovi a ridosso dell’esame' : 'Aggiungi un argomento allo Skill Tree'}
            className="ds-btn ds-btn-secondary ds-btn-sm"
          >
            <Icon name="plus" className="w-3.5 h-3.5" />
            Argomento
          </button>
        </div>
      </div>

      {rootNodesCount > 0 && (
        <div className="ds-well p-2.5 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Icon name="search" className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cerca argomento… (/)"
              aria-label="Cerca argomento nello Skill Tree"
              className={`${INPUT_SM} !pl-8 !pr-7 text-xs`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                aria-label="Pulisci ricerca"
              >
                <Icon name="close" className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filtra argomenti">
            {FILTER_CHIPS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={nodeFilter === f.id}
                onClick={() => setNodeFilter(f.id)}
                className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                  nodeFilter === f.id
                    ? 'border-secondary/60 bg-secondary/15 text-secondary font-semibold'
                    : 'border-line bg-panel text-slate-400 hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
            {hasActiveFilter && (
              <span className={`${BADGE.blue} !text-[10px] !py-0.5 ds-num ml-1`} title="Argomenti corrispondenti">
                {filteredMatchCount}/{selectedSfideCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 ml-auto">
            <button
              type="button"
              onClick={onExpandAll}
              className={`${BTN_GHOST} ${BTN_SM} !px-2 text-[11px]`}
              title="Espandi tutti i capitoli"
            >
              Espandi tutto
            </button>
            <button
              type="button"
              onClick={onCollapseAll}
              className={`${BTN_GHOST} ${BTN_SM} !px-2 text-[11px]`}
              title="Comprimi tutti i capitoli"
            >
              Comprimi tutto
            </button>
          </div>
        </div>
      )}

      {selectionMode && (
        <div className="sticky top-3 z-20 flex items-center justify-between flex-wrap gap-3 rounded-xl border border-primary/35 bg-panel-2/95 backdrop-blur px-4 py-2.5 shadow-pop">
          <span className="text-sm font-medium text-slate-100 flex items-center gap-2 ds-num">
            <Icon name="check" className="w-4 h-4 text-primary" />
            {selectedCount === 0
              ? 'Tocca gli argomenti da selezionare (un capitolo porta con sé i suoi sotto-argomenti)'
              : selectedCount === 1
              ? '1 argomento selezionato'
              : `${selectedCount} argomenti selezionati`}
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" onClick={toggleSelectAll} className="ds-btn ds-btn-ghost ds-btn-sm" aria-pressed={tuttiSelezionati}>
              <Icon name={tuttiSelezionati ? 'close' : 'layers'} className="w-3.5 h-3.5" />
              {tuttiSelezionati ? 'Deseleziona tutto' : `Seleziona tutto (${selectedSfideCount})`}
            </button>
            <button type="button" onClick={toggleSelectionMode} className="ds-btn ds-btn-ghost ds-btn-sm">
              Annulla
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={onOpenBulkDelete}
              className="ds-btn ds-btn-danger ds-btn-sm"
            >
              <Icon name="trash" className="w-3.5 h-3.5" />
              Elimina
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default memo(SkillTreeToolbar);
