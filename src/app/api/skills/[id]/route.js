import { NextResponse } from "next/server";
import { getSkillById, getSkillByName, updateSkill, deleteSkill } from "@/lib/db/index.js";
import { fetchSkillSource, refreshSkillIfStale } from "@/lib/skills/skillSource.js";

export const dynamic = "force-dynamic";

const MAX_NAME = 64;
const MAX_CONTENT = 200_000;

function cleanSourceUrl(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return "";
  try {
    const { protocol } = new URL(raw);
    return protocol === "http:" || protocol === "https:" ? raw : null;
  } catch {
    return null;
  }
}

// Validates only the fields the caller sent; omitted fields keep their stored value.
function parseSkillPatch(body) {
  const patch = {};
  if ("name" in body) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return { error: "Name is required" };
    if (name.length > MAX_NAME) return { error: `Name must be at most ${MAX_NAME} characters` };
    patch.name = name;
  }
  if ("content" in body) {
    const content = typeof body.content === "string" ? body.content.trim() : "";
    if (content.length > MAX_CONTENT) return { error: "Skill content is too long" };
    patch.content = content;
  }
  if ("description" in body) {
    patch.description = typeof body.description === "string" ? body.description.trim() : "";
  }
  if ("sourceUrl" in body) {
    const sourceUrl = cleanSourceUrl(body.sourceUrl);
    if (sourceUrl === null) return { error: "Source URL must be an http(s) link" };
    patch.sourceUrl = sourceUrl;
  }
  return { value: patch };
}

// PUT /api/skills/[id] - Update a custom skill
export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const parsed = parseSkillPatch(await request.json());
    if (parsed.error) return NextResponse.json({ error: parsed.error }, { status: 400 });

    if (parsed.value.name) {
      const existing = await getSkillByName(parsed.value.name);
      if (existing && existing.id !== id) {
        return NextResponse.json({ error: "Skill name already exists" }, { status: 400 });
      }
    }

    const prev = await getSkillById(id);
    if (!prev) return NextResponse.json({ error: "Skill not found" }, { status: 404 });

    const next = { ...parsed.value };
    const urlChanged = "sourceUrl" in next && next.sourceUrl !== prev.sourceUrl;
    const hasInlineContent = typeof next.content === "string" ? !!next.content : !!prev.content;
    // A new/changed link with no inline body is fetched now so the skill is usable immediately.
    if (next.sourceUrl && !("content" in next) && (urlChanged || !hasInlineContent)) {
      try {
        next.content = await fetchSkillSource(next.sourceUrl);
        next.fetchedAt = new Date().toISOString();
      } catch (error) {
        return NextResponse.json({ error: `Could not read the source: ${error.message}` }, { status: 400 });
      }
    }
    if (!hasInlineContent && !next.content && !next.sourceUrl && !prev.sourceUrl) {
      return NextResponse.json({ error: "Provide skill content or a source URL" }, { status: 400 });
    }

    const skill = await updateSkill(id, next);
    if (!skill) return NextResponse.json({ error: "Skill not found" }, { status: 404 });
    return NextResponse.json(skill);
  } catch (error) {
    console.log("Error updating skill:", error);
    return NextResponse.json({ error: "Failed to update skill" }, { status: 500 });
  }
}

// POST /api/skills/[id] - Force a refresh from sourceUrl
export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const { skill, refreshed, error } = await refreshSkillIfStale(id, { force: true });
    if (!skill) return NextResponse.json({ error: "Skill not found" }, { status: 404 });
    if (!skill.sourceUrl) return NextResponse.json({ error: "Skill has no source URL" }, { status: 400 });
    if (error) return NextResponse.json({ error, skill }, { status: 502 });
    return NextResponse.json({ refreshed, skill });
  } catch (error) {
    console.log("Error refreshing skill:", error);
    return NextResponse.json({ error: "Failed to refresh skill" }, { status: 500 });
  }
}

// DELETE /api/skills/[id] - Delete a custom skill
export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    if (!(await getSkillById(id))) {
      return NextResponse.json({ error: "Skill not found" }, { status: 404 });
    }
    await deleteSkill(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.log("Error deleting skill:", error);
    return NextResponse.json({ error: "Failed to delete skill" }, { status: 500 });
  }
}
