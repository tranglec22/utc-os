"use client";

import { useState } from "react";
import {
  BATCH_LABEL,
  DEFAULT_EVERY_DAYS,
  DEFAULT_TEMPLATE,
  TREATMENTS,
  VISIBILITIES,
  batchReadiness,
  countsByTreatment,
  isFrozen,
  localParts,
  type ReleaseBatch,
  type ReleaseItem,
  type Treatment,
} from "@/lib/release/core";
import { useRelease, type Release } from "@/lib/useRelease";
import { RecordFrame } from "./RecordFrame";

const TREATMENT_LABEL: Record<Treatment, string> = { visualizer: "Visualizer", snippet: "Snippet", full: "Full video" };
const dateFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const when = (iso: string | null) => (iso ? `${dateFmt.format(new Date(iso))} ET` : "No date yet");

function ItemRow({ item, frozen, selected, onSelect, rec }: { item: ReleaseItem; frozen: boolean; selected: boolean; onSelect: (on: boolean) => void; rec: Release }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.videoTitle);
  const [description, setDescription] = useState(item.description);
  const [visibility, setVisibility] = useState<string>(item.visibility);
  const [treatment, setTreatment] = useState<string>(item.treatment);
  const [clip, setClip] = useState(String(item.clipSeconds ?? 20));
  const [date, setDate] = useState(item.scheduledAt ? localParts(item.scheduledAt).date : "");
  const name = item.videoTitle;

  const save = () => {
    const changes: Record<string, unknown> = {};
    if (title !== item.videoTitle) changes.videoTitle = title;
    if (description !== item.description) changes.description = description;
    if (visibility !== item.visibility) changes.visibility = visibility;
    if (treatment !== item.treatment || (treatment === "snippet" && Number(clip) !== item.clipSeconds)) {
      changes.treatment = treatment;
      if (treatment === "snippet") changes.clipSeconds = Number(clip);
    }
    if (item.scheduledAt && date && date !== localParts(item.scheduledAt).date) changes.scheduledDate = date;
    if (!Object.keys(changes).length) {
      setEditing(false);
      return;
    }
    void rec.updateItem(item.id, changes).then((ok) => ok && setEditing(false));
  };

  return (
    <li className="wide release-item" data-treatment={item.treatment} data-frozen={frozen} data-skipped={item.skipped}>
      <span>
        <label className="pick">
          <input type="checkbox" checked={selected} disabled={frozen} onChange={(e) => onSelect(e.target.checked)} aria-label={`Select ${name}`} />
          <strong>
            {item.trackNo ? `#${item.trackNo} ` : ""}
            {name}
          </strong>
        </label>
        <span className="memory-detail">
          {item.skipped ? "Skipped — not in the schedule" : when(item.scheduledAt)} · {item.visibility} · {TREATMENT_LABEL[item.treatment]}
        </span>
        {item.treatment === "snippet" ? (
          <>
            <span className="status-tag" data-tone="pending">Format: vertical short</span>
            <span className="memory-detail">
              Destination: YouTube Shorts · 15–30 s{item.clipSeconds ? ` (${item.clipSeconds} s)` : ""} · TikTok and Instagram Reels: not connected
            </span>
          </>
        ) : null}
        <span className="memory-detail">{item.ready ? "File ready" : "File not ready"}{item.fileLabel ? ` · ${item.fileLabel}` : ""}</span>
        {frozen ? <span className="status-tag" data-tone="off">Locked — batch decided</span> : null}
        {editing ? (
          <span className="room-form" style={{ marginTop: 8 }}>
            <label>
              <span>Video title</span>
              <input aria-label={`Video title for ${name}`} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} />
            </label>
            <label>
              <span>Description</span>
              <textarea aria-label={`Description for ${name}`} value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={5000} />
            </label>
            <div className="form-row">
              <label>
                <span>Visibility</span>
                <select aria-label={`Visibility for ${name}`} value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                  {VISIBILITIES.map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>Treatment</span>
                <select aria-label={`Treatment for ${name}`} value={treatment} onChange={(e) => setTreatment(e.target.value)}>
                  {TREATMENTS.map((t) => (
                    <option key={t} value={t}>{TREATMENT_LABEL[t]}</option>
                  ))}
                </select>
              </label>
            </div>
            {treatment === "snippet" ? (
              <label>
                <span>Snippet length (15 to 30 seconds) · destination YouTube Shorts</span>
                <input aria-label={`Seconds for ${name}`} type="number" min={15} max={30} value={clip} onChange={(e) => setClip(e.target.value)} />
                <span className="memory-detail">Other destinations: TikTok — not connected · Instagram Reels — not connected</span>
              </label>
            ) : null}
            {item.scheduledAt ? (
              <label>
                <span>Date (6:00 PM ET stays)</span>
                <input aria-label={`Date for ${name}`} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
            ) : null}
            <span className="row-actions">
              <button type="button" className="btn" disabled={rec.busy} onClick={save}>Save changes</button>
              <button type="button" className="btn-quiet" onClick={() => setEditing(false)}>Cancel</button>
            </span>
          </span>
        ) : null}
      </span>
      {frozen || editing ? null : (
        <span className="row-actions">
          {item.skipped ? (
            <button type="button" className="btn-quiet" disabled={rec.busy} onClick={() => void rec.op({ op: "skip", id: item.id, skipped: false })}>
              Restore {name}
            </button>
          ) : (
            <>
              <button type="button" className="btn-quiet" disabled={rec.busy} aria-label={`Move ${name} earlier`} onClick={() => void rec.op({ op: "move", id: item.id, direction: "up" })}>
                Earlier
              </button>
              <button type="button" className="btn-quiet" disabled={rec.busy} aria-label={`Move ${name} later`} onClick={() => void rec.op({ op: "move", id: item.id, direction: "down" })}>
                Later
              </button>
              <button type="button" className="btn-quiet" disabled={rec.busy} aria-label={`Skip ${name}`} onClick={() => void rec.op({ op: "skip", id: item.id, skipped: true })}>
                Skip
              </button>
            </>
          )}
          <button type="button" className="btn-quiet" disabled={rec.busy} aria-label={`Edit ${name}`} onClick={() => setEditing(true)}>
            Edit
          </button>
          <button
            type="button"
            className="btn-quiet"
            disabled={rec.busy}
            aria-label={`Remove ${name}`}
            onClick={() => {
              if (window.confirm(`Remove “${name}” from the queue?`)) void rec.deleteItem(item.id);
            }}
          >
            Remove
          </button>
        </span>
      )}
    </li>
  );
}

