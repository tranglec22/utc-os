"use client";

import { useSyncExternalStore } from "react";
import { getItem } from "@/lib/store";
import { RoomLink } from "./RoomLink";

type Today = {
  focus?: string;
  commitment?: string;
  keyTasks?: string[];
  eveningReview?: string;
};

type Habit = { name: string; streak?: number };
type Goal = { name: string; done?: boolean };

function subscribe(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("utcos-mothership-store", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("utcos-mothership-store", onStoreChange);
  };
}

type Snapshot = { today: Today | null; habits: Habit[]; goals: Goal[] };

let cached: Snapshot & { raw: string } | null = null;

function snapshot(): Snapshot {
  const raw = [
    window.localStorage.getItem("utcos-mothership:today"),
    window.localStorage.getItem("utcos-mothership:habits"),
    window.localStorage.getItem("utcos-mothership:goals"),
  ].join("|");
  if (cached && cached.raw === raw) return cached;
  const next = {
    today: getItem<Today | null>("today", null),
    habits: getItem<Habit[]>("habits", []),
    goals: getItem<Goal[]>("goals", []),
    raw,
  };
  cached = next;
  return next;
}

const empty: Snapshot = { today: null, habits: [], goals: [] };

export function TodayScreen() {
  const { today, habits, goals } = useSyncExternalStore(subscribe, snapshot, () => empty);
  const hasAnything =
    (today && (today.focus || today.commitment || (today.keyTasks && today.keyTasks.length))) ||
    habits.length ||
    goals.length;

  return (
    <article className="room-page" data-lighting="gold-warm">
      <p className="room-kicker">Personal</p>
      <h1>Today</h1>
      <p className="blurb">
        This screen only shows data saved on this device, including anything imported from a UTC.OS shell backup. It does not fetch a server.
      </p>
      <div className="glass-panel stack">
        {!hasAnything ? (
          <p className="empty-note">
            No Today data on this device yet. Import a shell backup in Settings if you have one, or come back when this room is fully built.
          </p>
        ) : (
          <>
            {today?.focus ? (
              <section>
                <h2>Focus</h2>
                <p>{today.focus}</p>
              </section>
            ) : null}
            {today?.commitment ? (
              <section>
                <h2>Commitment</h2>
                <p>{today.commitment}</p>
              </section>
            ) : null}
            {today?.keyTasks && today.keyTasks.length ? (
              <section>
                <h2>Key tasks</h2>
                <ul className="list">
                  {today.keyTasks.map((task) => (
                    <li key={task}>{task}</li>
                  ))}
                </ul>
              </section>
            ) : null}
            {habits.length ? (
              <section>
                <h2>Habits</h2>
                <ul className="list">
                  {habits.map((habit) => (
                    <li key={habit.name}>
                      {habit.name}
                      {typeof habit.streak === "number" ? ` · streak ${habit.streak}` : ""}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {goals.length ? (
              <section>
                <h2>Goals</h2>
                <ul className="list">
                  {goals.map((goal) => (
                    <li key={goal.name}>
                      {goal.name}
                      {goal.done ? " · done" : ""}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        )}
        <RoomLink href="/settings" className="btn">
          Open Settings & Data
        </RoomLink>
      </div>
    </article>
  );
}
