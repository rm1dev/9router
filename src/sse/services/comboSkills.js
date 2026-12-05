// Combo skills: a combo carries an ordered array of skill ids whose body text is
// appended to each request's system prompt (the same injector the token-saver
// prompts use, so every wire format is handled). Fail-open: a lookup failure or
// a dangling id yields no injection instead of a broken request.
import { getComboByName, getSkills } from "@/lib/localDb";
import { isSkillStale, refreshSkillIfStale } from "@/lib/skills/skillSource.js";

const SEP = "\n\n";

export async function getComboSkillPrompt(comboName) {
  try {
    const ids = (await getComboByName(comboName))?.skills;
    if (!Array.isArray(ids) || ids.length === 0) return "";

    const skills = await getSkills();
    const byId = new Map(skills.map((s) => [s.id, s]));

    // A stale SKILL.md source is refreshed off the request path: this request uses
    // the cached body, the next one sees the update.
    for (const id of ids) {
      const skill = byId.get(id);
      if (skill && isSkillStale(skill)) {
        refreshSkillIfStale(id).catch(() => {});
      }
    }

    return ids
      .map((id) => byId.get(id)?.content?.trim())
      .filter(Boolean)
      .join(SEP);
  } catch {
    return "";
  }
}
