import { v4 as uuidv4 } from "uuid";
import { getAdapter } from "../driver.js";

const EDITABLE = ["name", "description", "content", "sourceUrl"];

function rowToSkill(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description || "",
    content: row.content || "",
    sourceUrl: row.sourceUrl || "",
    fetchedAt: row.fetchedAt || "",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function getSkills() {
  const db = await getAdapter();
  return db.all(`SELECT * FROM skills ORDER BY createdAt ASC`).map(rowToSkill);
}

export async function getSkillById(id) {
  const db = await getAdapter();
  return rowToSkill(db.get(`SELECT * FROM skills WHERE id = ?`, [id]));
}

export async function getSkillByName(name) {
  const db = await getAdapter();
  return rowToSkill(db.get(`SELECT * FROM skills WHERE name = ?`, [name]));
}

export async function createSkill(data) {
  const db = await getAdapter();
  const now = new Date().toISOString();
  const skill = { id: uuidv4(), createdAt: now, updatedAt: now, fetchedAt: data.fetchedAt || "" };
  for (const k of EDITABLE) skill[k] = data[k] || "";
  db.run(
    `INSERT INTO skills(id, name, description, content, sourceUrl, fetchedAt, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
    [skill.id, skill.name, skill.description, skill.content, skill.sourceUrl, skill.fetchedAt, skill.createdAt, skill.updatedAt]
  );
  return skill;
}

export async function updateSkill(id, data) {
  const db = await getAdapter();
  let result = null;
  db.transaction(() => {
    const row = db.get(`SELECT * FROM skills WHERE id = ?`, [id]);
    if (!row) return;
    const merged = { ...rowToSkill(row) };
    for (const k of EDITABLE) if (typeof data[k] === "string") merged[k] = data[k];
    if (typeof data.fetchedAt === "string") merged.fetchedAt = data.fetchedAt;
    merged.updatedAt = new Date().toISOString();
    db.run(
      `UPDATE skills SET name = ?, description = ?, content = ?, sourceUrl = ?, fetchedAt = ?, updatedAt = ? WHERE id = ?`,
      [merged.name, merged.description, merged.content, merged.sourceUrl, merged.fetchedAt, merged.updatedAt, id]
    );
    result = merged;
  });
  return result;
}

// Content-only write used by source refreshes: keeps name/description untouched.
export async function setSkillContent(id, { content, fetchedAt }) {
  const db = await getAdapter();
  const now = new Date().toISOString();
  db.run(
    `UPDATE skills SET content = ?, fetchedAt = ?, updatedAt = ? WHERE id = ?`,
    [content, fetchedAt || now, now, id]
  );
  return getSkillById(id);
}

export async function deleteSkill(id) {
  const db = await getAdapter();
  const res = db.run(`DELETE FROM skills WHERE id = ?`, [id]);
  return (res?.changes ?? 0) > 0;
}
