import { NextResponse } from "next/server";
import { resolveSkillSource, SkillInstallError } from "@/lib/skills/installSkill.js";

export const dynamic = "force-dynamic";

// POST /api/skills/resolve - List the skills a source ships before installing
export async function POST(request) {
  try {
    const body = await request.json();
    return NextResponse.json(await resolveSkillSource(body?.source));
  } catch (error) {
    if (error instanceof SkillInstallError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.log("Error resolving skill source:", error);
    return NextResponse.json({ error: "Failed to resolve source" }, { status: 500 });
  }
}
