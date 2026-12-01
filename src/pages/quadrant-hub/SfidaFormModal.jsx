import React from 'react';
import Modal from '../../components/Modal.jsx';
import Dropdown from '../../components/Dropdown.jsx';
import { Icon } from '../../components/Icons.jsx';
import { BTN_GHOST, BTN_SECONDARY, INPUT, LABEL } from '../../utils/designSystem.js';
import { FontiEditor } from './ForgiaAppunti.jsx';

export default function SfidaFormModal({
  open,
  onClose,
  selectedMateria,
  selectedSfide,
  sfidaNome,
  setSfidaNome,
  sfidaObiettivo,
  setSfidaObiettivo,
  sfidaOreStimate,
  setSfidaOreStimate,
  sfidaEserciziMinimi,
  setSfidaEserciziMinimi,
  sfidaDifficulty,
  setSfidaDifficulty,
  difficultyOptions,
  sfidaParentId,
  setSfidaParentId,
  sfidaFonti,
  setSfidaFonti,
  sfidaPagine,
  setSfidaPagine,
  sfidaAppuntiCompleti,
  setSfidaAppuntiCompleti,
  sfidaPreviste,
  setSfidaPreviste,
  calibration,
  submitSfida,
  submitSfidaAndContinue
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={selectedMateria ? `Nuovo argomento · ${selectedMateria.nome}` : 'Nuovo argomento'}
      maxWidth="max-w-lg"
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submitSfida();
        }}
      >
        <div>
          <label className={LABEL} htmlFor="wm-sfida-nome">
            Titolo
          </label>
          <input
            id="wm-sfida-nome"
            type="text"
            value={sfidaNome}
            onChange={(e) => setSfidaNome(e.target.value)}
            className={INPUT}
            placeholder="Es. Equazioni di Navier-Stokes"
            autoFocus
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="wm-sfida-obiettivo">
            Obiettivo <span className="text-slate-500 font-normal">(facoltativo)</span>
          </label>
          <textarea
            id="wm-sfida-obiettivo"
            value={sfidaObiettivo}
            onChange={(e) => setSfidaObiettivo(e.target.value)}
            rows={2}
            className={`${INPUT} resize-none`}
            placeholder="Cosa vuol dire averlo chiuso? Es. saper ricavare le equazioni e risolvere gli esercizi tipo"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={LABEL} htmlFor="wm-sfida-ore">
              Ore previste
            </label>
            <input
              id="wm-sfida-ore"
              type="number"
              min={0.5}
              step={0.5}
              value={sfidaOreStimate}
              onChange={(e) => setSfidaOreStimate(e.target.value)}
              className={`${INPUT} ds-num`}
            />
          </div>
          <div>
            <label className={LABEL} htmlFor="wm-sfida-esercizi">
              Esercizi minimi
            </label>
            <input
              id="wm-sfida-esercizi"
              type="number"
              min={0}
              max={500}
              value={sfidaEserciziMinimi}
              onChange={(e) => setSfidaEserciziMinimi(e.target.value)}
              placeholder="0 (solo teoria)"
              className={`${INPUT} ds-num`}
            />
          </div>
          <div>
            <label className={LABEL}>Difficoltà</label>
            <Dropdown value={sfidaDifficulty} onChange={setSfidaDifficulty} options={difficultyOptions} ariaLabel="Difficoltà" />
          </div>
        </div>

        <div>
          <label className={LABEL}>Dentro a</label>
          <Dropdown
            value={sfidaParentId}
            onChange={setSfidaParentId}
            placeholder="Nessuno: argomento principale"
            ariaLabel="Argomento padre"
            options={[
              { value: '', label: 'Nessuno: argomento principale' },
              ...selectedSfide.map((s) => ({ value: s.id, label: s.nome }))
            ]}
          />
          <p className="text-xs text-slate-500 mt-1.5">
            Scegli un argomento esistente per farne un sotto-argomento: quello diventa un Boss e si chiude per ultimo.
          </p>
        </div>

        <FontiEditor
          fonti={sfidaFonti}
          onFontiChange={setSfidaFonti}
          pagineAppunti={sfidaPagine}
          onPagineAppuntiChange={setSfidaPagine}
          appuntiCompleti={sfidaAppuntiCompleti}
          onAppuntiCompletiChange={setSfidaAppuntiCompleti}
          pagineAppuntiPreviste={sfidaPreviste}
          onPagineAppuntiPrevisteChange={setSfidaPreviste}
          calibration={calibration}
          oreStimate={sfidaOreStimate}
        />

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-1">
          <button type="button" onClick={submitSfidaAndContinue} disabled={!sfidaNome.trim()} className={BTN_GHOST}>
            Aggiungi e scrivi il prossimo
          </button>
          <button type="submit" disabled={!sfidaNome.trim()} className={BTN_SECONDARY}>
            <Icon name="plus" className="w-4 h-4" />
            Aggiungi argomento
          </button>
        </div>
      </form>
    </Modal>
  );
}
