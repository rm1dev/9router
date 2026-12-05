// Harness-agnostic install: one skill copy, linked into every harness present on
// the machine; absent harnesses are skipped and never created.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

let tempDir;
const originalDataDir = process.env.DATA_DIR;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-harness-"));
  process.env.DATA_DIR = path.join(tempDir, "data");
  fs.mkdirSync(path.join(process.env.DATA_DIR, "skills", "skill-1"), { recursive: true });
  fs.writeFileSync(path.join(process.env.DATA_DIR, "skills", "skill-1", "SKILL.md"), "# hi");
  vi.resetModules();
});

afterEach(() => {
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
});

describe("syncSkillToHarnesses", () => {
  it("links into installed harnesses only", async () => {
    const { syncSkillToHarnesses, harnessSkillDir } = await import("@/lib/skills/syncHarnesses.js");
    const home = path.join(tempDir, "home");
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.mkdirSync(path.join(home, ".config", "opencode"), { recursive: true });

    const synced = await syncSkillToHarnesses("skill-1", { home });
    expect(synced.sort()).toEqual(["claude-code", "opencode"]);
    expect(fs.readFileSync(path.join(harnessSkillDir("claude-code", home), "skill-1", "SKILL.md"), "utf8")).toBe("# hi");
    expect(fs.existsSync(harnessSkillDir("cursor", home))).toBe(false);
    expect(fs.existsSync(path.join(home, ".gemini"))).toBe(false);
  });

  it("removes the links again on uninstall", async () => {
    const { syncSkillToHarnesses, unsyncSkillFromHarnesses, harnessSkillDir } = await import("@/lib/skills/syncHarnesses.js");
    const home = path.join(tempDir, "home2");
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    await syncSkillToHarnesses("skill-1", { home });
    expect(fs.existsSync(path.join(harnessSkillDir("claude-code", home), "skill-1"))).toBe(true);

    await unsyncSkillFromHarnesses("skill-1", { home });
    expect(fs.existsSync(path.join(harnessSkillDir("claude-code", home), "skill-1"))).toBe(false);
    expect(fs.existsSync(path.join(process.env.DATA_DIR, "skills", "skill-1", "SKILL.md"))).toBe(true);
  });
});
