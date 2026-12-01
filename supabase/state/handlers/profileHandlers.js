// =====================================================================
// ArachnoForge — src/state/handlers/profileHandlers.js
// Gestori puri per profilo, impostazioni, protocolli, shop, Boss Fight,
// chiusura giornata, Web-Sling e import/reset.
// =====================================================================
import { createDefaultState, normalizeTomorrowPlan, MAX_DAY_CLOSURES, sanitizeSettings } from '../../data/defaultSchema.js';
import {
  computeStreakMultiplier,
  applyXpDelta,
  applyXpDeltaWithTokens,
  computeTotalBankedXp,
  LAST_STAND_SACRIFICE_RATE,
  DEFAULT_FOCUS_QUALITY,
  MAX_CARNAGE_MULTIPLIER
} from '../../utils/xpEngine.js';
import { getSkillDef, canUnlockSkill, computeSkillEffects } from '../../data/techTree.js';
import { WORK_MODE } from '../../utils/sintesiEngine.js';
import { nowIso, getDateKey, daysBetween } from '../../utils/dateUtils.js';
import { QUEST_EVENTS } from '../../utils/dailyPatrol.js';
import { isMaxCarnageActive, deactivateMaxCarnage, activateMaxCarnage } from '../../utils/maxCarnage.js';
import { canClaimWebSling, isHighTier } from '../../utils/webSling.js';
import {
  PROTOCOL_STAMINA_DAY_CAP,
  PROTOCOL_XP_DAY_CAP,
  PROTOCOL_MAX_XP,
  PROTOCOL_MAX_STAMINA,
  SIMULATION_MIN_MINUTES,
  pushLog,
  findMateria,
  todayFocusMinutes,
  applyCriticalAction,
  applyStudyDayStreak,
  applyQuestProgressAndProfile
} from '../reducerShared.js';
import { handleAddSimulazione } from './materieHandlers.js';

export function handleUpdateSettings(state, action) {
  return {
    ...state,
    settings: sanitizeSettings({ ...state.settings, ...action.payload }),
    combatLog: pushLog(state.combatLog, 'Parametri di sistema aggiornati.', 'CONFIG')
  };
}

export function handleApplyQuickQuest(state, action) {
  const quest = state.quickQuests.find((q) => q.id === action.payload.questId);
  if (!quest) return state;
  const usedToday = state.profile.dailyProtocolsCompletedToday || [];
  if (usedToday.includes(quest.id)) return state;
  const oggi = getDateKey();
  const stessoGiorno = state.profile.protocolDayKey === oggi;
  const staminaGia = stessoGiorno ? Number(state.profile.protocolStaminaToday) || 0 : 0;
  const xpGia = stessoGiorno ? Number(state.profile.protocolXpToday) || 0 : 0;
  const staminaGain = Math.max(0, Math.min(Number(quest.staminaReward) || 0, PROTOCOL_STAMINA_DAY_CAP - staminaGia, 100 - state.profile.stamina));
  const xpGain = Math.max(0, Math.min(Number(quest.xpReward) || 0, PROTOCOL_MAX_XP, PROTOCOL_XP_DAY_CAP - xpGia));
  let profile = {
    ...state.profile,
    stamina: state.profile.stamina + staminaGain,
    quickQuestsUsed: (state.profile.quickQuestsUsed || 0) + 1,
    dailyProtocolsCompletedToday: [...usedToday, quest.id],
    protocolDayKey: oggi,
    protocolStaminaToday: staminaGia + staminaGain,
    protocolXpToday: xpGia + xpGain
  };
  if (xpGain > 0) profile = applyXpDeltaWithTokens(profile, xpGain);
  const tetto = staminaGain < (Number(quest.staminaReward) || 0) || xpGain < (Number(quest.xpReward) || 0);
  return {
    ...state,
    profile,
    combatLog: pushLog(
      state.combatLog,
      `Daily Protocol "${quest.nome}" completato. +${staminaGain} Stamina${xpGain > 0 ? `, +${xpGain} XP` : ''}${tetto ? ' (tetto giornaliero dei protocolli)' : ''}.`,
      'REFUEL'
    )
  };
}

