"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CREW_STATES_SETTABLE } from "@/lib/data/entities";
import { useCrew, type CrewView } from "@/lib/useCrew";
import { RecordFrame } from "./RecordFrame";

const PORTRAIT: Record<string, string> = {
  confirmed: "Portrait confirmed",
  "pending-cody": "Portrait waiting on Cody",
  "stand-in": "Stand-in portrait",
};

function CrewCard({ a, busy, focus, onSave }: { a: CrewView; busy: boolean; focus: boolean; onSave: (c: { status: string; summary: string }) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState(a.status);
  const [summary, setSummary] = useState(a.summary);
  return (
    <li className="crew-card" data-focus={focus} data-agent={a.slug}>
      <span>
        <span className="crew-head">
          <span className="crew-mark" aria-hidden="true">{a.initials}</span>
          <span>
            <strong>{a.name}</strong>
            <span className="memory-detail">{a.role} · {PORTRAIT[a.portraitStatus] ?? a.portraitStatus}</span>
          </span>
        </span>
        <span className="status-tag" data-tone={a.status === "offline" ? "off" : "pending"}>{a.status}</span>
        <span className="memory-detail">AI connection: none. Not connected.</span>
        {a.summary && !editing ? <span className="memory-detail">{a.summary}</span> : null}
        {editing ? (
          <span className="crew-edit">
            <label>
              <span className="memory-detail">State</span>
              <select aria-label={`State for ${a.name}`} value={status} onChange={(e) => setStatus(e.target.value)}>
                {/* A retired or paused agent can be reopened. Available and busy are not offered: nothing could back them. */}
                {CREW_STATES_SETTABLE.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <textarea aria-label={`Note for ${a.name}`} rows={3} maxLength={2000} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="A note about what this agent is for" />
            <span className="row-actions">
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void onSave({ status, summary }).then((ok) => ok && setEditing(false))}
              >
                Save
              </button>
              <button type="button" className="btn-quiet" onClick={() => setEditing(false)}>Cancel</button>
            </span>
          </span>
        ) : null}
      </span>
      {editing ? null : (
        <span className="row-actions">
          <button type="button" className="btn-quiet" disabled={busy} aria-label={`Edit ${a.name}`} onClick={() => { setStatus(a.status); setSummary(a.summary); setEditing(true); }}>
            Edit
          </button>
        </span>
      )}
    </li>
  );
}

function Roster({ focus }: { focus: string | null }) {
  const crew = useCrew();
  const core = crew.items.filter((a) => a.kind === "core");
  const specialists = crew.items.filter((a) => a.kind === "specialist");
  const card = (a: CrewView) => (
    <CrewCard key={`${a.slug}-${a.rev}`} a={a} busy={crew.busy} focus={focus === a.slug} onSave={(c) => crew.update(a.slug, c)} />
  );
  return (
    <RecordFrame
      kicker="Crew"
      title="Bot City"
      lighting="cool-violet"
      blurb="The sixteen agents on the roster. You can set each one offline, paused or retired and keep a note. No agent is running and no AI is connected, so none can be marked available or busy."
      rec={crew}
      copyLabel="Copy this device’s crew states to the database"
    >
      {crew.mode === "database" && crew.notSaved > 0 ? (
        <div className="storage-banner">
          <p>{crew.notSaved} of {crew.items.length} agents are not in the database yet. Adding them saves each one as offline.</p>
          <button className="btn" type="button" disabled={crew.busy} onClick={() => void crew.seed()}>
            Add the crew to the database
          </button>
        </div>
      ) : null}
      <section>
        <h2>Core · {core.length}</h2>
        <ul className="list editable">{core.map(card)}</ul>
      </section>
      <section>
        <h2>Specialists · {specialists.length}</h2>
        <ul className="list editable">{specialists.map(card)}</ul>
      </section>
      <section>
        <h2>Conversations</h2>
        <p className="empty-note">None. Chatting with an agent needs a real AI connection, and none is connected.</p>
      </section>
    </RecordFrame>
  );
}

function WithParams() {
  const focus = useSearchParams().get("agent");
  return <Roster focus={focus} />;
}

export function BotCityScreen() {
  return (
    <Suspense fallback={<Roster focus={null} />}>
      <WithParams />
    </Suspense>
  );
}
