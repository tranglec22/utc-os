"use client";

import { useState } from "react";
import { AGENTS } from "@/lib/agents";
import { TASK_STATUSES, type Task } from "@/lib/data/entities";
import { useRecords } from "@/lib/useRecords";
import { RecordFrame } from "./RecordFrame";

const STATUS_LABEL: Record<Task["status"], string> = {
  todo: "To do",
  in_progress: "In progress",
  blocked: "Blocked",
  done: "Done",
  cancelled: "Cancelled",
};
const nameOf = (id: string | null) => AGENTS.find((a) => a.id === id)?.name ?? "Unassigned";

export function AgentBoardScreen() {
  const rec = useRecords<Task>("tasks");
  const [title, setTitle] = useState("");
  const [assignee, setAssignee] = useState("");
  const [priority, setPriority] = useState("3");

  return (
    <RecordFrame
      kicker="Agent Command"
      title="Agent Board"
      lighting="cool-violet"
      blurb="Tasks across the crew. You write them and move them by hand. No agent picks a task up or works on it yet, so nothing here runs on its own."
      rec={rec}
      copyLabel="Copy this device’s tasks to the database"
    >
      <form
        className="room-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          void rec
            .create({ title, assigneeSlug: assignee || null, priority: Number(priority) })
            .then((ok) => {
              if (ok) setTitle("");
            });
        }}
      >
        <label>
          <span>New task</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="What needs doing?" />
        </label>
        <div className="form-row">
          <label>
            <span>Assign to</span>
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">Unassigned</option>
              {AGENTS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Priority</span>
            <select value={priority} onChange={(e) => setPriority(e.target.value)}>
              {[1, 2, 3, 4, 5].map((p) => (
                <option key={p} value={p}>
                  {p === 1 ? "1 · highest" : p === 5 ? "5 · lowest" : p}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button className="btn" type="submit" disabled={rec.busy}>
          Add task
        </button>
      </form>

      {TASK_STATUSES.map((status) => {
        const rows = rec.items.filter((t) => t.status === status).sort((a, b) => a.priority - b.priority);
        if (!rows.length && (status === "cancelled" || status === "blocked")) return null;
        return (
          <section key={status} data-status={status}>
            <h2>
              {STATUS_LABEL[status]} · {rows.length}
            </h2>
            {rows.length === 0 ? (
              <p className="empty-note">Nothing here.</p>
            ) : (
              <ul className="list editable">
                {rows.map((t) => (
                  <li key={t.id}>
                    <span>
                      <strong>{t.title}</strong>
                      <span className="memory-detail">
                        {nameOf(t.assigneeSlug)} · priority {t.priority}
                      </span>
                    </span>
                    <span className="row-actions">
                      <select
                        aria-label={`Move “${t.title}”`}
                        value={t.status}
                        disabled={rec.busy}
                        onChange={(e) => void rec.update(t.id, { status: e.target.value })}
                      >
                        {TASK_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {STATUS_LABEL[s]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn-quiet"
                        disabled={rec.busy}
                        onClick={() => {
                          if (window.confirm(`Delete “${t.title}”? This cannot be undone.`)) void rec.remove(t.id);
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
        );
      })}
    </RecordFrame>
  );
}
