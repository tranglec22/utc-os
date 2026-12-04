"use client";

import { useSearchParams } from "next/navigation";
import { AGENTS } from "@/lib/agents";

export function AgentHint() {
  const params = useSearchParams();
  const id = params.get("agent");
  const agent = AGENTS.find((item) => item.id === id);
  if (!agent) return null;
  return (
    <p className="blurb" style={{ marginTop: 12 }}>
      You asked for {agent.name} ({agent.role}). That office is not built yet.
    </p>
  );
}
