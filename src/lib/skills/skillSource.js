// Remote SKILL.md sources: fetch through the SSRF guard, cache the body on the
// skill row, and refresh it on a TTL. Every network path fails open — a broken
// source must never break a request or a page load.
import { fetchPublic } from "@/shared/utils/ssrfGuard.js";
import { getSkillById, getSkills, setSkillContent } from "@/lib/db/index.js";

export const SKILL_SOURCE_TTL_MS = 6 * 60 * 60 * 1000; // 6h
const MAX_BODY_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 8000;

const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
};

/** Fetch a public SKILL.md body. Throws on blocked/invalid/oversized sources. */
export async function fetchSkillSource(url) {
  if (!isHttpUrl(url)) throw new Error("Source URL must be an http(s) link");
  const res = await fetchPublic(url, {
    headers: { "user-agent": "9router-skill-fetch" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Source responded ${res.status}`);
  const length = Number(res.headers.get("content-length") || 0);
  if (length > MAX_BODY_BYTES) throw new Error("Source file is too large");
  const text = await res.text();
  if (text.length > MAX_BODY_BYTES) throw new Error("Source file is too large");
  if (!text.trim()) throw new Error("Source file is empty");
  return text;
}

/** True when a URL-backed skill's cached body is older than the TTL. */
export function isSkillStale(skill, now = Date.now()) {
  if (!skill?.sourceUrl) return false;
  const fetched = Date.parse(skill.fetchedAt || "");
  if (!Number.isFinite(fetched)) return true;
  return now - fetched > SKILL_SOURCE_TTL_MS;
}

/**
 * Refresh one URL-backed skill if stale. Returns the (possibly updated) skill.
 * Never throws: on failure the cached body is kept and the error is reported.
 */
export async function refreshSkillIfStale(id, { force = false } = {}) {
  const skill = await getSkillById(id);
  if (!skill || !skill.sourceUrl) return { skill, refreshed: false };
  if (!force && !isSkillStale(skill)) return { skill, refreshed: false };
  try {
    const content = await fetchSkillSource(skill.sourceUrl);
    const updated = await setSkillContent(id, { content, fetchedAt: new Date().toISOString() });
    return { skill: updated, refreshed: true };
  } catch (error) {
    return { skill, refreshed: false, error: error?.message || "Refresh failed" };
  }
}

/** Refresh every stale URL-backed skill, bounded so one page load stays cheap. */
export async function refreshStaleSkills({ limit = 5 } = {}) {
  const stale = (await getSkills()).filter((s) => s.sourceUrl && isSkillStale(s)).slice(0, limit);
  for (const skill of stale) await refreshSkillIfStale(skill.id, { force: true });
  return getSkills();
}