function BatchCard({ batch, rec, selected, setSelected }: { batch: ReleaseBatch; rec: Release; selected: Set<string>; setSelected: (s: Set<string>) => void }) {
  const state = { items: rec.items, batches: rec.batches };
  const members = rec.items.filter((i) => i.batchNo === batch.batchNo && !i.skipped).sort((a, b) => a.position - b.position);
  const ready = batchReadiness(state, batch.batchNo);
  const first = members[0]?.scheduledAt;
  const last = members[members.length - 1]?.scheduledAt;
  const onDevice = rec.mode !== "database";
  return (
    <section className="batch glass-inset" data-batch={batch.batchNo} data-status={batch.status}>
      <h3>
        Batch {batch.batchNo} · {members.length} video{members.length === 1 ? "" : "s"}
      </h3>
      {first ? <p className="memory-detail">{when(first)}{last && last !== first ? ` → ${when(last)}` : ""}</p> : null}
      <p className="status-tag" data-tone={batch.status === "waiting" ? "pending" : "off"} data-testid={`batch-${batch.batchNo}-status`}>
        {BATCH_LABEL[batch.status]}
      </p>
      {batch.status === "approved" ? (
        <p className="memory-detail">
          Approved by {batch.decidedBy}{batch.decidedAt ? ` · ${dateFmt.format(new Date(batch.decidedAt))} ET` : ""}. {onDevice ? "This is a note on this device only. " : ""}Nothing has been uploaded: YouTube is not connected.
        </p>
      ) : null}
      {batch.status === "rejected" ? (
        <p className="memory-detail">Rejected by {batch.decidedBy}{batch.decidedAt ? ` · ${dateFmt.format(new Date(batch.decidedAt))} ET` : ""}. This batch will not go out.</p>
      ) : null}
      {batch.status === "waiting" ? (
        <>
          {!ready.ok ? <p className="memory-detail">Can’t be approved yet. {ready.problems.join(" ")}</p> : null}
          <span className="row-actions">
            <button type="button" className="btn" disabled={rec.busy || !ready.ok} onClick={() => void rec.decide(batch.id, "approved")}>
              Approve batch {batch.batchNo}
            </button>
            <button type="button" className="btn-quiet" disabled={rec.busy} onClick={() => void rec.decide(batch.id, "rejected")}>
              Reject batch {batch.batchNo}
            </button>
          </span>
        </>
      ) : null}
      <ul className="list editable">
        {members.map((i) => (
          <ItemRow
            key={`${i.id}-${i.rev}`}
            item={i}
            frozen={isFrozen(i, rec.batches)}
            selected={selected.has(i.id)}
            onSelect={(on) => {
              const next = new Set(selected);
              if (on) next.add(i.id);
              else next.delete(i.id);
              setSelected(next);
            }}
            rec={rec}
          />
        ))}
      </ul>
    </section>
  );
}

