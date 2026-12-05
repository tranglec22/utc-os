"use client";

import { useState } from "react";
import { useRoomDocument } from "@/lib/useRoomDocument";
import { RoomLink } from "./RoomLink";
import { StorageBadge } from "./StorageBadge";

type Today = {
  focus?: string;
  commitment?: string;
  keyTasks?: string[];
  eveningReview?: string;
};

type Habit = { name: string; streak?: number };
type Goal = { name: string; done?: boolean };

const EMPTY_TODAY: Today = {};
const EMPTY_HABITS: Habit[] = [];
const EMPTY_GOALS: Goal[] = [];

function TodayEditor({ value, saving, onSave }: { value: Today; saving: boolean; onSave: (next: Today) => Promise<void> }) {
  const [focus, setFocus] = useState(value.focus ?? "");
  const [commitment, setCommitment] = useState(value.commitment ?? "");
  const [tasks, setTasks] = useState((value.keyTasks ?? []).join("\n"));
  const [review, setReview] = useState(value.eveningReview ?? "");

  return (
    <form
      className="room-form"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave({
          ...value,
          focus: focus.trim(),
          commitment: commitment.trim(),
          keyTasks: tasks.split("\n").map((t) => t.trim()).filter(Boolean),
          eveningReview: review.trim(),
        });
      }}
    >
      <label>
        <span>Focus</span>
        <input value={focus} onChange={(e) => setFocus(e.target.value)} maxLength={300} placeholder="The one thing that matters today" />
      </label>
      <label>
        <span>Commitment</span>
        <input value={commitment} onChange={(e) => setCommitment(e.target.value)} maxLength={300} placeholder="What you are promising yourself" />
      </label>
      <label>
        <span>Key tasks (one per line)</span>
        <textarea value={tasks} onChange={(e) => setTasks(e.target.value)} rows={4} maxLength={4000} />
      </label>
      <label>
        <span>Evening review</span>
        <textarea value={review} onChange={(e) => setReview(e.target.value)} rows={3} maxLength={4000} />
      </label>
      <button className="btn" type="submit" disabled={saving}>
        Save Today
      </button>
    </form>
  );
}

function NameList<Item extends { name: string }>({
  title,
  items,
  placeholder,
  onChange,
  render,
  extra,
}: {
  title: string;
  items: Item[];
  placeholder: string;
  onChange: (next: Item[]) => Promise<void>;
  render: (item: Item) => string;
  extra?: (item: Item, index: number) => React.ReactNode;
}) {
  const [draft, setDraft] = useState("");
  return (
    <section>
      <h2>{title}</h2>
      {items.length ? (
        <ul className="list editable">
          {items.map((item, index) => (
            <li key={`${item.name}-${index}`}>
              <span>{render(item)}</span>
              <span className="row-actions">
                {extra ? extra(item, index) : null}
                <button type="button" className="btn-quiet" onClick={() => void onChange(items.filter((_, i) => i !== index))}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty-note">None yet.</p>
      )}
      <form
        className="inline-add"
        onSubmit={(event) => {
          event.preventDefault();
          const name = draft.trim();
          if (!name) return;
          void onChange([...items, { name } as Item]);
          setDraft("");
        }}
      >
        <input aria-label={`Add to ${title}`} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} maxLength={200} />
        <button className="btn-quiet" type="submit">
          Add
        </button>
      </form>
    </section>
  );
}

export function TodayScreen() {
  const today = useRoomDocument<Today>("today", EMPTY_TODAY);
  const habits = useRoomDocument<Habit[]>("habits", EMPTY_HABITS);
  const goals = useRoomDocument<Goal[]>("goals", EMPTY_GOALS);

  const loading = today.loading || habits.loading || goals.loading;
  // Show the least-trusted place: if any part is only on the device, say so.
  const docs = [today, habits, goals];
  const place = docs.some((d) => d.place === "device-fallback")
    ? "device-fallback"
    : docs.every((d) => d.place === "database")
      ? "database"
      : docs.some((d) => d.place === "checking")
        ? "checking"
        : "device";
  const note = docs.find((d) => d.place === "device-fallback")?.note ?? docs.find((d) => d.deviceOnly)?.note ?? today.note;
  const pending = docs.filter((d) => d.deviceOnly);
  const saving = docs.some((d) => d.saving);

  return (
    <article className="room-page" data-lighting="gold-warm">
      <p className="room-kicker">Personal</p>
      <h1>Today</h1>
      <p className="blurb">
        Your focus, commitment, habits and goals. They save to the database when this server has one connected. Otherwise they stay on this device, and the label below always says which.
      </p>
      <StorageBadge place={place} note={note} saving={saving} />
      <div className="glass-panel stack">
        {pending.length ? (
          <div className="storage-banner">
            <p>Some of this is only on this device. Copy it to the database to keep it there.</p>
            <button
              className="btn"
              type="button"
              disabled={saving}
              onClick={() => {
                for (const d of pending) void d.copyToDatabase();
              }}
            >
              Copy this device’s Today data to the database
            </button>
          </div>
        ) : null}
        {loading ? (
          <p className="empty-note">Loading…</p>
        ) : (
          <>
            <TodayEditor value={today.value} saving={today.saving} onSave={today.save} />
            <NameList<Habit>
              title="Habits"
              items={habits.value}
              placeholder="Add a habit"
              onChange={habits.save}
              render={(h) => (typeof h.streak === "number" ? `${h.name} · streak ${h.streak}` : h.name)}
            />
            <NameList<Goal>
              title="Goals"
              items={goals.value}
              placeholder="Add a goal"
              onChange={goals.save}
              render={(g) => (g.done ? `${g.name} · done` : g.name)}
              extra={(goal, index) => (
                <button
                  type="button"
                  className="btn-quiet"
                  onClick={() => void goals.save(goals.value.map((g, i) => (i === index ? { ...g, done: !g.done } : g)))}
                >
                  {goal.done ? "Reopen" : "Mark done"}
                </button>
              )}
            />
          </>
        )}
        <RoomLink href="/settings" className="btn">
          Open Settings & Data
        </RoomLink>
      </div>
    </article>
  );
}
