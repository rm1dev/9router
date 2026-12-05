// Combo skills: ordered skill bodies ride in the system prompt; dangling ids are skipped.
// Combo savers: per-combo Caveman/Ponytail overrides replace the global switch.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

let tempDir;
const originalDataDir = process.env.DATA_DIR;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-combo-skills-"));
  process.env.DATA_DIR = tempDir;
  delete global._dbAdapter;
  vi.resetModules();
});

afterEach(() => {
  try { global._dbAdapter?.instance?.close?.(); } catch {}
  delete global._dbAdapter;
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
});

async function seed() {
  const skills = await import("@/lib/db/repos/skillsRepo.js");
  const combos = await import("@/lib/db/repos/combosRepo.js");
  const { getComboSkillPrompt } = await import("@/sse/services/comboSkills.js");

  const first = await skills.createSkill({ name: "first", content: "Always run lint." });
  const second = await skills.createSkill({ name: "second", content: "Prefer stdlib." });
  const combo = await combos.createCombo({ name: "c1", models: ["oc/x"], skills: [second.id, first.id] });
  return { skills, combos, getComboSkillPrompt, first, second, combo };
}

describe("combo skills", () => {
  it("keeps the stored order and skips dangling ids", async () => {
    const { combos, getComboSkillPrompt, first, combo } = await seed();
    expect(await getComboSkillPrompt("c1")).toBe("Prefer stdlib.\n\nAlways run lint.");

    await combos.updateCombo(combo.id, { skills: ["ghost-id", first.id] });
    expect(await getComboSkillPrompt("c1")).toBe("Always run lint.");
  });

  it("dedupes ids and reports an empty prompt for a combo without skills", async () => {
    const { combos, getComboSkillPrompt, first } = await seed();
    const plain = await combos.createCombo({ name: "plain", models: ["oc/x"], skills: [first.id, first.id, ""] });
    expect(plain.skills).toEqual([first.id]);

    const bare = await combos.createCombo({ name: "bare", models: ["oc/x"] });
    expect(bare.skills).toEqual([]);
    expect(await getComboSkillPrompt("bare")).toBe("");
    expect(await getComboSkillPrompt("does-not-exist")).toBe("");
  });

  it("updates a skill body without touching the combo link", async () => {
    const { skills, combos, getComboSkillPrompt, first, combo } = await seed();
    await skills.updateSkill(first.id, { content: "Run tests too." });
    expect(await getComboSkillPrompt("c1")).toBe("Prefer stdlib.\n\nRun tests too.");
    expect((await combos.getComboById(combo.id)).skills).toEqual([combo.skills[0], first.id]);
  });
});

describe("skill sources", () => {
  it("flags a URL-backed skill stale only after the TTL", async () => {
    const { isSkillStale, SKILL_SOURCE_TTL_MS } = await import("@/lib/skills/skillSource.js");
    const now = Date.parse("2026-01-02T00:00:00.000Z");
    expect(isSkillStale({ sourceUrl: "", fetchedAt: "" }, now)).toBe(false);
    expect(isSkillStale({ sourceUrl: "https://x/y.md", fetchedAt: "" }, now)).toBe(true);
    expect(isSkillStale({ sourceUrl: "https://x/y.md", fetchedAt: new Date(now - 1000).toISOString() }, now)).toBe(false);
    expect(isSkillStale({ sourceUrl: "https://x/y.md", fetchedAt: new Date(now - SKILL_SOURCE_TTL_MS - 1).toISOString() }, now)).toBe(true);
  });

  it("rejects non-http sources and private hosts before any network call", async () => {
    const { fetchSkillSource } = await import("@/lib/skills/skillSource.js");
    await expect(fetchSkillSource("file:///etc/passwd")).rejects.toThrow(/http/);
    await expect(fetchSkillSource("http://127.0.0.1:20128/api/skills")).rejects.toThrow(/internal host/);
    await expect(fetchSkillSource("http://169.254.169.254/latest/meta-data")).rejects.toThrow(/internal host/);
  });

  it("keeps the cached body when a refresh fails", async () => {
    const { skills, combos } = await seed();
    const { refreshSkillIfStale } = await import("@/lib/skills/skillSource.js");
    const linked = await skills.createSkill({ name: "linked", content: "cached body", sourceUrl: "http://127.0.0.1:1/skill.md" });
    const { skill, refreshed, error } = await refreshSkillIfStale(linked.id, { force: true });
    expect(refreshed).toBe(false);
    expect(error).toMatch(/internal host/);
    expect(skill.content).toBe("cached body");
    expect((await combos.getCombos()).length).toBeGreaterThan(0);
  });
});

describe("combo savers", () => {
  it("keeps only enabled entries with a valid level", async () => {
    const { combos } = await seed();
    const { getComboSavers } = await import("@/sse/services/comboSavers.js");
    const { normalizeComboSavers } = await import("@/shared/utils/comboSavers.js");

    const combo = await combos.createCombo({
      name: "saver-combo",
      models: ["oc/x"],
      savers: { ponytail: { enabled: true, level: "ultra" }, caveman: { enabled: false, level: "lite" } },
    });
    expect(combo.savers).toEqual({ ponytail: { enabled: true, level: "ultra" } });
    expect(await getComboSavers("saver-combo")).toEqual({ ponytail: { enabled: true, level: "ultra" } });

    await combos.updateCombo(combo.id, { savers: { caveman: { enabled: true, level: "bogus" } } });
    expect(await getComboSavers("saver-combo")).toEqual({ caveman: { enabled: true, level: "full" } });

    expect(normalizeComboSavers(null)).toEqual({});
    expect(normalizeComboSavers([])).toEqual({});
    expect(await getComboSavers("missing-combo")).toEqual({});
  });
});
