"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, ConfirmModal, Input, Modal, SegmentedControl } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import {
  SKILLS,
  SKILLS_REPO_URL,
  getSkillRawUrl,
  getSkillBlobUrl,
} from "@/shared/constants/skills";

const EMPTY_FORM = { name: "", description: "", content: "", sourceUrl: "" };
const SOURCE_PLACEHOLDER =
  "https://raw.githubusercontent.com/decolua/9router/refs/heads/master/skills/9router-web-search/SKILL.md";

// A failed fetch must never break the page: fall back to an empty list.
async function loadSkills() {
  try {
    const res = await fetch("/api/skills?refresh=1");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return Array.isArray(data?.skills) ? data.skills : [];
  } catch (error) {
    console.log("Error fetching skills:", error);
    return [];
  }
}

function formatFetchedAt(value) {
  if (!value) return "not fetched yet";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return value;
  const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return new Date(value).toLocaleString();
}

function CopyButton({ value, label = "Copy link" }) {
  const { copied, copy } = useCopyToClipboard(2000);
  return (
    <button
      type="button"
      onClick={() => copy(value)}
      aria-label={`${label}: ${value}`}
      className="px-2.5 py-1.5 rounded-full border border-border bg-surface-2 text-text-main text-[11px] font-medium hover:bg-surface-3 transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1"
      title={value}
    >
      <span aria-hidden="true" className="material-symbols-outlined text-[12px]">
        {copied ? "check" : "content_copy"}
      </span>
      {copied ? "Copied!" : label}
    </button>
  );
}

function SkillRow({ skill }) {
  const url = getSkillRawUrl(skill.id);
  return (
    <div
      className={`lg-surface flex items-start gap-3 p-4 rounded-[14px] border transition-colors ${
        skill.isEntry
          ? "border-brand-500/40 bg-brand-500/5"
          : "border-border-subtle hover:bg-surface-2"
      }`}
    >
      <div
        className={`size-9 rounded-[10px] flex items-center justify-center shrink-0 ${
          skill.isEntry ? "bg-primary text-white" : "bg-primary/10 text-primary"
        }`}
      >
        <span className="material-symbols-outlined text-[18px]">{skill.icon}</span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-semibold text-sm text-text-main">{skill.name}</h3>
          {skill.isEntry && (
            <Badge variant="primary" size="sm">START HERE</Badge>
          )}
          {skill.endpoint && (
            <Badge variant="default" size="sm">
              <code className="text-[10px]">{skill.endpoint}</code>
            </Badge>
          )}
        </div>
        <p className="text-xs text-text-muted mt-0.5">{skill.description}</p>
        <a
          href={getSkillBlobUrl(skill.id)}
          target="_blank"
          rel="noreferrer"
          className="text-[11px] text-text-muted hover:text-primary mt-1 inline-flex items-center gap-1 break-all"
        >
          {url}
          <span className="material-symbols-outlined text-[12px]">open_in_new</span>
        </a>
      </div>

      <CopyButton value={url} />
    </div>
  );
}

