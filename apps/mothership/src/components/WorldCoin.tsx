"use client";

import { useCallback, useSyncExternalStore } from "react";
import { getItem, setItem } from "@/lib/store";

export type World = "up2code" | "lilwiznap";

function readWorld(): World {
  const saved = getItem<World>("world", "up2code");
  return saved === "lilwiznap" ? "lilwiznap" : "up2code";
}

function subscribe(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("utcos-mothership-store", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("utcos-mothership-store", onStoreChange);
  };
}

export function WorldCoin() {
  const world = useSyncExternalStore(subscribe, readWorld, () => "up2code" as World);

  const flip = useCallback(() => {
    const next: World = world === "up2code" ? "lilwiznap" : "up2code";
    setItem("world", next);
    window.dispatchEvent(new Event("utcos-mothership-store"));
  }, [world]);

  return (
    <div className="coin" data-world={world}>
      <button
        type="button"
        onClick={flip}
        aria-label={
          world === "up2code"
            ? "World is UP2CODE. Flip to Lil Wiz-Nap."
            : "World is Lil Wiz-Nap. Flip to UP2CODE."
        }
      >
        {world === "up2code" ? "UP2CODE" : "Lil Wiz-Nap"}
      </button>
    </div>
  );
}
