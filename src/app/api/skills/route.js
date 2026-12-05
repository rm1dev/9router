import { NextResponse } from "next/server";
import { getSkills, createSkill, getSkillByName } from "@/lib/db/index.js";
import { fetchSkillSource, refreshStaleSkills } from "@/lib/skills/skillSource.js";

export const dynamic = "force-dynamic";

const MAX_NAME = 64;
const MAX_CONTENT = 200_000;

// Only http(s) links are accepted — the value is rendered as an <a href> on the
// dashboard, so javascript:/data: must never reach the DB.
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

function parseSkillInput(body) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const content = typeof body?.content === "string" ? body.content.trim() : "";
  if (!name) return { error: "Name is required" };
  if (name.length > MAX_NAME) return { error: `Name must be at most ${MAX_NAME} characters` };
  if (content.length > MAX_CONTENT) return { error: "Skill content is too long" };
  const sourceUrl = cleanSourceUrl(body.sourceUrl);
  if (sourceUrl === null) return { error: "Source URL must be an http(s) link" };
  // Either an inline body or a SKILL.md link is enough; the link is fetched on save.
  if (!content && !sourceUrl) return { error: "Provide skill content or a source URL" };
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  return { value: { name, description, content, sourceUrl } };
}

// GET /api/skills?refresh=1 - List custom skills, refreshing stale SKILL.md sources
export async function GET(request) {
  try {
    const refresh = new URL(request.url).searchParams.get("refresh") === "1";
    return NextResponse.json({ skills: refresh ? await refreshStaleSkills() : await getSkills() });
  } catch (error) {
    console.log("Error fetching skills:", error);
    return NextResponse.json({ error: "Failed to fetch skills" }, { status: 500 });
  }
}

// POST /api/skills - Create a custom skill
export async function POST(request) {
  try {
    const parsed = parseSkillInput(await request.json());
    if (parsed.error) return NextResponse.json({ error: parsed.error }, { status: 400 });

    if (await getSkillByName(parsed.value.name)) {
      return NextResponse.json({ error: "Skill name already exists" }, { status: 400 });
    }

    let fetchedAt = "";
    if (!parsed.value.content) {
      try {
        parsed.value.content = await fetchSkillSource(parsed.value.sourceUrl);
        fetchedAt = new Date().toISOString();
      } catch (error) {
        return NextResponse.json({ error: `Could not read the source: ${error.message}` }, { status: 400 });
      }
    }

    return NextResponse.json(await createSkill({ ...parsed.value, fetchedAt }), { status: 201 });
  } catch (error) {
    console.log("Error creating skill:", error);
    return NextResponse.json({ error: "Failed to create skill" }, { status: 500 });
  }
}
