// =====================================================================
// ArachnoForge — src/state/v46Handlers.js
// Gestori puri V46:
//  - Fonti ereditate Padre <-> Figli (`UPDATE_INHERITED_FONTI`)
//  - Distribuzione / Accorpamento risorse Boss (`TRANSFER_BOSS_RESOURCES`, `RESTORE_BOSS_TRANSFER`)
//  - Collegamenti bidirezionali tra nodi (`LINK_RELATED_NODE`, `UNLINK_RELATED_NODE`)
//  - Promemoria d'esame ("Da ricordare") (`ADD/PIN/DONE/DELETE_EXAM_REMINDER`)
//  - Autopilot "Giornata No / Ricalibra" (`SET_RECOVERY_DAY`)
// =====================================================================
import { normalizeFonti, nodeSources, nodeNotes } from '../utils/sintesiEngine.js';
import { sanitizeSettings } from '../data/defaultSchema.js';
import { nowIso, isValidDateKey } from '../utils/dateUtils.js';
import { findMateria, updateMateriaSfide, appendCapped, pushLog, MAX_SINTESI_MANUALE } from './reducerShared.js';

export function handleUpdateInheritedFonti(state, action) {
  const { materiaId, ownerSfidaId, childSfidaId = null, fonti, pagineAppunti, appuntiCompleti } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !ownerSfidaId) return state;
  const owner = materia.sfide.find((s) => s && s.id === ownerSfidaId);
  if (!owner) return state;

  const at = nowIso();
  const nextFonti = Array.isArray(fonti) ? normalizeFonti(fonti) : owner.fonti;
  const nextAppunti = Number.isFinite(Number(pagineAppunti)) ? Math.max(0, Math.round(Number(pagineAppunti))) : owner.pagineAppunti;
  const nextCompleti = typeof appuntiCompleti === 'boolean' ? appuntiCompleti : owner.appuntiCompleti;

  const nextOwnerDraft = { ...owner, fonti: nextFonti, pagineAppunti: nextAppunti, appuntiCompleti: nextCompleti };
  const pagineDelta = Math.max(0, nodeSources(nextOwnerDraft).fatte - nodeSources(owner).fatte);
  const appuntiDelta = Math.max(0, nodeNotes(nextOwnerDraft).attuali - nodeNotes(owner).attuali);
  const advanced = pagineDelta + appuntiDelta > 0 || (!owner.appuntiCompleti && nextCompleti);

  const nextState = updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) => {
      if (!s) return s;
      if (s.id === owner.id) {
        return {
          ...nextOwnerDraft,
          ...(advanced
            ? {
                sintesiAggiornataAt: at,
                sintesiManuale:
                  pagineDelta + appuntiDelta > 0
                    ? appendCapped(s.sintesiManuale, { at, pagine: pagineDelta, appunti: appuntiDelta }, MAX_SINTESI_MANUALE)
                    : s.sintesiManuale || []
              }
            : {})
        };
      }
      if (childSfidaId && s.id === childSfidaId && advanced) {
        return { ...s, sintesiAggiornataAt: at };
      }
      return s;
    })
  );

  return {
    ...nextState,
    combatLog:
      pagineDelta > 0 || appuntiDelta > 0
        ? pushLog(
            nextState.combatLog,
            `Fonti capitolo aggiornate su "${owner.nome}"${pagineDelta > 0 ? `: +${pagineDelta} pag.` : ''}${appuntiDelta > 0 ? ` (+${appuntiDelta} appunti)` : ''}.`,
            'HUB'
          )
        : nextState.combatLog
  };
}

export function handleTransferBossResources(state, action) {
  const { materiaId, nextSfide, summary, direction = 'distribute' } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !Array.isArray(nextSfide)) return state;
  const actionLabel = direction === 'consolidate' ? 'accorpate sul capitolo padre' : 'distribuite sui sotto-argomenti';
  const parts = [];
  if (summary?.movedPages > 0) parts.push(`${summary.movedPages} pagine fonte`);
  if (summary?.movedTheoryPages > 0) parts.push(`${summary.movedTheoryPages} pagine teoria`);
  if (summary?.movedEx > 0) parts.push(`${summary.movedEx} esercizi target`);
  return {
    ...updateMateriaSfide(state, materiaId, () => nextSfide),
    combatLog: pushLog(
      state.combatLog,
      `Risorse ${actionLabel} in ${materia.nome}${parts.length > 0 ? ` (${parts.join(' · ')})` : ''}.`,
      'HUB'
    )
  };
}

export function handleRestoreBossTransfer(state, action) {
  const { materiaId, previousSfide } = action.payload || {};
  const materia = findMateria(state, materiaId);
  if (!materia || !Array.isArray(previousSfide)) return state;
  return {
    ...updateMateriaSfide(state, materiaId, () => previousSfide),
    combatLog: pushLog(state.combatLog, `Trasferimento risorse annullato in ${materia.nome}.`, 'SYSTEM')
  };
}

