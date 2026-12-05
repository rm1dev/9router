import { NextResponse } from "next/server";
import { createSkill, getSkillByName, setSkillFiles } from "@/lib/db/index.js";
import { installSkillFromGitHub, storeSkillFiles, SkillInstallError } from "@/lib/skills/installSkill.js";

export const dynamic = "force-dynamic";

const MAX_NAME = 64;

function sourceUrlFor({ owner, repo, ref, dir }) {
  const base = "https://github.com/" + owner + "/" + repo;
  return dir ? base + "/tree/" + (ref || "HEAD") + "/" + dir : base;
}

// POST /api/skills/import - Install a skill folder from GitHub
export async function POST(request) {
  try {
    const body = await request.json();
    const installed = await installSkillFromGitHub(body?.source);

    const name = installed.name.trim().slice(0, MAX_NAME);
    if (!name) return NextResponse.json({ error: "SKILL.md has no usable name" }, { status: 400 });
    if (await getSkillByName(name)) {
      return NextResponse.json({ error: "Skill name already exists" }, { status: 400 });
    }

    const skill = await createSkill({
      name,
      description: installed.description,
      content: installed.content,
      sourceUrl: sourceUrlFor(installed.source),
    });
    const files = await storeSkillFiles(skill.id, installed);
    await setSkillFiles(skill.id, files);

    return NextResponse.json({ ...skill, files }, { status: 201 });
  } catch (error) {
    if (error instanceof SkillInstallError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.log("Error installing skill:", error);
    return NextResponse.json({ error: "Failed to install skill" }, { status: 500 });
  }
}
