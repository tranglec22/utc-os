"use client";

import { useState } from "react";
import { AGENTS } from "@/lib/agents";
import { MISSION_STATUSES, type Mission } from "@/lib/data/entities";
import { useRecords } from "@/lib/useRecords";
import { RecordFrame } from "./RecordFrame";

const LABEL: Record<Mission["status"], string> = {
  planned: "Planned",
  active: "Active",
  blocked: "Blocked",
  done: "Done",
  cancelled: "Cancelled",
};
const nameOf = (id: string | null) => AGENTS.find((a) => a.id === id)?.name ?? "No lead yet";

export function MissionControlScreen() {
  const rec = useRecords<Mission>("missions");
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [lead, setLead] = useState("");

  return (
    <RecordFrame
      kicker="Operations"
      title="Mission Control"
      lighting="gold-warm"
      blurb="Missions and their objectives. You set the status by hand. There are no deadlines, briefs or progress tracking yet, and no agent works a mission on its own."
      rec={rec}
      copyLabel="Copy this device’s missions to the database"
    >
      <form
        className="room-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          void rec.create({ title, objective, leadAgentSlug: lead || null }).then((ok) => {
            if (ok) {
              setTitle("");
              setObjective("");
            }
          });
        }}
      >
        <label>
          <span>New mission</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Name the mission" />
        </label>
        <label>
          <span>Objective (optional)</span>
          <textarea value={objective} onChange={(e) => setObjective(e.target.value)} rows={3} maxLength={5000} />
        </label>
        <label>
          <span>Lead</span>
          <select value={lead} onChange={(e) => setLead(e.target.value)}>
            <option value="">No lead yet</option>
            {AGENTS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" type="submit" disabled={rec.busy}>
          Add mission
        </button>
      </form>
      <section>
        <h2>Missions · {rec.items.length}</h2>
        {rec.items.length === 0 ? (
          <p className="empty-note">No missions yet.</p>
        ) : (
          <ul className="list editable">
            {rec.items.map((m) => (
              <li key={m.id}>
                <span>
                  <strong>{m.title}</strong>
                  {m.objective ? <span className="memory-detail">{m.objective}</span> : null}
                  <span className="memory-detail">Lead: {nameOf(m.leadAgentSlug)}</span>
                </span>
                <span className="row-actions">
                  <select
                    aria-label={`Status of “${m.title}”`}
                    value={m.status}
                    disabled={rec.busy}
                    onChange={(e) => void rec.update(m.id, { status: e.target.value })}
                  >
                    {MISSION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {LABEL[s]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn-quiet"
                    disabled={rec.busy}
                    onClick={() => {
                      if (window.confirm(`Delete “${m.title}”? This cannot be undone.`)) void rec.remove(m.id);
                    }}
                  >
                    Delete
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </RecordFrame>
  );
}
