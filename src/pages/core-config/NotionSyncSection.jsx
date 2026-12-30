import React, { useMemo, useState } from 'react';
import { Section } from './CorePrimitives.jsx';
import { Icon } from '../../components/Icons.jsx';
import { useArachnoForge } from '../../context/ArachnoForgeContext.jsx';
import { NOTION_COURSE_META, NOTION_EXAM_SNAPSHOT } from '../../data/notionUniversitySeed.js';
import { BTN_PRIMARY, BTN_SECONDARY, BADGE } from '../../utils/designSystem.js';

/**
 * V56 — Sincronizzazione 100% non-distruttiva dei metadati esportati da Notion
 * (Docenti, Link Schede Corso `ingegneria.unicampania.it` ed esami superati mancanti).
 */
export default function NotionSyncSection() {
  const { state, actions, pushToast } = useArachnoForge();
  const [confirmPassed, setConfirmPassed] = useState(false);

  const preview = useMemo(() => {
    const materie = Array.isArray(state?.materie) ? state.materie : [];
    let missingMeta = 0;
    let missingPassed = 0;
    const snapMap = new Map(NOTION_EXAM_SNAPSHOT.map((s) => [s.courseId, s]));

    materie.forEach((m) => {
      if (!m || !m.courseId) return;
      const meta = NOTION_COURSE_META[m.courseId];
      if (meta && ((!m.professore && meta.professore) || (!m.schedaUrl && meta.schedaUrl))) {
        missingMeta++;
      }
      const snap = snapMap.get(m.courseId);
      if (snap && snap.stato === 'Superato' && !m.examPassed) {
        missingPassed++;
      }
    });

    return { missingMeta, missingPassed };
  }, [state?.materie]);

  const handleSyncMeta = () => {
    actions.syncNotionMetadata({ includePassedExams: false });
    pushToast('Docenti e link schede corso sincronizzati da Notion.', 'success');
  };

  const handleSyncWithExams = () => {
    actions.syncNotionMetadata({ includePassedExams: true });
    setConfirmPassed(false);
    pushToast('Allineamento Notion completato (solo campi mancanti).', 'success');
  };

  return (
    <Section
      id="cfg-notion"
      icon="book"
      title="Integrazione Piano Notion"
      subtitle="Arricchisci le materie con docenti ufficiali, link alle schede corso Vanvitelli e stato esami senza sovrascrivere i tuoi progressi."
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className={preview.missingMeta > 0 ? BADGE.amber : BADGE.green}>
            {preview.missingMeta > 0
              ? `${preview.missingMeta} materie da arricchire`
              : 'Docenti e link già completi'}
          </span>
          <span className={preview.missingPassed > 0 ? BADGE.blue : BADGE.slate}>
            {preview.missingPassed > 0
              ? `${preview.missingPassed} esami superati mancanti`
              : 'Esami superati già allineati'}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={handleSyncMeta} className={BTN_SECONDARY}>
            <Icon name="link" className="w-4 h-4 text-secondary" />
            Sincronizza Docenti & Link Schede
          </button>

          {preview.missingPassed > 0 && !confirmPassed && (
            <button type="button" onClick={() => setConfirmPassed(true)} className={BTN_PRIMARY}>
              <Icon name="check" className="w-4 h-4" />
              Importa Esami Superati mancanti (Notion)
            </button>
          )}
        </div>

        {confirmPassed && (
          <div className="rounded-xl border border-accent/40 bg-accent/[0.08] p-3 text-xs space-y-2">
            <p className="text-slate-200">
              Verranno segnati come superati solo gli esami ancora aperti presenti nello snapshot Notion (senza toccare voti o date già inseriti).
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={handleSyncWithExams} className={BTN_PRIMARY}>
                Conferma importazione
              </button>
              <button type="button" onClick={() => setConfirmPassed(false)} className={BTN_SECONDARY}>
                Annulla
              </button>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}