export function handleAddQuickQuest(state, action) {
  const nome = typeof action.payload?.nome === 'string' ? action.payload.nome.trim().slice(0, 60) : '';
  if (!nome) return state;
  const staminaReward = Math.max(0, Math.min(PROTOCOL_MAX_STAMINA, Math.round(Number(action.payload.staminaReward) || 0)));
  const xpReward = Math.max(0, Math.min(PROTOCOL_MAX_XP, Math.round(Number(action.payload.xpReward) || 0)));
  return {
    ...state,
    quickQuests: [...state.quickQuests, { id: `qq_${Date.now()}`, nome, staminaReward, xpReward }]
  };
}

export function handleResetStamina(state) {
  return {
    ...state,
    profile: {
      ...state.profile,
      stamina: 100,
      lastStaminaResetDate: nowIso(),
      dailyProtocolsCompletedToday: [],
      protocolStaminaToday: 0,
      protocolXpToday: 0
    },
    combatLog: pushLog(state.combatLog, 'Reset giornaliero (03:00): Stamina e Daily Protocols ripristinati.', 'SYSTEM')
  };
}

export function handleAddShopReward(state, action) {
  const nome = typeof action.payload?.nome === 'string' ? action.payload.nome.trim().slice(0, 80) : '';
  const costoXp = Math.round(Number(action.payload?.costoXp));
  if (!nome || !Number.isFinite(costoXp) || costoXp < 1) return state;
  return {
    ...state,
    shopRewards: [
      ...state.shopRewards,
      { id: `reward_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, nome, costoXp: Math.min(costoXp, 10000000) }
    ]
  };
}

export function handleRedeemShopReward(state, action) {
  const reward = state.shopRewards.find((r) => r.id === action.payload.id);
  if (!reward) return state;
  if (computeTotalBankedXp(state.profile) < reward.costoXp) return state;
  const profile = applyXpDelta(state.profile, -reward.costoXp);
  const inventory = [...state.inventory];
  const existingIdx = inventory.findIndex((i) => i.rewardId === reward.id);
  if (existingIdx >= 0) {
    inventory[existingIdx] = { ...inventory[existingIdx], quantity: inventory[existingIdx].quantity + 1 };
  } else {
    inventory.push({ id: `inv_${Date.now()}`, rewardId: reward.id, nome: reward.nome, quantity: 1 });
  }
  return {
    ...state,
    profile,
    inventory,
    combatLog: pushLog(state.combatLog, `Ricompensa riscattata: ${reward.nome} (-${reward.costoXp} XP). Aggiunta all'Inventario.`, 'SHOP')
  };
}

export function handleConsumeInventoryItem(state, action) {
  const item = state.inventory.find((i) => i.id === action.payload.id);
  if (!item) return state;
  const inventory =
    item.quantity > 1
      ? state.inventory.map((i) => (i.id === item.id ? { ...i, quantity: i.quantity - 1 } : i))
      : state.inventory.filter((i) => i.id !== item.id);
  return {
    ...state,
    inventory,
    combatLog: pushLog(state.combatLog, `Ricompensa consumata: ${item.nome}. Goditela, Cadetto.`, 'SHOP')
  };
}

export function handleBossFightResult(state, action) {
  const p = action.payload || {};
  const win = !!p.win;
  const hpRemaining = Math.max(0, Math.min(100, Number(p.hpRemaining) || 0));
  const totalSeconds = Math.max(0, Number(p.totalSeconds) || 0);
  const timeRemainingSeconds = Math.max(0, Number(p.timeRemainingSeconds) || 0);
  const elapsedSeconds = Number.isFinite(Number(p.elapsedSeconds)) ? Math.max(0, Number(p.elapsedSeconds)) : Math.max(0, totalSeconds - timeRemainingSeconds);
  const minuti = Math.floor(elapsedSeconds / 60);
  const materia = p.materiaId ? findMateria(state, p.materiaId) : null;
  const skillEffects = computeSkillEffects(state.profile.unlockedSkills);
  const isMaxCarnage = isMaxCarnageActive(state.profile);
  const streakMult = computeStreakMultiplier(state.profile.streak, skillEffects.streakThresholdBonus);
  let xpGain = 0;
  if (minuti >= SIMULATION_MIN_MINUTES) {
    xpGain = win ? minuti * 2.5 * (0.6 + (0.4 * hpRemaining) / 100) * streakMult : minuti * streakMult;
    if (isMaxCarnage) xpGain *= MAX_CARNAGE_MULTIPLIER;
    xpGain = Math.round(xpGain);
  }
  let profile = xpGain > 0 ? applyXpDeltaWithTokens(state.profile, xpGain) : state.profile;
  const key = getDateKey();
  const starLog = [
    ...state.starLog,
    {
      type: win ? 'BOSS_WIN' : 'BOSS_LOSS',
      dateKey: key,
      hpRemaining,
      xp: xpGain,
      timeRemainingSeconds,
      totalSeconds,
      elapsedSeconds,
      timestamp: nowIso(),
      materiaId: materia ? materia.id : null,
      materiaNome: materia ? materia.nome : p.materiaNome || null
    }
  ];
  if (minuti > 0) {
    const idx = starLog.findIndex((e) => e.type === 'FOCUS_MINUTES' && e.dateKey === key);
    if (idx >= 0) starLog[idx] = { ...starLog[idx], minutes: starLog[idx].minutes + minuti, xp: (starLog[idx].xp || 0) + xpGain };
    else starLog.push({ type: 'FOCUS_MINUTES', dateKey: key, minutes: minuti, xp: xpGain });
    starLog.push({
      type: 'FOCUS_SESSION',
      dateKey: key,
      minutes: minuti,
      xp: xpGain,
      hour: new Date().getHours(),
      timestamp: nowIso(),
      quality: DEFAULT_FOCUS_QUALITY,
      materiaId: materia ? materia.id : null,
      sfidaId: null,
      workMode: WORK_MODE.ESERCIZI,
      simulazione: true
    });
  }
  let materie = state.materie;
  if (materia && minuti > 0) {
    materie = materie.map((m) => (m.id === materia.id && (!m.sfide || m.sfide.length === 0) ? { ...m, focusMinutesLibere: (Number(m.focusMinutesLibere) || 0) + minuti } : m));
  }
  let combatLog = pushLog(
    state.combatLog,
    minuti < SIMULATION_MIN_MINUTES
      ? `Simulazione chiusa dopo ${minuti} min: sotto i ${SIMULATION_MIN_MINUTES} minuti non vale come prova d'esame, nessun XP.`
      : win
      ? `Simulazione superata${materia ? ` (${materia.nome})` : ''}: ${minuti} min sotto esame, ${hpRemaining} HP residui. +${xpGain} XP${isMaxCarnage ? ' [MAXIMUM CARNAGE x2]' : ''}.`
      : `Simulazione persa${materia ? ` (${materia.nome})` : ''} dopo ${minuti} min: +${xpGain} XP per l'allenamento.`,
    win ? 'SUCCESS' : 'DANGER'
  );
  let next = { ...state, profile, starLog, combatLog, materie };
  if (materia && Number.isFinite(Number(p.punteggioPct))) {
    next = handleAddSimulazione(next, {
      payload: {
        materiaId: materia.id,
        simulazione: { tipo: p.tipo === 'ORALE' ? 'ORALE' : 'SCRITTO', punteggioPct: Number(p.punteggioPct), voto: p.voto, durataMin: minuti, nota: p.nota, fonte: 'BOSS_FIGHT' }
      }
    });
  }
  profile = next.profile;
  combatLog = next.combatLog;
  if (minuti > 0) {
    const streakUpdate = applyStudyDayStreak(profile, combatLog, { todayMinutes: todayFocusMinutes(next.starLog, key), settings: state.settings });
    profile = streakUpdate.profile;
    combatLog = streakUpdate.combatLog;
  }
  let dailyPatrols = next.dailyPatrols;
  if (minuti >= SIMULATION_MIN_MINUTES) {
    const questUpdate = applyQuestProgressAndProfile(next, profile, combatLog, QUEST_EVENTS.BOSS_FIGHT_WIN, { minutes: minuti });
    profile = questUpdate.profile;
    combatLog = questUpdate.combatLog;
    dailyPatrols = questUpdate.dailyPatrols;
  }
  if (win && minuti >= SIMULATION_MIN_MINUTES) {
    const carnageUpdate = applyCriticalAction(profile, combatLog, true);
    profile = carnageUpdate.profile;
    combatLog = carnageUpdate.combatLog;
  }
  return { ...next, profile, combatLog, dailyPatrols };
}

export function handleUnlockTrophies(state, action) {
  const { ids, names } = action.payload;
  const newRecords = ids.map((id) => ({ id, unlockedAt: nowIso() }));
  const trophies = [...state.trophies, ...newRecords];
  let combatLog = state.combatLog;
  ids.forEach((id, i) => {
    const nome = (Array.isArray(names) && names[i]) || id;
    combatLog = pushLog(combatLog, `Trofeo sbloccato: ${nome}.`, 'TROPHY');
  });
  return { ...state, trophies, combatLog };
}

export function handleUnlockSkill(state, action) {
  const { skillId } = action.payload;
  const def = getSkillDef(skillId);
  const unlockedSkills = Array.isArray(state.profile.unlockedSkills) ? state.profile.unlockedSkills : [];
  if (!canUnlockSkill(def, unlockedSkills, state.profile.techTokens || 0)) return state;
  const profile = {
    ...state.profile,
    techTokens: state.profile.techTokens - def.cost,
    unlockedSkills: [...unlockedSkills, def.id]
  };
  return {
    ...state,
    profile,
    combatLog: pushLog(state.combatLog, `Skill Tree: "${def.title}" sbloccata (-${def.cost} Tech Token).`, 'SYSTEM')
  };
}

export function handleActivateMaxCarnage(state) {
  const esito = activateMaxCarnage(state.profile);
  if (!esito.ok) return state;
  let profile = { ...state.profile, ...esito.patch };
  let combatLog = state.combatLog;
  if (!profile.symbioteSuitUnlocked) {
    profile = { ...profile, symbioteSuitUnlocked: true };
    combatLog = pushLog(combatLog, 'Symbiote Suit sbloccata — disponibile in Karen OS Settings.', 'CARNAGE');
  }
  combatLog = pushLog(combatLog, 'MAXIMUM CARNAGE MODE ATTIVATA — per le prossime 2 ore gli XP raddoppiano. La Stamina scende come sempre: ascoltala.', 'CARNAGE');
  return { ...state, profile, combatLog };
}

export function handleCloseDay(state, action) {
  const p = action.payload || {};
  const dateKey = typeof p.dateKey === 'string' ? p.dateKey : getDateKey();
  const giaChiusa = (state.dayClosures || []).some((c) => c.dateKey === dateKey);
  const voce = {
    dateKey,
    minuti: Math.max(0, Math.round(Number(p.minuti) || 0)),
    obiettivoMin: Math.max(0, Math.round(Number(p.obiettivoMin) || 0)),
    energia: Number.isInteger(p.energia) && p.energia >= 1 && p.energia <= 5 ? p.energia : null,
    nota: typeof p.nota === 'string' ? p.nota.slice(0, 280) : ''
  };
  const dayClosures = [...(state.dayClosures || []).filter((c) => c.dateKey !== dateKey), voce]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(-MAX_DAY_CLOSURES);
  const tomorrowPlan = p.tomorrowPlan ? normalizeTomorrowPlan({ ...p.tomorrowPlan, createdAt: nowIso() }) : state.tomorrowPlan;
  let next = {
    ...state,
    dayClosures,
    tomorrowPlan,
    combatLog: pushLog(
      state.combatLog,
      `Giornata chiusa: ${voce.minuti} min di studio${voce.obiettivoMin ? ` su ${voce.obiettivoMin} previsti` : ''}.${tomorrowPlan ? ` Piano di domani pronto${tomorrowPlan.oraInizio ? `, si parte alle ${tomorrowPlan.oraInizio}` : ''}.` : ''}`,
      'SYSTEM'
    )
  };
  if (!giaChiusa) {
    const q = applyQuestProgressAndProfile(next, next.profile, next.combatLog, QUEST_EVENTS.DAY_CLOSED, {});
    next = { ...next, profile: q.profile, combatLog: q.combatLog, dailyPatrols: q.dailyPatrols };
  }
  return next;
}

export function handleWebSlingClaim(state, action) {
  if (!canClaimWebSling(state.profile)) return state;
  const { tier, pityTriggered } = action.payload;
  let profile = tier.xp > 0 ? applyXpDeltaWithTokens(state.profile, tier.xp) : state.profile;
  profile = {
    ...profile,
    webSlingLastClaimDateKey: getDateKey(),
    stamina: tier.restoreStamina ? 100 : profile.stamina,
    techTokens: (Number.isFinite(profile.techTokens) ? profile.techTokens : 0) + (tier.techTokens || 0),
    webSlingPityCounter: isHighTier(tier) ? 0 : (Number.isFinite(state.profile.webSlingPityCounter) ? state.profile.webSlingPityCounter : 0) + 1
  };
  const rewardParts = [`+${tier.xp} XP`];
  if (tier.restoreStamina) rewardParts.push('Stamina rigenerata al 100%');
  if (tier.techTokens > 0) rewardParts.push(`+${tier.techTokens} Tech Token`);
  return {
    ...state,
    profile,
    combatLog: pushLog(
      state.combatLog,
      `Daily Web-Sling — Forziere aperto: ${tier.label} (${tier.rarity})${pityTriggered ? ' [Spider-Sense della Fortuna — garanzia Pity attivata]' : ''}. ${rewardParts.join(', ')}.`,
      'REFUEL'
    )
  };
}

export function handleResetProfile() {
  const fresh = createDefaultState();
  return {
    ...fresh,
    combatLog: pushLog(fresh.combatLog, 'Reset totale eseguito: profilo riportato ai valori di default.', 'SYSTEM')
  };
}

export function handleLogReadinessSnapshot(state, action) {
  const { dateKey, band } = action.payload;
  if (!dateKey || state.profile.lastReadinessLogDateKey === dateKey) return state;
  const prevDateKey = state.profile.lastReadinessLogDateKey;
  const isConsecutive = !!prevDateKey && daysBetween(prevDateKey, dateKey) === 1;
  const profile = {
    ...state.profile,
    lastReadinessLogDateKey: dateKey,
    readinessLogDaysTotal: (state.profile.readinessLogDaysTotal || 0) + 1,
    readinessLogStreak: isConsecutive ? (state.profile.readinessLogStreak || 0) + 1 : 1,
    optimalReadinessDaysTotal: (state.profile.optimalReadinessDaysTotal || 0) + (band === 'OTTIMALE' ? 1 : 0)
  };
  return { ...state, profile };
}

export function handleSaveKarenWeekly(state, action) {
  const { weekKey, payload, generatedAt, weekClosed } = action.payload || {};
  if (typeof weekKey !== 'string' || !payload || typeof payload !== 'object') return state;
  const quando = typeof generatedAt === 'string' && Number.isFinite(Date.parse(generatedAt)) ? new Date(generatedAt).toISOString() : nowIso();
  return { ...state, karenWeekly: { weekKey, payload, savedAt: quando, weekClosed: weekClosed === true } };
}

export function handleLastStandSacrifice(state) {
  const sacrifice = Math.round(computeTotalBankedXp(state.profile) * LAST_STAND_SACRIFICE_RATE);
  let profile = applyXpDelta(state.profile, -sacrifice);
  profile = { ...profile, lastStandCount: (profile.lastStandCount || 0) + 1 };
  return {
    ...state,
    profile,
    combatLog: pushLog(state.combatLog, `LAST STAND! Sacrificati ${sacrifice} XP per sopravvivere a 1 HP.`, 'DANGER')
  };
}

export function handleDeactivateMaxCarnage(state) {
  return {
    ...state,
    profile: { ...state.profile, ...deactivateMaxCarnage() },
    combatLog: pushLog(state.combatLog, 'Maximum Carnage Mode esaurita. Il simbionte si ritira, in attesa della prossima carica.', 'CARNAGE')
  };
}