export function ReleaseQueueScreen() {
  const rec = useRelease();
  const [text, setText] = useState("");
  const [template, setTemplate] = useState(DEFAULT_TEMPLATE);
  const [start, setStart] = useState("");
  const [every, setEvery] = useState(String(DEFAULT_EVERY_DAYS));
  const [time, setTime] = useState("18:00");
  const [visibility, setVisibility] = useState("");
  const [shift, setShift] = useState("1");
  const [bulk, setBulk] = useState<string>("visualizer");
  const [bulkClip, setBulkClip] = useState("20");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const counts = countsByTreatment(rec.items);
  const active = rec.items.length - counts.skipped;
  const loose = rec.items.filter((i) => i.batchNo === null).sort((a, b) => a.position - b.position);
  const looseSkipped = loose.filter((i) => i.skipped);
  const looseUnscheduled = loose.filter((i) => !i.skipped);
  const decided = rec.batches.filter((b) => b.status !== "waiting").length;
  const bulkBody = (ids: string[] | "all") => ({ op: "treatment", ids, treatment: bulk, ...(bulk === "snippet" ? { clipSeconds: Number(bulkClip) } : {}) });
  const firstDate = rec.items.find((i) => i.scheduledAt && !i.skipped)?.scheduledAt;

  return (
    <RecordFrame
      kicker="Music"
      title="YouTube Release Queue"
      lighting="magenta-gold"
      blurb="Plan the order and dates for a run of videos, group them into batches of four, and approve each batch by hand. This is a plan: it never uploads."
      rec={rec}
      copyLabel="Copy this device’s queue to the database"
    >
      <p className="safety-note" data-testid="youtube-status">
        <strong>YouTube: not connected — nothing will upload.</strong> {rec.status.youtubeReason} An approved batch only moves to “Approved — waiting for YouTube connection”. TikTok and Instagram Reels: not connected.
        {rec.mode === "device" ? " Approvals made on this device are notes on this device, not authorization." : ""}
      </p>

      <section data-testid="treatment-counts">
        <h2>{active} video{active === 1 ? "" : "s"} in the plan</h2>
        <ul className="count-row">
          {TREATMENTS.map((t) => (
            <li key={t} data-count={t}>
              <strong>{counts[t]}</strong>
              <span>{TREATMENT_LABEL[t]}</span>
            </li>
          ))}
          <li data-count="skipped">
            <strong>{counts.skipped}</strong>
            <span>Skipped</span>
          </li>
        </ul>
        <p className="memory-detail">Snippets are 15–30 second vertical shorts for YouTube Shorts. The video files are made privately outside this app; the queue only names them.</p>
      </section>

      <form
        className="room-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          void rec.importText(text, template).then((ok) => ok && setText(""));
        }}
      >
        <h2>Import the track list</h2>
        <label>
          <span>Paste a track list (JSON or CSV)</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder='[{"track#": 1, "title": "…", "visibility": "private", "file path": "…", "ready": true}]' />
        </label>
        <label>
          <span>Title template</span>
          <input value={template} onChange={(e) => setTemplate(e.target.value)} maxLength={80} />
          <span className="memory-detail">Default is just the track title. For example: &lt;Track Title&gt; – Lil Wiz-Nap</span>
        </label>
        <span className="row-actions">
          <button className="btn" type="submit" disabled={rec.busy || !text.trim()}>Import pasted list</button>
          {rec.mode === "database" ? (
            <button className="btn-quiet" type="button" disabled={rec.busy || !rec.status.manifestConfigured} onClick={() => void rec.importManifest(template)}>
              Read the server manifest
            </button>
          ) : null}
          <button className="btn-quiet" type="button" disabled={rec.busy || !rec.items.length} onClick={() => void rec.op({ op: "template", template })}>
            Apply template to all titles
          </button>
        </span>
        {rec.mode === "database" && !rec.status.manifestConfigured ? (
          <p className="memory-detail">No server manifest is set (MOTHERSHIP_RELEASE_MANIFEST), so only pasting works.</p>
        ) : null}
        {rec.mode === "device" ? <p className="memory-detail">Reading the server manifest needs a database server, so on this device only pasting works.</p> : null}
      </form>

      <form
        className="room-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!start) return;
          void rec.op({ op: "schedule", startDate: start, everyDays: Number(every), time, ...(visibility ? { visibility } : {}) });
        }}
      >
        <h2>Schedule</h2>
        <p className="memory-detail">
          One video every {every || DEFAULT_EVERY_DAYS} days at {time || "18:00"} New York time, in batches of 4. Skipped videos are left out. Batches already decided are not changed.
        </p>
        <div className="form-row">
          <label>
            <span>Start date</span>
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            <span>Days between videos</span>
            <input type="number" min={1} max={30} value={every} onChange={(e) => setEvery(e.target.value)} />
          </label>
        </div>
        <div className="form-row">
          <label>
            <span>Time (New York)</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          <label>
            <span>Visibility</span>
            <select value={visibility} onChange={(e) => setVisibility(e.target.value)}>
              <option value="">Keep each video’s own (private unless changed)</option>
              {VISIBILITIES.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
            <span className="memory-detail">Public is not allowed.</span>
          </label>
        </div>
        <span className="row-actions">
          <button className="btn" type="submit" disabled={rec.busy || !start || !active}>
            {rec.batches.length ? "Rebuild schedule" : "Build schedule"}
          </button>
        </span>
        {rec.batches.length && firstDate ? <p className="memory-detail">Now starts {when(firstDate)}. {decided ? `${decided} batch${decided === 1 ? " is" : "es are"} decided and stay as they are.` : ""}</p> : null}
      </form>

      {rec.batches.some((b) => b.status === "waiting") ? (
        <div className="room-form">
          <label>
            <span>Shift every undecided date by days (negative moves earlier)</span>
            <input type="number" value={shift} onChange={(e) => setShift(e.target.value)} aria-label="Shift by days" />
          </label>
          <span className="row-actions">
            <button className="btn-quiet" type="button" disabled={rec.busy || !Number(shift)} onClick={() => void rec.op({ op: "shift", days: Number(shift) })}>
              Shift dates
            </button>
          </span>
        </div>
      ) : null}

      {rec.items.length ? (
        <div className="room-form" data-testid="bulk-bar">
          <h2>Treatment</h2>
          <div className="form-row">
            <label>
              <span>Set to</span>
              <select aria-label="Treatment for the chosen videos" value={bulk} onChange={(e) => setBulk(e.target.value)}>
                {TREATMENTS.map((t) => (
                  <option key={t} value={t}>{TREATMENT_LABEL[t]}</option>
                ))}
              </select>
            </label>
            {bulk === "snippet" ? (
              <label>
                <span>Seconds (15–30)</span>
                <input type="number" min={15} max={30} value={bulkClip} onChange={(e) => setBulkClip(e.target.value)} aria-label="Snippet seconds for the chosen videos" />
              </label>
            ) : null}
          </div>
          {bulk === "snippet" ? <p className="memory-detail">Format: vertical short · destination YouTube Shorts only. TikTok and Instagram Reels: not connected.</p> : null}
          <span className="row-actions">
            <button className="btn" type="button" disabled={rec.busy || !selected.size} onClick={() => void rec.op(bulkBody([...selected])).then((ok) => ok && setSelected(new Set()))}>
              Apply to {selected.size} selected
            </button>
            <button className="btn-quiet" type="button" disabled={rec.busy} onClick={() => void rec.op(bulkBody("all"))}>
              Apply to all
            </button>
          </span>
        </div>
      ) : null}

      <section>
        <h2>Batches · {rec.batches.length}</h2>
        {rec.batches.length === 0 ? <p className="empty-note">No batches yet. Import tracks, then build the schedule.</p> : null}
        {rec.batches.map((b) => (
          <BatchCard key={`${b.id}-${b.rev}-${rec.items.length}`} batch={b} rec={rec} selected={selected} setSelected={setSelected} />
        ))}
      </section>

      {looseUnscheduled.length ? (
        <section>
          <h2>Not scheduled yet · {looseUnscheduled.length}</h2>
          <ul className="list editable">
            {looseUnscheduled.map((i) => (
              <ItemRow key={`${i.id}-${i.rev}`} item={i} frozen={false} selected={selected.has(i.id)} onSelect={(on) => { const n = new Set(selected); if (on) n.add(i.id); else n.delete(i.id); setSelected(n); }} rec={rec} />
            ))}
          </ul>
        </section>
      ) : null}
      {looseSkipped.length ? (
        <section>
          <h2>Skipped · {looseSkipped.length}</h2>
          <ul className="list editable">
            {looseSkipped.map((i) => (
              <ItemRow key={`${i.id}-${i.rev}`} item={i} frozen={false} selected={selected.has(i.id)} onSelect={(on) => { const n = new Set(selected); if (on) n.add(i.id); else n.delete(i.id); setSelected(n); }} rec={rec} />
            ))}
          </ul>
          <p className="memory-detail">Restore a video and rebuild the schedule to put it back in line.</p>
        </section>
      ) : null}

      <section>
        <h2>Uploads</h2>
        <p className="empty-note">None. YouTube is not connected, so nothing has been or will be uploaded from here.</p>
      </section>
    </RecordFrame>
  );
}
