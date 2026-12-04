"use client";

import { useEffect, useState } from "react";

export function OfflineIndicator() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  return (
    <span
      className="offline-pill"
      data-state={online ? "online" : "offline"}
      title={online ? "This device is online. Connection to Agent Core is not implied." : "This device is offline."}
    >
      {online ? "Online" : "Offline"}
    </span>
  );
}
