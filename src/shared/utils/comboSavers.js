// Per-combo token-saver overrides. Only enabled entries are stored, so a combo
// with no overrides keeps the global setting untouched.
import { CAVEMAN_LEVELS } from "open-sse/rtk/cavemanPrompts.js";
import { PONYTAIL_LEVELS } from "open-sse/rtk/ponytailPrompt.js";

export const COMBO_SAVERS = {
  caveman: { label: "Caveman", levels: Object.values(CAVEMAN_LEVELS), defaultLevel: "full" },
  ponytail: { label: "Ponytail", levels: Object.values(PONYTAIL_LEVELS), defaultLevel: "full" },
};

export function normalizeComboSavers(value) {
  const out = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [key, def] of Object.entries(COMBO_SAVERS)) {
    const entry = value[key];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    if (entry.enabled !== true) continue;
    out[key] = { enabled: true, level: def.levels.includes(entry.level) ? entry.level : def.defaultLevel };
  }
  return out;
}
