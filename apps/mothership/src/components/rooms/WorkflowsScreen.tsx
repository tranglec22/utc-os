"use client";

import { useState } from "react";
import type { Workflow } from "@/lib/data/entities";
import { useRecords } from "@/lib/useRecords";
import { RecordFrame } from "./RecordFrame";

function WorkflowRow({ w, busy, onSave, onDelete }: { w: Workflow; busy: boolean; onSave: (steps: string[]) => Promise<boolean>; onDelete: () => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(w.steps.join("\n"));
  return (
    <li>
      <span>
        <strong>{w.name}</strong>
        <span className="memory-detail">Draft · version {w.version} · cannot run yet</span>
        {editing ? (
          <span className="room-form" style={{ marginTop: 8 }}>
            <textarea aria-label={`Steps for ${w.name}`} value={draft} onChange={(e) => setDraft(e.target.value)} rows={5} maxLength={15000} />
            <span className="row-actions">
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() =>
                  void onSave(draft.split("\n").map((s) => s.trim()).filter(Boolean)).then((ok) => {
                    if (ok) setEditing(false);
                  })
                }
              >
                Save steps
              </button>
              <button type="button" className="btn-quiet" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </span>
          </span>
        ) : w.steps.length ? (
          <ol className="steps">
            {w.steps.map((s, i) => (
              <li key={`${i}-${s}`}>{s}</li>
            ))}
          </ol>
        ) : (
          <span className="memory-detail">No steps yet.</span>
        )}
      </span>
      {editing ? null : (
        <span className="row-actions">
          <button type="button" className="btn-quiet" disabled={busy} onClick={() => setEditing(true)}>
            Edit steps
          </button>
          <button type="button" className="btn-quiet" disabled={busy} onClick={onDelete}>
            Delete
          </button>
        </span>
      )}
    </li>
  );
}

export function WorkflowsScreen() {
  const rec = useRecords<Workflow>("workflows");
  const [name, setName] = useState("");
  const [steps, setSteps] = useState("");

  return (
    <RecordFrame
      kicker="Operations"
      title="Workflow Orchestrator"
      lighting="tactical"
      blurb="Write down a workflow as a list of steps and keep it as a draft. The workflow engine is not built yet, so nothing can run, schedule or send anything. Drafts are never switched on."
      rec={rec}
      copyLabel="Copy this device’s workflow drafts to the database"
    >
      <form
        className="room-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void rec.create({ name, steps: steps.split("\n").map((s) => s.trim()).filter(Boolean) }).then((ok) => {
            if (ok) {
              setName("");
              setSteps("");
            }
          });
        }}
      >
        <label>
          <span>Workflow name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="For example: Weekly review" />
        </label>
        <label>
          <span>Steps (one per line)</span>
          <textarea value={steps} onChange={(e) => setSteps(e.target.value)} rows={4} maxLength={15000} />
        </label>
        <button className="btn" type="submit" disabled={rec.busy}>
          Save draft
        </button>
      </form>
      <section>
        <h2>Drafts · {rec.items.length}</h2>
        {rec.items.length === 0 ? (
          <p className="empty-note">No workflow drafts yet.</p>
        ) : (
          <ul className="list editable">
            {rec.items.map((w) => (
              <WorkflowRow
                key={`${w.id}-${w.rev}`}
                w={w}
                busy={rec.busy}
                onSave={(s) => rec.update(w.id, { steps: s })}
                onDelete={() => {
                  if (window.confirm(`Delete “${w.name}”? This cannot be undone.`)) void rec.remove(w.id);
                }}
              />
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2>Runs</h2>
        <p className="empty-note">No runs. Nothing can run a workflow yet.</p>
      </section>
    </RecordFrame>
  );
}
