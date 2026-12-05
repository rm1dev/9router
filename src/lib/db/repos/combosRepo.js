import { v4 as uuidv4 } from "uuid";
import { getAdapter } from "../driver.js";
import { parseJson, stringifyJson } from "../helpers/jsonCol.js";
import { normalizeComboSavers } from "@/shared/utils/comboSavers.js";

// Ordered skill ids; duplicates and blanks are dropped.
const normalizeSkills = (v) => (Array.isArray(v) ? [...new Set(v.filter((s) => typeof s === "string" && s.trim()))] : []);

function rowToCombo(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    models: parseJson(row.models, []),
    skills: normalizeSkills(parseJson(row.skills, [])),
    savers: normalizeComboSavers(parseJson(row.savers, {})),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function getCombos() {
  const db = await getAdapter();
  const rows = db.all(`SELECT * FROM combos ORDER BY createdAt ASC`);
  return rows.map(rowToCombo);
}

export async function getComboById(id) {
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM combos WHERE id = ?`, [id]);
  return rowToCombo(row);
}

export async function getComboByName(name) {
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM combos WHERE name = ?`, [name]);
  return rowToCombo(row);
}

export async function createCombo(data) {
  const db = await getAdapter();
  const now = new Date().toISOString();
  const combo = {
    id: uuidv4(),
    name: data.name,
    kind: data.kind || null,
    models: data.models || [],
    skills: normalizeSkills(data.skills),
    savers: normalizeComboSavers(data.savers),
    createdAt: now,
    updatedAt: now,
  };
  db.run(
    `INSERT INTO combos(id, name, kind, models, skills, savers, createdAt, updatedAt) VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
    [combo.id, combo.name, combo.kind, stringifyJson(combo.models), stringifyJson(combo.skills), stringifyJson(combo.savers), combo.createdAt, combo.updatedAt]
  );
  return combo;
}

export async function updateCombo(id, data) {
  const db = await getAdapter();
  let result = null;
  db.transaction(() => {
    const row = db.get(`SELECT * FROM combos WHERE id = ?`, [id]);
    if (!row) return;
    const prev = rowToCombo(row);
    const merged = {
      ...prev,
      ...(typeof data.name === "string" ? { name: data.name } : {}),
      ...("kind" in data ? { kind: data.kind || null } : {}),
      ...(Array.isArray(data.models) ? { models: data.models } : {}),
      ...("skills" in data ? { skills: normalizeSkills(data.skills) } : {}),
      ...("savers" in data ? { savers: normalizeComboSavers(data.savers) } : {}),
      updatedAt: new Date().toISOString(),
    };
    db.run(
      `UPDATE combos SET name = ?, kind = ?, models = ?, skills = ?, savers = ?, updatedAt = ? WHERE id = ?`,
      [merged.name, merged.kind, stringifyJson(merged.models || []), stringifyJson(merged.skills), stringifyJson(merged.savers || {}), merged.updatedAt, id]
    );
    result = merged;
  });
  return result;
}

export async function deleteCombo(id) {
  const db = await getAdapter();
  const res = db.run(`DELETE FROM combos WHERE id = ?`, [id]);
  return (res?.changes ?? 0) > 0;
}