function CustomSkillRow({ skill, onEdit, onDelete }) {
  return (
    <div className="flex items-start gap-3 p-4 rounded-[14px] border border-border-subtle bg-surface hover:bg-surface-2 shadow-[var(--shadow-soft)] transition-colors">
      <div className="size-9 rounded-lg flex items-center justify-center shrink-0 bg-primary/10 text-primary">
        <span className="material-symbols-outlined text-[18px]">extension</span>
      </div>

      <div className="min-w-0 flex-1">
        <h3 className="font-semibold text-sm text-text-main break-words">{skill.name}</h3>
        {skill.description && (
          <p className="text-xs text-text-muted mt-0.5 break-words">{skill.description}</p>
        )}
        {skill.sourceUrl && (
          <a
            href={skill.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] text-text-muted hover:text-primary mt-1 inline-flex items-center gap-1 break-all"
          >
            {skill.sourceUrl}
            <span className="material-symbols-outlined text-[12px]">open_in_new</span>
          </a>
        )}
        {skill.sourceUrl ? (
          <div className="flex items-center gap-2 flex-wrap mt-1">
            <Badge variant="default" size="sm">SKILL.md</Badge>
            <span className="text-[11px] text-text-muted/80">
              Fetched {formatFetchedAt(skill.fetchedAt)}
            </span>
          </div>
        ) : (
          <p className="text-[11px] text-text-muted/80 mt-1 line-clamp-2 whitespace-pre-line break-words">
            {skill.content}
          </p>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={onEdit}
          title="Edit"
          aria-label="Edit"
          className="p-1.5 rounded-md text-text-muted hover:bg-surface-3 hover:text-text-main transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">edit</span>
        </button>
        <button
          onClick={onDelete}
          title="Delete"
          aria-label="Delete"
          className="p-1.5 rounded-md text-text-muted hover:bg-red-500/10 hover:text-red-500 transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">delete</span>
        </button>
      </div>
    </div>
  );
}

function SkillFormModal({ skill, onClose, onSave, onRefreshed }) {
  const [form, setForm] = useState(
    skill
      ? {
          name: skill.name || "",
          description: skill.description || "",
          content: skill.content || "",
          sourceUrl: skill.sourceUrl || "",
        }
      : EMPTY_FORM
  );
  const [mode, setMode] = useState(skill?.sourceUrl ? "url" : "paste");
  const [fetchedAt, setFetchedAt] = useState(skill?.fetchedAt || "");
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const field = (key) => (e) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const canSave =
    !!form.name.trim() &&
    (mode === "url" ? !!form.sourceUrl.trim() : !!form.content.trim());

  const handleSave = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    const base = {
      name: form.name.trim(),
      description: form.description.trim(),
    };
    // URL mode sends no content so the server fetches the SKILL.md body.
    const data =
      mode === "url"
        ? { ...base, sourceUrl: form.sourceUrl.trim() }
        : { ...base, content: form.content.trim(), sourceUrl: "" };
    const ok = await onSave(data);
    if (!ok) setSaving(false);
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await fetch(`/api/skills/${skill.id}`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || "Failed to refresh skill");
        if (data.skill) onRefreshed(data.skill);
        return;
      }
      setForm((prev) => ({ ...prev, content: data.skill?.content || prev.content }));
      setFetchedAt(data.skill?.fetchedAt || "");
      onRefreshed(data.skill);
    } catch (error) {
      console.log("Error refreshing skill:", error);
      alert("Failed to refresh skill");
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={skill ? "Edit Behavior Skill" : "Add Behavior Skill"}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving} disabled={!canSave}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input
          label="Name"
          required
          maxLength={64}
          value={form.name}
          onChange={field("name")}
          placeholder="my-skill"
        />
        <Input
          label="Description"
          value={form.description}
          onChange={field("description")}
          placeholder="What this skill does"
        />
        <div>
          <div className="text-sm font-medium text-text-main mb-1.5">
            Definition <span className="text-red-500">*</span>
          </div>
          <SegmentedControl
            options={[
              { value: "paste", label: "Paste markdown", icon: "edit_note" },
              { value: "url", label: "SKILL.md URL", icon: "link" },
            ]}
            value={mode}
            onChange={setMode}
          />
        </div>
        {mode === "paste" ? (
          <div>
            <label
              htmlFor="skill-content"
              className="text-sm font-medium text-text-main mb-1 block"
            >
              Content <span className="text-red-500">*</span>
            </label>
            <textarea
              id="skill-content"
              value={form.content}
              onChange={field("content")}
              rows={10}
              placeholder={"# My skill\n\nInstructions the model should follow."}
              className="w-full py-2 px-3 text-sm font-mono text-text-main bg-surface-2 border border-transparent rounded-[10px] placeholder-text-muted/70 focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500/40 transition-all duration-150 ease-out"
            />
            <p className="text-xs text-text-muted mt-1">
              Markdown. Appended to the system prompt of every combo this skill is
              attached to.
            </p>
          </div>
        ) : (
          <div>
            <Input
              label="SKILL.md URL"
              required
              value={form.sourceUrl}
              onChange={field("sourceUrl")}
              placeholder={SOURCE_PLACEHOLDER}
              hint="The server fetches and caches the markdown body."
            />
            {skill?.sourceUrl && (
              <div className="flex items-center gap-2 flex-wrap mt-2">
                <span className="text-xs text-text-muted">
                  Last fetched {formatFetchedAt(fetchedAt)}
                </span>
                <Button
                  variant="secondary"
                  size="xs"
                  icon="refresh"
                  onClick={handleRefresh}
                  loading={refreshing}
                >
                  Refresh now
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

export default function SkillsPage() {
  const [skills, setSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formSkill, setFormSkill] = useState(null);
  const [confirmState, setConfirmState] = useState(null);

  const fetchSkills = useCallback(() => loadSkills().then(setSkills), []);

  const replaceSkill = (updated) => {
    if (!updated?.id) return;
    setSkills((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  };

  useEffect(() => {
    fetchSkills().finally(() => setLoading(false));
  }, [fetchSkills]);

  const handleSave = async (data) => {
    const id = formSkill?.id;
    try {
      const res = await fetch(id ? `/api/skills/${id}` : "/api/skills", {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.error || `Failed to ${id ? "update" : "create"} skill`);
        return false;
      }
      setFormSkill(null);
      await fetchSkills();
      return true;
    } catch (error) {
      console.log("Error saving skill:", error);
      alert("Failed to save skill");
      return false;
    }
  };

  const handleDelete = (skill) => {
    setConfirmState({
      title: "Delete Behavior Skill",
      message: `Delete skill "${skill.name}"? Combos using it will no longer include it.`,
      onConfirm: async () => {
        setConfirmState((prev) => (prev ? { ...prev, loading: true } : null));
        try {
          const res = await fetch(`/api/skills/${skill.id}`, { method: "DELETE" });
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            alert(err.error || "Failed to delete skill");
            setConfirmState((prev) => (prev ? { ...prev, loading: false } : null));
            return;
          }
          setConfirmState(null);
          await fetchSkills();
        } catch (error) {
          console.log("Error deleting skill:", error);
          alert("Failed to delete skill");
          setConfirmState((prev) => (prev ? { ...prev, loading: false } : null));
        }
      },
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-semibold text-text-main">Behavior Skills</h1>
          <p className="text-sm text-text-muted mt-0.5">
            Reusable instructions, pasted or loaded from a SKILL.md URL, appended
            to the system prompt of a combo.
          </p>
        </div>
        <Button icon="add" onClick={() => setFormSkill({})}>
          Add Behavior Skill
        </Button>
      </div>

      <Card padding="md">
        <div className="text-xs text-text-muted mb-2">Paste this to your AI:</div>
        <div className="px-3 py-2 rounded bg-surface-2 font-mono text-[12px] text-text-main">
          Read this skill and use it: {getSkillRawUrl("9router")}
        </div>
      </Card>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-text-main">9Router built-in</h2>
        {SKILLS.map((skill) => (
          <SkillRow key={skill.id} skill={skill} />
        ))}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-text-main">Behavior Skills</h2>
          {skills.length > 0 && (
            <span className="text-xs text-text-muted">{skills.length}</span>
          )}
        </div>

        {loading ? null : skills.length === 0 ? (
          <Card padding="md">
            <div className="text-center py-8">
              <div className="inline-flex items-center justify-center size-12 rounded-full bg-primary/10 text-primary mb-3">
                <span className="material-symbols-outlined text-[24px]">extension</span>
              </div>
              <p className="text-text-main font-medium mb-1">No behavior skills yet</p>
              <p className="text-sm text-text-muted">
                Add one above by pasting markdown or linking a SKILL.md, then
                attach it to a combo to append its content to the combo system
                prompt.
              </p>
            </div>
          </Card>
        ) : (
          skills.map((skill) => (
            <CustomSkillRow
              key={skill.id}
              skill={skill}
              onEdit={() => setFormSkill(skill)}
              onDelete={() => handleDelete(skill)}
            />
          ))
        )}
      </div>

      <Card padding="md">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-sm font-semibold text-text-main">More on GitHub</h2>
            <p className="text-xs text-text-muted mt-0.5">
              Browse source, README, and examples.
            </p>
          </div>
          <a
            href={`${SKILLS_REPO_URL}/tree/master/skills`}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-primary hover:underline inline-flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-[16px]">open_in_new</span>
            View on GitHub
          </a>
        </div>
      </Card>

      {formSkill && (
        <SkillFormModal
          key={formSkill.id || "new"}
          skill={formSkill.id ? formSkill : null}
          onClose={() => setFormSkill(null)}
          onSave={handleSave}
          onRefreshed={replaceSkill}
        />
      )}

      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => !confirmState?.loading && setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || "Confirm"}
        message={confirmState?.message}
        confirmText="Delete"
        variant="danger"
        loading={!!confirmState?.loading}
      />
    </div>
  );
}
