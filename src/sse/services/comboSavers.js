// Per-combo token-saver overrides. A combo may switch Caveman / Ponytail on for
// only its own traffic; the global settings stay untouched. Fail-open: a lookup
// error yields no overrides, i.e. exactly the previous behaviour.
import { getComboByName } from "@/lib/localDb";
import { normalizeComboSavers } from "@/shared/utils/comboSavers.js";

export async function getComboSavers(comboName) {
  try {
    return normalizeComboSavers((await getComboByName(comboName))?.savers);
  } catch {
    return {};
  }
}
