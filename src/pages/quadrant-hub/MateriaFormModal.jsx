import React from 'react';
import Modal from '../../components/Modal.jsx';
import Dropdown from '../../components/Dropdown.jsx';
import { Icon } from '../../components/Icons.jsx';
import { todayDateOnlyKey } from '../../utils/dateUtils.js';
import { formatNumber } from '../../utils/format.js';
import { CUSTOM_COURSE_ID, TIPO_PIANO, TIPO_PIANO_META, DIFFICULTY_SLIDER_LABELS } from '../../data/vanvitelliCourseMap.js';
import { MIN_VOTO, MAX_VOTO, LODE_VALUE } from '../../utils/gpaEngine.js';
import { BADGE, BTN_GHOST, BTN_PRIMARY, INPUT, LABEL } from '../../utils/designSystem.js';
import { TechSlider, ExamPassedToggle } from './TacticalControls.jsx';
import AppelliEditor from './AppelliEditor.jsx';

export default function MateriaFormModal({
  open,
  onClose,
  editingMateria,
  formCourseId,
  handleCourseChange,
  courseOptions,
  formCustomNome,
  setFormCustomNome,
  formCfu,
  setFormCfu,
  selectedCourse,
  formAnno,
  setFormAnno,
  formSemestre,
  setFormSemestre,
  semestreOptions,
  missingPrereqs,
  formTipoPiano,
  setFormTipoPiano,
  formAppelli,
  setFormAppelli,
  formTargetId,
  setFormTargetId,
  formFormato,
  setFormFormato,
  formDifficulty,
  setFormDifficulty,
  previewSpiderScore,
  formExamPassed,
  setFormExamPassed,
  formExamPassedDate,
  setFormExamPassedDate,
  formSenzaVoto,
  formVoto,
  setFormVoto,
  formLode,
  setFormLode,
  submitMateria
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingMateria ? `Modifica ${editingMateria.nome}` : 'Nuova materia'}
      maxWidth="max-w-xl"
    >
      <div className="space-y-5">
        <div>
          <label className={LABEL}>Corso</label>
          <Dropdown
            value={formCourseId}
            onChange={handleCourseChange}
            options={courseOptions}
            placeholder="Scegli dal piano di studi o una materia libera…"
            ariaLabel="Corso"
          />
          <p className="text-xs text-slate-500 mt-1.5">Piano di studi di Ingegneria Aerospaziale (Vanvitelli): CFU e anno si compilano da soli.</p>
        </div>

        {formCourseId === CUSTOM_COURSE_ID && (
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_120px] gap-3">
            <div>
              <label className={LABEL} htmlFor="wm-materia-nome">
                Nome della materia
              </label>
              <input
                id="wm-materia-nome"
                type="text"
                value={formCustomNome}
                onChange={(e) => setFormCustomNome(e.target.value)}
                className={INPUT}
                placeholder="Es. Corso a scelta libera"
              />
            </div>
            <div>
              <label className={LABEL} htmlFor="wm-materia-cfu">
                CFU
              </label>
              <input
                id="wm-materia-cfu"
                type="number"
                min={1}
                max={30}
                value={formCfu}
                onChange={(e) => setFormCfu(e.target.value)}
                className={`${INPUT} ds-num`}
              />
            </div>
          </div>
        )}

        {selectedCourse && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className={BADGE.blue}>{selectedCourse.cfu} CFU</span>
            <span className={BADGE.slate}>{selectedCourse.anno}° anno</span>
            {selectedCourse.semestre && selectedCourse.semestre !== '-' && (
              <span className={BADGE.slate}>
                {selectedCourse.semestre === '1-2' ? 'Annuale' : `${selectedCourse.semestre}° semestre`}
              </span>
            )}
          </div>
        )}

        {formCourseId && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-line bg-surface/50 p-3.5">
            <div>
              <span className={LABEL}>Anno di corso</span>
              <div className="ds-segmented w-full !grid grid-cols-6 gap-0.5" role="radiogroup" aria-label="Anno di corso">
                {[1, 2, 3, 4, 5, null].map((a) => {
                  const active = formAnno === a;
                  return (
                    <button
                      key={String(a)}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setFormAnno(a)}
                      className={`ds-segmented-btn !px-1 !text-xs ${active ? 'is-active' : ''}`}
                    >
                      {a ? `${a}°` : '—'}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <span className={LABEL}>Semestre</span>
              <div className="ds-segmented w-full !grid grid-cols-4 gap-0.5" role="radiogroup" aria-label="Semestre">
                {semestreOptions.map((opt) => {
                  const active = formSemestre === opt.value;
                  return (
                    <button
                      key={opt.value || 'none'}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setFormSemestre(opt.value)}
                      className={`ds-segmented-btn !px-1 !text-[11px] ${active ? 'is-active' : ''}`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {missingPrereqs.length > 0 && (
          <div className="rounded-xl border border-accent/35 bg-accent/[0.06] px-4 py-3 flex items-start gap-3">
            <Icon name="alertTriangle" className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-accent">Per l'esame servono prima: {missingPrereqs.map((c) => c.nome).join(', ')}.</p>
              <p className="text-[13px] text-slate-400 mt-0.5">
                Puoi comunque aggiungerla e prepararne gli appunti in anticipo: resta fuori dal planner automatico finché non le superi.
              </p>
            </div>
          </div>
        )}

        {formCourseId === CUSTOM_COURSE_ID && (
          <div>
            <span className={LABEL}>Nel piano di studi</span>
            <div className="ds-segmented w-full !grid grid-cols-2" role="radiogroup" aria-label="Tipo di esame nel piano">
              {[TIPO_PIANO.SCELTA, TIPO_PIANO.EXTRA].map((t) => (
                <button key={t} type="button" role="radio" aria-checked={formTipoPiano === t} onClick={() => setFormTipoPiano(t)} className="justify-center">
                  {TIPO_PIANO_META[t].label}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500 mt-1.5">
              Gli esami a scelta contano per la laurea fino a 18 CFU; i sovrannumerari restano fuori da media e CFU del piano.
            </p>
          </div>
        )}

        <div className="rounded-xl border border-line bg-surface/40 p-4">
          <AppelliEditor
            appelli={formAppelli}
            targetId={formTargetId}
            formato={formFormato}
            formatoBloccato={selectedCourse?.ungraded === true}
            onFormato={setFormFormato}
            onChange={({ appelli, targetId }) => {
              setFormAppelli(appelli);
              setFormTargetId(targetId);
            }}
          />
        </div>

        <div className="ds-well px-4 py-3.5">
          <TechSlider value={formDifficulty} onChange={setFormDifficulty} labels={DIFFICULTY_SLIDER_LABELS} accent="primary" />
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
          <span className="text-sm text-slate-400">Spider-Score risultante</span>
          <span className={BADGE.amber}>
            <Icon name="bolt" className="w-3 h-3" />
            {formatNumber(previewSpiderScore, 1)}
          </span>
        </div>

        <ExamPassedToggle
          checked={formExamPassed}
          onChange={() => {
            const next = !formExamPassed;
            setFormExamPassed(next);
            const target = formAppelli.find((a) => a.id === formTargetId) || null;
            const ultima = target ? target.orale || target.scritto : null;
            if (next && !formExamPassedDate && ultima && ultima <= todayDateOnlyKey()) {
              setFormExamPassedDate(ultima);
            }
          }}
        />

        {formExamPassed && (
          <div className="rounded-xl border border-line bg-surface/60 p-4 space-y-4">
            <p className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Icon name="chartBar" className="w-4 h-4 text-accent" />
              Voto e verbalizzazione
            </p>
            <div className={`grid grid-cols-1 gap-3 items-end ${formSenzaVoto ? '' : 'sm:grid-cols-[1fr_1fr_auto]'}`}>
              <div>
                <label className={LABEL} htmlFor="wm-materia-verbale">
                  Data di verbalizzazione
                </label>
                <input
                  id="wm-materia-verbale"
                  type="date"
                  value={formExamPassedDate}
                  onChange={(e) => setFormExamPassedDate(e.target.value)}
                  max={todayDateOnlyKey()}
                  className={INPUT}
                />
              </div>
              {!formSenzaVoto && (
                <div>
                  <label className={LABEL} htmlFor="wm-materia-voto">
                    Voto (18–30)
                  </label>
                  <input
                    id="wm-materia-voto"
                    type="number"
                    min={MIN_VOTO}
                    max={MAX_VOTO}
                    value={formVoto}
                    onChange={(e) => setFormVoto(e.target.value)}
                    placeholder="Es. 27"
                    className={`${INPUT} ds-num`}
                  />
                </div>
              )}
              {!formSenzaVoto && (
                <button
                  type="button"
                  onClick={() => setFormLode((v) => !v)}
                  disabled={Number(formVoto) !== LODE_VALUE}
                  aria-pressed={formLode && Number(formVoto) === LODE_VALUE}
                  className={`ds-btn h-[46px] ${formLode && Number(formVoto) === LODE_VALUE ? 'ds-btn-amber' : 'ds-btn-ghost'}`}
                  title={Number(formVoto) !== LODE_VALUE ? 'La lode si assegna solo con 30' : ''}
                >
                  <Icon name="trophy" className="w-4 h-4" />e lode
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {formSenzaVoto
                ? 'Idoneità: nessun voto, i CFU contano per la laurea ma non per la media.'
                : "La data è quella del verbale, non di oggi: alimenta lo storico della media e la stima del tempo di laurea. Senza voto l'esame resta fuori dalla media ponderata."}
            </p>
          </div>
        )}

        <p className="text-xs text-slate-500">Più CFU ha la materia, più XP vale ogni argomento che chiudi.</p>
        <div className="flex items-center justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={BTN_GHOST}>
            Annulla
          </button>
          <button
            type="button"
            disabled={!formCourseId || (formCourseId === CUSTOM_COURSE_ID && !formCustomNome.trim())}
            onClick={submitMateria}
            className={BTN_PRIMARY}
          >
            {editingMateria ? 'Salva modifiche' : 'Aggiungi materia'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
