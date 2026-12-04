export type Agent = {
  id: string;
  name: string;
  initials: string;
  role: string;
  kind: "core" | "specialist";
};

export const AGENTS: Agent[] = [
  { id: "margaret", name: "Margaret", initials: "MG", role: "CEO / Executive Intelligence", kind: "core" },
  { id: "kara", name: "Kara", initials: "KA", role: "Chief of Staff", kind: "core" },
  { id: "jarvis", name: "Jarvis", initials: "JV", role: "CTO / System Intelligence", kind: "core" },
  { id: "sauce", name: "Sauce Sensei", initials: "SS", role: "Creative Director", kind: "core" },
  { id: "bastion", name: "Bastion", initials: "BA", role: "Security / Verification", kind: "core" },
  { id: "pepper", name: "Pepper", initials: "PP", role: "Preparedness", kind: "core" },
  { id: "prime", name: "Prime", initials: "PR", role: "Specialist", kind: "specialist" },
  { id: "claude-code", name: "Claude Code", initials: "CC", role: "Specialist", kind: "specialist" },
  { id: "hermes", name: "Hermes", initials: "HM", role: "Specialist", kind: "specialist" },
  { id: "vega", name: "Vega", initials: "VG", role: "Specialist", kind: "specialist" },
  { id: "forge", name: "Forge", initials: "FG", role: "Specialist", kind: "specialist" },
  { id: "muse", name: "Muse", initials: "MU", role: "Specialist", kind: "specialist" },
  { id: "ledger", name: "Ledger", initials: "LD", role: "Specialist", kind: "specialist" },
  { id: "statute", name: "Statute", initials: "ST", role: "Specialist", kind: "specialist" },
  { id: "archive", name: "Archive", initials: "AR", role: "Specialist", kind: "specialist" },
];

export const CORE_AGENTS = AGENTS.filter((a) => a.kind === "core");
export const SPECIALISTS = AGENTS.filter((a) => a.kind === "specialist");
