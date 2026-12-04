export type PortraitStatus = "confirmed" | "pending-cody" | "stand-in";

export type Agent = {
  id: string;
  name: string;
  initials: string;
  role: string;
  kind: "core" | "specialist";
  /** Tracks whether a real portrait is locked. Visuals are still generic silhouettes. */
  portraitStatus: PortraitStatus;
};

export const AGENTS: Agent[] = [
  { id: "margaret", name: "Margaret", initials: "MG", role: "CEO / Executive Intelligence", kind: "core", portraitStatus: "confirmed" },
  { id: "kara", name: "Kara", initials: "KA", role: "Chief of Staff", kind: "core", portraitStatus: "confirmed" },
  { id: "jarvis", name: "Jarvis", initials: "JV", role: "CTO / System Intelligence", kind: "core", portraitStatus: "confirmed" },
  { id: "sauce", name: "Sauce Sensei", initials: "SS", role: "Creative Director", kind: "core", portraitStatus: "confirmed" },
  { id: "bastion", name: "Bastion", initials: "BA", role: "Security / Verification", kind: "core", portraitStatus: "confirmed" },
  { id: "pepper", name: "Pepper", initials: "PP", role: "Preparedness", kind: "core", portraitStatus: "confirmed" },
  { id: "casanova", name: "Casanova", initials: "CA", role: "Communications & Relations", kind: "core", portraitStatus: "confirmed" },
  { id: "prime", name: "Prime", initials: "PR", role: "Specialist", kind: "specialist", portraitStatus: "stand-in" },
  { id: "claude-code", name: "Claude Code", initials: "CC", role: "Specialist", kind: "specialist", portraitStatus: "stand-in" },
  { id: "hermes", name: "Hermes", initials: "HM", role: "Specialist", kind: "specialist", portraitStatus: "stand-in" },
  { id: "vega", name: "Vega", initials: "VG", role: "Specialist", kind: "specialist", portraitStatus: "stand-in" },
  { id: "forge", name: "Forge", initials: "FG", role: "Specialist", kind: "specialist", portraitStatus: "stand-in" },
  { id: "muse", name: "Muse", initials: "MU", role: "Specialist", kind: "specialist", portraitStatus: "stand-in" },
  { id: "ledger", name: "Ledger", initials: "LD", role: "Specialist", kind: "specialist", portraitStatus: "stand-in" },
  { id: "statute", name: "Statute", initials: "ST", role: "Specialist", kind: "specialist", portraitStatus: "stand-in" },
  { id: "archive", name: "Archive", initials: "AR", role: "Specialist", kind: "specialist", portraitStatus: "stand-in" },
];

export const CORE_AGENTS = AGENTS.filter((a) => a.kind === "core");
export const SPECIALISTS = AGENTS.filter((a) => a.kind === "specialist");
