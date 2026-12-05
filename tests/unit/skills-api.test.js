// /api/skills: URL-only skills are fetched server-side, refreshed on demand, and
// a changed link refetches even when the skill already had a body.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

let tempDir;
const originalDataDir = process.env.DATA_DIR;
let body = "# Skill\n\nDo the thing.";

vi.mock("@/shared/utils/ssrfGuard.js", () => ({
  fetchPublic: vi.fn(async () => new Response(body, { status: 200 })),
}));

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9router-skills-api-"));
  process.env.DATA_DIR = tempDir;
  delete global._dbAdapter;
  vi.resetModules();
  body = "# Skill\n\nDo the thing.";
});

afterEach(() => {
  try { global._dbAdapter?.instance?.close?.(); } catch {}
  delete global._dbAdapter;
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
});

const post = (payload) => new Request("http://localhost/api/skills", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});

const put = (payload) => new Request("http://localhost/api/skills/x", {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});

describe("skills API", () => {
  it("creates a URL-only skill by fetching the SKILL.md body", async () => {
    const { POST } = await import("@/app/api/skills/route.js");
    const res = await POST(post({ name: "web-search", sourceUrl: "https://example.com/SKILL.md" }));
    expect(res.status).toBe(201);
    const skill = await res.json();
    expect(skill.content).toBe(body);
    expect(skill.fetchedAt).toBeTruthy();
    expect(skill.sourceUrl).toBe("https://example.com/SKILL.md");
  });

  it("rejects a skill with neither content nor a source", async () => {
    const { POST } = await import("@/app/api/skills/route.js");
    const res = await POST(post({ name: "empty" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/content or a source URL/);
  });

  it("rejects a non-http source before fetching", async () => {
    const { POST } = await import("@/app/api/skills/route.js");
    const res = await POST(post({ name: "js", sourceUrl: "javascript:alert(1)" }));
    expect(res.status).toBe(400);
  });

  it("refetches when the source link changes on an existing skill", async () => {
    const { POST } = await import("@/app/api/skills/route.js");
    const created = await (await POST(post({ name: "linked", content: "inline body", sourceUrl: "https://example.com/a.md" }))).json();
    expect(created.content).toBe("inline body");

    const { PUT } = await import("@/app/api/skills/[id]/route.js");
    body = "# Skill\n\nChanged upstream.";
    const res = await PUT(put({ sourceUrl: "https://example.com/b.md" }), { params: Promise.resolve({ id: created.id }) });
    expect(res.status).toBe(200);
    const updated = await res.json();
    expect(updated.sourceUrl).toBe("https://example.com/b.md");
    expect(updated.content).toBe(body);
  });

  it("forces a refresh and keeps the row when the source fails", async () => {
    const { POST, GET } = await import("@/app/api/skills/route.js");
    const created = await (await POST(post({ name: "refreshable", sourceUrl: "https://example.com/c.md" }))).json();

    body = "# Skill\n\nNew body.";
    const { POST: REFRESH } = await import("@/app/api/skills/[id]/route.js");
    const ok = await REFRESH(new Request("http://localhost/api/skills/x", { method: "POST" }), { params: Promise.resolve({ id: created.id }) });
    expect(ok.status).toBe(200);
    expect((await ok.json()).skill.content).toBe(body);

    const { fetchPublic } = await import("@/shared/utils/ssrfGuard.js");
    fetchPublic.mockRejectedValueOnce(new Error("Blocked URL: internal host"));
    const failed = await REFRESH(new Request("http://localhost/api/skills/x", { method: "POST" }), { params: Promise.resolve({ id: created.id }) });
    expect(failed.status).toBe(502);
    const payload = await failed.json();
    expect(payload.error).toMatch(/internal host/);
    expect(payload.skill.content).toBe(body);

    const list = await (await GET(new Request("http://localhost/api/skills"))).json();
    expect(list.skills.map((s) => s.name)).toEqual(["refreshable"]);
  });

  it("deletes a skill", async () => {
    const { POST } = await import("@/app/api/skills/route.js");
    const created = await (await POST(post({ name: "gone", content: "x" }))).json();
    const { DELETE } = await import("@/app/api/skills/[id]/route.js");
    const res = await DELETE(new Request("http://localhost/api/skills/x", { method: "DELETE" }), { params: Promise.resolve({ id: created.id }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
  });
});
