// =============================================================================
// ArachnoForge — src/services/osBridgeClient.js (V49)
// Client wrapper for Supabase Edge Function `os-bridge` (Mode B: user JWT).
// Syncs thought parking, cognitive study load, and quick mental check-ins
// between ArachnoForge (jmtqixgtuavpjwkurakt) and Vitruvian.
// =============================================================================
import { supabase, SUPABASE_CONFIGURED } from '../utils/supabaseClient.js';

async function invokeBridge(action, payload) {
  if (!SUPABASE_CONFIGURED) return { ok: false, skipped: true };
  try {
    const { data, error } = await supabase.functions.invoke('os-bridge', {
      body: { action, payload }
    });
    if (error) return { ok: false, error: error.message || 'Errore bridge' };
    return data || { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Bridge non raggiungibile' };
  }
}

export function bridgeParkThought({ thoughtText, category = 'esame', intensity = null, linkedContext = null, externalId = null }) {
  return invokeBridge('park_thought', {
    external_id: externalId || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `af_${Date.now()}`),
    thought_text: thoughtText,
    category,
    intensity,
    linked_context: linkedContext,
    source_app: 'arachnoforge',
    status: 'parked'
  });
}

export function bridgeUpdateThought({ id, status = 'released', reframeNote = null, nextMicroAction = null, intensityAfter = null }) {
  return invokeBridge('update_thought', {
    id,
    status,
    reframe_note: reframeNote,
    next_micro_action: nextMicroAction,
    intensity_after: intensityAfter
  });
}

export function bridgeSyncCognitiveLoad(payload) {
  return invokeBridge('sync_cognitive', payload);
}

export function bridgeQuickMental(payload) {
  return invokeBridge('quick_mental', { ...payload, source_app: 'arachnoforge' });
}
