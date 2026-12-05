// Harness-agnostic skill install: 9Router keeps one copy per skill in
// DATA_DIR/skills/<id>/ and links it into every supported agent's skills folder.
// A combo carries the skill, so the harness is never part of the install step.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

// Mirrors vercel-labs/skills docs/agents.md (project path + global path).
// Only harnesses 9Router can configure from the CLI Tools page are listed.
export const HARNESS_SKILL_DIRS = {
  "claude-code": { label: "Claude Code", global: [".claude", "skills"] },
  codex: { label: "Codex", global: [".agents", "skills"] },
  cursor: { label: "Cursor", global: [".cursor", "skills"] },
  opencode: { label: "OpenCode", global: [".config", "opencode", "skills"] },
  "gemini-cli": { label: "Gemini CLI", global: [".gemini", "skills"] },
  "qwen-code": { label: "Qwen Code", global: [".qwen", "skills"] },
  cline: { label: "Cline", global: [".agents", "skills"] },
  "kilo-code": { label: "Kilo Code", global: [".kilo", "skills"] },
  kiro: { label: "Kiro", global: [".kiro", "skills"] },
  windsurf: { label: "Windsurf", global: [".codeium", "windsurf", "skills"] },
  amp: { label: "Amp", global: [".config", "agents", "skills"] },
  droid: { label: "Droid", global: [".factory", "skills"] },
  crush: { label: "Crush", global: [".config", "crush", "skills"] },
  goose: { label: "Goose", global: [".config", "goose", "skills"] },
  openhands: { label: "OpenHands", global: [".openhands", "skills"] },
  roo: { label: "Roo Code", global: [".roo", "skills"] },
  zed: { label: "Zed", global: [".agents", "skills"] },
  hermes: { label: "Hermes", global: [".hermes", "skills"] },
};

export function harnessSkillDir(harness, home = os.homedir()) {
  const entry = HARNESS_SKILL_DIRS[harness];
  if (!entry) throw new Error("Unknown harness: " + harness);
  return path.join(home, ...entry.global);
}

// Symlink (or copy on Windows/EXDEV) the skill folder into every harness that is
// already present on this machine. Missing harnesses are skipped, never created.
export async function syncSkillToHarnesses(skillId, { home = os.homedir(), harnesses } = {}) {
  const source = path.join(process.env.DATA_DIR || path.join(home, ".9router"), "skills", skillId);
  const targets = harnesses?.length ? harnesses : Object.keys(HARNESS_SKILL_DIRS);
  const synced = [];
  for (const harness of targets) {
    const root = path.dirname(harnessSkillDir(harness, home));
    try {
      await fs.access(root);
    } catch {
      continue; // harness not installed here
    }
    const dest = path.join(harnessSkillDir(harness, home), skillId);
    try {
      await fs.rm(dest, { recursive: true, force: true });
      await fs.symlink(source, dest, "dir");
      synced.push(harness);
    } catch {
      try {
        await fs.cp(source, dest, { recursive: true });
        synced.push(harness);
      } catch { /* fail-open: the dashboard copy stays authoritative */ }
    }
  }
  return synced;
}

export async function unsyncSkillFromHarnesses(skillId, { home = os.homedir() } = {}) {
  for (const harness of Object.keys(HARNESS_SKILL_DIRS)) {
    await fs.rm(path.join(harnessSkillDir(harness, home), skillId), { recursive: true, force: true }).catch(() => {});
  }
}
