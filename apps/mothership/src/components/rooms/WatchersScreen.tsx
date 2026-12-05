"use client";

import { useState } from "react";
import { WATCHER_CADENCES, WATCHER_KINDS, type Watcher } from "@/lib/data/entities";
import { useRecords } from "@/lib/useRecords";
import { RecordFrame } from "./RecordFrame";

const KIND: Record<(typeof WATCHER_KINDS)[number], string> = {
  project_deadline: "Project deadline",
  business_lead: "Business lead",
  music_release: "Music release",
  file_sync: "File sync",
  subscription_renewal: "Subscription renewal",
  financial_deadline: "Financial deadline",
  connection_health: "Connection health",
  system_failure: "System failure",
  research_update: "Research update",
  social_publishing: "Social publishing",
  custom: "Custom",
};
const CADENCE: Record<(typeof WATCHER_CADENCES)[number], string> = {
  hourly: "every hour",
  daily: "every day",
  weekly: "every week",
  on_change: "when something changes",
};

export function WatchersScreen() {
  const rec = useRecords<Watcher>("watchers");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<string>("custom");
  const [target, setTarget] = useState("");
  const [cadence, setCadence] = useState<string>("daily");

  return (
    <RecordFrame
      kicker="Autopilot"
      title="Watchers & Autopilot"
      lighting="tactical"
      blurb="A watch list: write down what you want kept an eye on and how often. No background worker exists, so nothing here is watching anything yet."
      rec={rec}
      copyLabel="Copy this device’s watch list to the database"
    >
      <p className="safety-note" data-testid="watchers-status">
        Not running. There is no background worker, so these watches are a list only: nothing checks, alerts or acts on your behalf, and there is no on switch.
      </p>
      <form
        className="room-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void rec.create({ name, kind, target, cadence }).then((ok) => {
            if (ok) {
              setName("");
              setTarget("");
            }
          });
        }}
      >
        <label>
          <span>What to watch</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="For example: Domain renewal" />
        </label>
        <div className="form-row">
          <label>
            <span>Kind</span>
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {WATCHER_KINDS.map((k) => (
                <option key={k} value={k}>{KIND[k]}</option>
              ))}
            </select>
          </label>
          <label>
            <span>How often</span>
            <select value={cadence} onChange={(e) => setCadence(e.target.value)}>
              {WATCHER_CADENCES.map((c) => (
                <option key={c} value={c}>{CADENCE[c]}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          <span>Where or what exactly (optional)</span>
          <input value={target} onChange={(e) => setTarget(e.target.value)} maxLength={300} />
        </label>
        <button className="btn" type="submit" disabled={rec.busy}>
          Add to watch list
        </button>
      </form>
      <section>
        <h2>Watch list · {rec.items.length}</h2>
        {rec.items.length === 0 ? (
          <p className="empty-note">Nothing on the list yet.</p>
        ) : (
          <ul className="list editable">
            {rec.items.map((w) => (
              <li key={`${w.id}-${w.rev}`} className="wide">
                <span>
                  <strong>{w.name}</strong>
                  <span className="memory-detail">
                    {KIND[w.kind]} · {CADENCE[w.cadence]}
                    {w.target ? ` · ${w.target}` : ""}
                  </span>
                  <span className="status-tag" data-tone="off">Not running — no background worker exists</span>
                  <span className="memory-detail">Last check: never</span>
                </span>
                <span className="row-actions">
                  <button
                    type="button"
                    className="btn-quiet"
                    disabled={rec.busy}
                    onClick={() => {
                      if (window.confirm(`Remove “${w.name}” from the watch list?`)) void rec.remove(w.id);
                    }}
                  >
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2>Alerts</h2>
        <p className="empty-note">None. Nothing is running to raise one.</p>
      </section>
    </RecordFrame>
  );
}
