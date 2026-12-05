"use client";

import { useState } from "react";
import { AGENTS } from "@/lib/agents";
import { APPROVAL_SUBJECTS, type Approval } from "@/lib/data/entities";
import { useRecords } from "@/lib/useRecords";
import { RecordFrame } from "./RecordFrame";

const SUBJECT: Record<(typeof APPROVAL_SUBJECTS)[number], string> = {
  external_message: "Send a message",
  publish: "Publish",
  spend: "Spend money",
  deploy: "Deploy",
  data_deletion: "Delete data",
  other: "Something else",
};
const STATUS: Record<Approval["status"], string> = {
  pending: "Waiting for you",
  approved: "Approved",
  rejected: "Rejected",
  expired: "Expired",
  cancelled: "Cancelled",
};

function when(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function Row({ a, busy, onDecide }: { a: Approval; busy: boolean; onDecide: (status: string, reason: string) => void }) {
  const [reason, setReason] = useState("");
  const asker = AGENTS.find((x) => x.id === a.requestedBySlug);
  return (
    <li className="wide" data-status={a.status}>
      <span>
        <strong>{a.summary}</strong>
        <span className="memory-detail">
          {SUBJECT[a.subjectType]} · asked by {asker ? asker.name : "you"}
        </span>
        {a.detail ? <span className="memory-detail">{a.detail}</span> : null}
        <span className="status-tag" data-tone={a.status === "pending" ? "pending" : "off"}>{STATUS[a.status]}</span>
        {a.status !== "pending" ? (
          <span className="memory-detail">
            {a.decidedBy ? `By ${a.decidedBy}` : ""}
            {a.decidedAt ? ` · ${when(a.decidedAt)}` : ""}
            {a.reason ? ` · “${a.reason}”` : ""}
          </span>
        ) : (
          <span className="crew-edit">
            <input
              aria-label={`Reason for ${a.summary} (optional)`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={1000}
              placeholder="Reason (optional)"
              style={{ minHeight: 44, font: "inherit", fontSize: 16, color: "var(--ms-text)", background: "rgba(8,5,14,0.55)", border: "1px solid var(--ms-glass-border)", borderRadius: 12, padding: "0 12px" }}
            />
            <span className="row-actions">
              <button type="button" className="btn-quiet" disabled={busy} onClick={() => onDecide("approved", reason)}>
                Approve
              </button>
              <button type="button" className="btn-quiet" disabled={busy} onClick={() => onDecide("rejected", reason)}>
                Reject
              </button>
              <button type="button" className="btn-quiet" disabled={busy} onClick={() => onDecide("cancelled", reason)}>
                Cancel request
              </button>
            </span>
          </span>
        )}
      </span>
    </li>
  );
}

export function ApprovalsScreen() {
  const rec = useRecords<Approval>("approvals");
  const [summary, setSummary] = useState("");
  const [detail, setDetail] = useState("");
  const [subjectType, setSubjectType] = useState<string>("other");
  const [asker, setAsker] = useState("");
  const pending = rec.items.filter((i) => i.status === "pending");
  const decided = rec.items.filter((i) => i.status !== "pending");

  return (
    <RecordFrame
      kicker="Safety"
      title="Action Center"
      lighting="tactical"
      blurb="Write down anything that should wait for your yes or no before it happens, then decide by hand."
      rec={rec}
      copyLabel="Copy this device’s pending requests to the database"
    >
      <p className="safety-note" data-testid="approvals-safety">
        Approving records your decision only. Nothing is sent, published, bought or deployed by this app, and nothing is ever approved for you. Agents are not connected, so every request here was typed in by hand.
        {rec.mode === "device" ? " Decisions made on this device are notes on this device, not authorization." : ""}
      </p>
      <form
        className="room-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!summary.trim()) return;
          void rec.create({ summary, detail, subjectType, requestedBySlug: asker || null }).then((ok) => {
            if (ok) {
              setSummary("");
              setDetail("");
            }
          });
        }}
      >
        <label>
          <span>What needs approval?</span>
          <input value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={500} placeholder="For example: Send the invoice to a client" />
        </label>
        <div className="form-row">
          <label>
            <span>Kind</span>
            <select value={subjectType} onChange={(e) => setSubjectType(e.target.value)}>
              {APPROVAL_SUBJECTS.map((s) => (
                <option key={s} value={s}>{SUBJECT[s]}</option>
              ))}
            </select>
          </label>
          <label>
            <span>On behalf of</span>
            <select value={asker} onChange={(e) => setAsker(e.target.value)}>
              <option value="">Me</option>
              {AGENTS.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          <span>Details (optional)</span>
          <textarea value={detail} onChange={(e) => setDetail(e.target.value)} rows={3} maxLength={5000} />
        </label>
        <button className="btn" type="submit" disabled={rec.busy}>
          Add request
        </button>
      </form>
      <section>
        <h2>Waiting for you · {pending.length}</h2>
        {pending.length === 0 ? (
          <p className="empty-note">Nothing is waiting.</p>
        ) : (
          <ul className="list editable">
            {pending.map((a) => (
              <Row key={`${a.id}-${a.rev}`} a={a} busy={rec.busy} onDecide={(status, reason) => void rec.update(a.id, { status, reason })} />
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2>Decided · {decided.length}</h2>
        {decided.length === 0 ? (
          <p className="empty-note">No decisions yet. Decisions are final and kept on record.</p>
        ) : (
          <ul className="list editable">
            {decided.map((a) => (
              <Row key={`${a.id}-${a.rev}`} a={a} busy={rec.busy} onDecide={() => undefined} />
            ))}
          </ul>
        )}
      </section>
    </RecordFrame>
  );
}
