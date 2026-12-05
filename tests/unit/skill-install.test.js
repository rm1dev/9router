// GitHub skill installer: URL parsing + a live folder install (network).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

let tempDir;
const originalDataDir = process.env.DATA_DIR;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-skill-install-"));
  process.env.DATA_DIR = tempDir;
  vi.resetModules();
});

afterEach(() => {
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
});

describe("parseSkillSource", () => {
  it("accepts shorthand, repo, tree, blob and raw URLs", async () => {
    const { parseSkillSource } = await import("@/lib/skills/installSkill.js");
    expect(parseSkillSource("remotion-dev/skills")).toMatchObject({ owner: "remotion-dev", repo: "skills", dir: "" });
    expect(parseSkillSource("https://github.com/remotion-dev/skills")).toMatchObject({ owner: "remotion-dev", repo: "skills", dir: "" });
    expect(parseSkillSource("https://github.com/remotion-dev/skills/tree/main/skills/remotion-markup"))
      .toMatchObject({ ref: "main", dir: "skills/remotion-markup" });
    expect(parseSkillSource("https://github.com/remotion-dev/skills/blob/main/skills/remotion-markup/SKILL.md"))
      .toMatchObject({ ref: "main", dir: "skills/remotion-markup" });
    expect(parseSkillSource("https://raw.githubusercontent.com/remotion-dev/skills/main/skills/remotion-markup/SKILL.md"))
      .toMatchObject({ ref: "main", dir: "skills/remotion-markup" });
  });

  it("rejects non-GitHub sources", async () => {
    const { parseSkillSource } = await import("@/lib/skills/installSkill.js");
    expect(() => parseSkillSource("http://github.com/a/b")).toThrow(/https/);
    expect(() => parseSkillSource("https://evil.example/a/b")).toThrow(/GitHub/);
    expect(() => parseSkillSource("")).toThrow();
  });
});

describe("installSkillFromGitHub", () => {
  it("installs a real multi-file skill folder and stores its files", async () => {
    const { installSkillFromGitHub, storeSkillFiles } = await import("@/lib/skills/installSkill.js");
    const installed = await installSkillFromGitHub("https://github.com/remotion-dev/skills/tree/main/skills/remotion-markup");

    expect(installed.name).toBe("remotion-markup");
    expect(installed.description).toBeTruthy();
    expect(installed.refs.length).toBeGreaterThan(5);
    expect(installed.content).toContain("## Reference files");
    expect(installed.content).toContain("- transitions.md");

    const files = await storeSkillFiles("skill-1", installed);
    expect(files.dir).toBe(path.join("skills", "skill-1"));
    expect(fs.existsSync(path.join(tempDir, files.dir, "SKILL.md"))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, files.dir, "transitions.md"))).toBe(true);
  }, 60000);

  it("finds the single skill under a repo root", async () => {
    const { installSkillFromGitHub } = await import("@/lib/skills/installSkill.js");
    const installed = await installSkillFromGitHub("https://github.com/remotion-dev/skills");
    expect(installed.name).toBe("remotion-markup");
  }, 60000);
});
