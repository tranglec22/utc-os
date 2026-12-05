"use client";

import { useState } from "react";
import type { InboxItem } from "@/lib/data/entities";
import { useRecords } from "@/lib/useRecords";
import { RecordFrame } from "./RecordFrame";

const LABEL: Record<InboxItem["status"], string> = {
  pending: "New",
  processing: "In progress",
  processed: "Processed",
  rejected: "Rejected",
};

export function InboxScreen() {
  const rec = useRecords<InboxItem>("inbox");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const open = rec.items.filter((i) => i.status === "pending" || i.status === "processing");
  const closed = rec.items.filter((i) => i.status === "processed" || i.status === "rejected");

  const row = (item: InboxItem) => (
    <li key={item.id}>
      <span>
        <strong>{item.title}</strong>
        {item.text ? <span className="memory-detail">{item.text}</span> : null}
        <span className="memory-detail">
          {LABEL[item.status]} · typed in by hand · Bastion review: not connected
        </span>
      </span>
      <span className="row-actions">
        {item.status === "pending" || item.status === "processing" ? (
          <>
            <button type="button" className="btn-quiet" disabled={rec.busy} onClick={() => void rec.update(item.id, { status: "processed" })}>
              Mark processed
            </button>
            <button type="button" className="btn-quiet" disabled={rec.busy} onClick={() => void rec.update(item.id, { status: "rejected" })}>
              Reject
            </button>
          </>
        ) : (
          <button type="button" className="btn-quiet" disabled={rec.busy} onClick={() => void rec.update(item.id, { status: "pending" })}>
            Reopen
          </button>
        )}
        <button
          type="button"
          className="btn-quiet"
          disabled={rec.busy}
          onClick={() => {
            if (window.confirm(`Delete “${item.title}”? This cannot be undone.`)) void rec.remove(item.id);
          }}
        >
          Delete
        </button>
      </span>
    </li>
  );

  return (
    <RecordFrame
      kicker="Capture"
      title="Universal Inbox"
      lighting="neutral"
      blurb="Capture a note or request and mark it handled. Only things you type in appear here: email, forms and agents are not connected, and Bastion does not review anything yet."
      rec={rec}
      copyLabel="Copy this device’s inbox to the database"
    >
      <form
        className="room-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          void rec.create({ title, text }).then((ok) => {
            if (ok) {
              setTitle("");
              setText("");
            }
          });
        }}
      >
        <label>
          <span>Capture</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="What came in?" />
        </label>
        <label>
          <span>Details (optional)</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={20000} />
        </label>
        <button className="btn" type="submit" disabled={rec.busy}>
          Add to inbox
        </button>
      </form>
      <section>
        <h2>To review · {open.length}</h2>
        {open.length === 0 ? <p className="empty-note">Nothing waiting.</p> : <ul className="list editable">{open.map(row)}</ul>}
      </section>
      <section>
        <h2>Handled · {closed.length}</h2>
        {closed.length ? (
          <>
            <button type="button" className="btn-quiet" onClick={() => setShowClosed((v) => !v)} aria-expanded={showClosed}>
              {showClosed ? "Hide handled" : "Show handled"}
            </button>
            {showClosed ? <ul className="list editable">{closed.map(row)}</ul> : null}
          </>
        ) : (
          <p className="empty-note">Nothing handled yet.</p>
        )}
      </section>
    </RecordFrame>
  );
}