export function handleLinkRelatedNode(state, action) {
  const { sourceMateriaId, sourceSfidaId, targetMateriaId, targetSfidaId, label = '' } = action.payload || {};
  if (!sourceMateriaId || !sourceSfidaId || !targetMateriaId || !targetSfidaId) return state;
  if (sourceMateriaId === targetMateriaId && sourceSfidaId === targetSfidaId) return state;
  const sourceMateria = findMateria(state, sourceMateriaId);
  const targetMateria = findMateria(state, targetMateriaId);
  const sourceNode = sourceMateria?.sfide?.find((s) => s && s.id === sourceSfidaId);
  const targetNode = targetMateria?.sfide?.find((s) => s && s.id === targetSfidaId);
  if (!sourceNode || !targetNode) return state;

  const existing = Array.isArray(sourceNode.relatedNodes) ? sourceNode.relatedNodes : [];
  if (existing.some((r) => r.materiaId === targetMateriaId && r.sfidaId === targetSfidaId)) return state;

  const entry = { materiaId: targetMateriaId, sfidaId: targetSfidaId, label: String(label || '').trim().slice(0, 80) };
  const nextState = updateMateriaSfide(state, sourceMateriaId, (sfide) =>
    sfide.map((s) => (s.id === sourceSfidaId ? { ...s, relatedNodes: [...existing, entry].slice(0, 12) } : s))
  );
  return {
    ...nextState,
    combatLog: pushLog(nextState.combatLog, `Collegamento creato: "${sourceNode.nome}" → "${targetNode.nome}".`, 'HUB')
  };
}

export function handleUnlinkRelatedNode(state, action) {
  const { sourceMateriaId, sourceSfidaId, targetMateriaId, targetSfidaId } = action.payload || {};
  if (!sourceMateriaId || !sourceSfidaId) return state;
  return updateMateriaSfide(state, sourceMateriaId, (sfide) =>
    sfide.map((s) =>
      s.id === sourceSfidaId
        ? {
            ...s,
            relatedNodes: (Array.isArray(s.relatedNodes) ? s.relatedNodes : []).filter(
              (r) => !(r.materiaId === targetMateriaId && r.sfidaId === targetSfidaId)
            )
          }
        : s
    )
  );
}

export function handleAddExamReminder(state, action) {
  const { materiaId, sfidaId, text, pinned = true } = action.payload || {};
  const cleanText = typeof text === 'string' ? text.trim().slice(0, 280) : '';
  const materia = findMateria(state, materiaId);
  const target = materia?.sfide?.find((s) => s && s.id === sfidaId);
  if (!target || !cleanText) return state;

  const reminder = {
    id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    text: cleanText,
    createdAt: nowIso(),
    pinned: pinned === true,
    done: false
  };
  const nextState = updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) => (s.id === sfidaId ? { ...s, examReminders: appendCapped(s.examReminders, reminder, 30) } : s))
  );
  return {
    ...nextState,
    combatLog: pushLog(nextState.combatLog, `Nota d'esame salvata in "${target.nome}": ${cleanText.slice(0, 70)}${cleanText.length > 70 ? '…' : ''}`, 'HUB')
  };
}

export function handleToggleExamReminderPin(state, action) {
  const { materiaId, sfidaId, reminderId } = action.payload || {};
  return updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) =>
      s.id === sfidaId
        ? {
            ...s,
            examReminders: (Array.isArray(s.examReminders) ? s.examReminders : []).map((r) =>
              r.id === reminderId ? { ...r, pinned: !r.pinned } : r
            )
          }
        : s
    )
  );
}

export function handleToggleExamReminderDone(state, action) {
  const { materiaId, sfidaId, reminderId } = action.payload || {};
  return updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) =>
      s.id === sfidaId
        ? {
            ...s,
            examReminders: (Array.isArray(s.examReminders) ? s.examReminders : []).map((r) =>
              r.id === reminderId ? { ...r, done: !r.done } : r
            )
          }
        : s
    )
  );
}

export function handleDeleteExamReminder(state, action) {
  const { materiaId, sfidaId, reminderId } = action.payload || {};
  return updateMateriaSfide(state, materiaId, (sfide) =>
    sfide.map((s) =>
      s.id === sfidaId
        ? { ...s, examReminders: (Array.isArray(s.examReminders) ? s.examReminders : []).filter((r) => r.id !== reminderId) }
        : s
    )
  );
}

export function handleSetRecoveryDay(state, action) {
  const key = isValidDateKey(action.payload?.dateKey) ? action.payload.dateKey : null;
  const settings = sanitizeSettings({ ...state.settings, recoveryDayKey: key });
  return {
    ...state,
    settings,
    combatLog: pushLog(
      state.combatLog,
      key ? `Autopilot: giornata leggera attivata per il ${key} (carico ridotto e ricalibrato sulla settimana).` : 'Autopilot: capacità odierna ripristinata al 100%.',
      'SYSTEM'
    )
  };
}
