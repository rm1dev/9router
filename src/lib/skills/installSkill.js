// Install an agent skill from GitHub: a repo, a tree URL, or a folder inside it.
// Downloads the folder's text files into DATA_DIR/skills/<id>/ and stores the
// SKILL.md body as the skill content, so the request path never touches the network.
import fs from "node:fs/promises";
import path from "node:path";
import { getDataDir } from "@/lib/dataDir.js";

const GITHUB_API = "https://api.github.com";
const MAX_FILES = 200;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_TOTAL_BYTES = 2 * 1024 * 1024;
const MAX_SKILL_MD = 200_000;
const FETCH_TIMEOUT_MS = 20_000;
const TEXT_EXT = new Set([".md", ".mdx", ".txt", ".json", ".yaml", ".yml", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".css", ".html", ".csv", ".geojson", ".svg"]);
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build"]);

export class SkillInstallError extends Error {}

// Accepts "owner/repo", "https://github.com/owner/repo",
// ".../tree/<ref>/<path>", ".../blob/<ref>/<path>/SKILL.md" and a
// raw.githubusercontent.com SKILL.md URL.
export function parseSkillSource(input) {
  const raw = String(input || "").trim();
  if (!raw) throw new SkillInstallError("Enter a GitHub repo or folder URL");

  const shorthand = raw.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (shorthand) return { owner: shorthand[1], repo: shorthand[2], ref: null, dir: "" };

  let url;
  try { url = new URL(raw); } catch { throw new SkillInstallError("Not a GitHub URL"); }
  if (url.protocol !== "https:") throw new SkillInstallError("Only https GitHub URLs are supported");

  const parts = url.pathname.split("/").filter(Boolean);
  const host = url.hostname.toLowerCase();
  if (host === "raw.githubusercontent.com") {
    const [owner, repo, ref, ...rest] = parts;
    if (!owner || !repo || !ref || rest.length === 0) throw new SkillInstallError("URL does not point at a skill folder");
    return { owner, repo, ref, dir: stripSkillFile(rest) };
  }
  if (host !== "github.com" && host !== "www.github.com") throw new SkillInstallError("Only GitHub URLs are supported");
  if (parts.length < 2) throw new SkillInstallError("URL must include owner and repo");

  const [owner, repo, kind, ref, ...rest] = parts;
  if (kind === "tree" && ref) return { owner, repo, ref, dir: rest.join("/") };
  if (kind === "blob" && ref) return { owner, repo, ref, dir: stripSkillFile(rest) };
  return { owner, repo, ref: null, dir: "" };
}

function stripSkillFile(rest) {
  const dir = [...rest];
  const last = (dir[dir.length - 1] || "").toLowerCase();
  if (last === "skill.md" || last === "readme.md") dir.pop();
  return dir.join("/");
}

async function ghJson(url) {
  let res;
  try {
    res = await fetch(url, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "9router" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new SkillInstallError("GitHub is unreachable");
  }
  if (res.status === 404) throw new SkillInstallError("Not found on GitHub - check the URL is public");
  if (res.status === 403) throw new SkillInstallError("GitHub rate limit hit - try again later");
  if (!res.ok) throw new SkillInstallError("GitHub returned " + res.status);
  return res.json();
}

// The URL may point at a repo root, a folder, or a folder above the skill.
// Walk down until a directory holds a SKILL.md.
async function resolveSkillFolder({ owner, repo, ref, dir }) {
  const base = GITHUB_API + "/repos/" + owner + "/" + repo + "/contents";
  const refQuery = ref ? "?ref=" + encodeURIComponent(ref) : "";
  const start = dir ? base + "/" + dir + refQuery : base + refQuery;

  const first = await ghJson(start);
  const entries = Array.isArray(first) ? first : [first];
  if (entries.some((e) => e.type === "file" && e.name.toLowerCase() === "skill.md")) {
    return { dir, entries };
  }

  const candidates = entries.filter((e) => e.type === "dir" && !SKIP_DIRS.has(e.name));
  const found = [];
  for (const candidate of candidates) {
    const listing = await ghJson(candidate.url);
    if (Array.isArray(listing) && listing.some((e) => e.name.toLowerCase() === "skill.md")) {
      found.push({ dir: candidate.path, entries: listing });
    }
  }
  if (found.length === 1) return found[0];
  if (found.length === 0) throw new SkillInstallError("No SKILL.md found - point at the skill folder");
  throw new SkillInstallError("Several skills found (" + found.map((f) => f.dir).join(", ") + ") - point at one of them");
}

function frontmatterField(markdown, key) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return "";
  const line = match[1].split(/\r?\n/).find((l) => l.trim().startsWith(key + ":"));
  return line ? line.slice(line.indexOf(":") + 1).trim().replace(/^["']|["']$/g, "") : "";
}

async function downloadText(url) {
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), cache: "no-store" });
  } catch {
    throw new SkillInstallError("A skill file could not be downloaded");
  }
  if (!res.ok) throw new SkillInstallError("A skill file returned " + res.status);
  return res.text();
}

export async function installSkillFromGitHub(input) {
  const source = parseSkillSource(input);
  const { dir, entries } = await resolveSkillFolder(source);
  const files = entries.filter((e) => e.type === "file" && !SKIP_DIRS.has(e.name));
  if (files.length > MAX_FILES) throw new SkillInstallError("Too many files (" + files.length + ", max " + MAX_FILES + ")");

  const texts = new Map();
  let total = 0;
  for (const file of files) {
    if (!TEXT_EXT.has(path.extname(file.name).toLowerCase())) continue;
    if (file.size > MAX_FILE_BYTES) continue;
    total += file.size;
    if (total > MAX_TOTAL_BYTES) throw new SkillInstallError("Skill folder is too large (max 2 MB of text)");
    texts.set(file.name, await downloadText(file.download_url));
  }

  const entry = [...texts.keys()].find((name) => name.toLowerCase() === "skill.md");
  if (!entry) throw new SkillInstallError("SKILL.md is not a readable text file");
  const body = texts.get(entry);
  if (body.length > MAX_SKILL_MD) throw new SkillInstallError("SKILL.md is too large");

  const name = frontmatterField(body, "name") || path.basename(dir) || source.repo;
  const description = frontmatterField(body, "description");

  // Reference files are indexed, not inlined: the body stays small and the agent
  // is told which files it can read from the local install folder.
  const refs = [...texts.keys()].filter((n) => n !== entry).sort();
  const index = refs.length
    ? "\n\n## Reference files\n\nThis skill ships " + refs.length + " reference file(s). Read them when the task needs that detail:\n" + refs.map((n) => "- " + n).join("\n")
    : "";

  return {
    name,
    description,
    content: body.trim() + index,
    source: { owner: source.owner, repo: source.repo, ref: source.ref, dir },
    entry,
    refs,
    texts,
  };
}

// Writes the downloaded folder next to the DB and returns the stored metadata.
export async function storeSkillFiles(skillId, installed) {
  const dir = path.join(getDataDir(), "skills", skillId);
  await fs.mkdir(dir, { recursive: true });
  for (const [name, text] of installed.texts) {
    await fs.writeFile(path.join(dir, name), text, "utf8");
  }
  return { dir: path.join("skills", skillId), entry: installed.entry, refs: installed.refs };
}

export async function removeSkillFiles(skillId) {
  await fs.rm(path.join(getDataDir(), "skills", skillId), { recursive: true, force: true });
}
