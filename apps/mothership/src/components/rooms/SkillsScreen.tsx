"use client";

import { useState } from "react";
import type { Skill } from "@/lib/data/entities";
import { useRecords } from "@/lib/useRecords";
import { RecordFrame } from "./RecordFrame";

function SkillRow({ s, busy, onSave, onDelete }: { s: Skill; busy: boolean; onSave: (instructions: string) => Promise<boolean>; onDelete: () => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(s.instructions);
  return (
    <li className="wide">
      <span>
        <strong>{s.name}</strong>
        <span className="memory-detail">Draft · version {s.version} · cannot run yet</span>
        {s.description ? <span className="memory-detail">{s.description}</span> : null}
        {editing ? (
          <span className="room-form" style={{ marginTop: 8 }}>
            <textarea aria-label={`Instructions for ${s.name}`} value={draft} onChange={(e) => setDraft(e.target.value)} rows={6} maxLength={10000} />
            <span className="row-actions">
              <button type="button" className="btn" disabled={busy} onClick={() => void onSave(draft).then((ok) => ok && setEditing(false))}>
                Save instructions
              </button>
              <button type="button" className="btn-quiet" onClick={() => setEditing(false)}>Cancel</button>
            </span>
          </span>
        ) : s.instructions ? (
          <span className="memory-detail">{s.instructions}</span>
        ) : (
          <span className="memory-detail">No instructions yet.</span>
        )}
      </span>
      {editing ? null : (
        <span className="row-actions">
          <button type="button" className="btn-quiet" disabled={busy} onClick={() => { setDraft(s.instructions); setEditing(true); }}>
            Edit instructions
          </button>
          <button type="button" className="btn-quiet" disabled={busy} onClick={onDelete}>
            Delete
          </button>
        </span>
      )}
    </li>
  );
}

export function SkillsScreen() {
  const rec = useRecords<Skill>("skills");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");

  return (
    <RecordFrame
      kicker="Operations"
      title="Skills Engine"
      lighting="gold-warm"
      blurb="Write down a skill as plain instructions and keep it as a draft. The skills engine is not built, so nothing here can run, and no skill is ever switched on."
      rec={rec}
      copyLabel="Copy this device’s skill drafts to the database"
    >
      <form
        className="room-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void rec.create({ name, description, instructions }).then((ok) => {
            if (ok) {
              setName("");
              setDescription("");
              setInstructions("");
            }
          });
        }}
      >
        <label>
          <span>Skill name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="For example: Weekly recap" />
        </label>
        <label>
          <span>What it is for (optional)</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        </label>
        <label>
          <span>Instructions</span>
          <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={5} maxLength={10000} />
        </label>
        <button className="btn" type="submit" disabled={rec.busy}>
          Save draft
        </button>
      </form>
      <section>
        <h2>Skills library (drafts) · {rec.items.length}</h2>
        {rec.items.length === 0 ? (
          <p className="empty-note">No skill drafts yet.</p>
        ) : (
          <ul className="list editable">
            {rec.items.map((s) => (
              <SkillRow
                key={`${s.id}-${s.rev}`}
                s={s}
                busy={rec.busy}
                onSave={(text) => rec.update(s.id, { instructions: text })}
                onDelete={() => {
                  if (window.confirm(`Delete “${s.name}”? This cannot be undone.`)) void rec.remove(s.id);
                }}
              />
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2>Run history</h2>
        <p className="empty-note">None. The skills engine is not built. Nothing here runs.</p>
      </section>
    </RecordFrame>
  );
}
