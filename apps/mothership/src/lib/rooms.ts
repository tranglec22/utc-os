export type Lighting =
  | "gold-warm"
  | "cool-violet"
  | "magenta-gold"
  | "tactical"
  | "amber-safe"
  | "neutral";

export type RoomStatus = "built" | "placeholder";

export type Room = {
  id: string;
  title: string;
  deck: string;
  blurb: string;
  lighting: Lighting;
  status: RoomStatus;
  href: string;
  nav?: "primary" | "more";
  shortLabel?: string;
};

export const ROOMS: Room[] = [
  { id: "command", title: "Command Center", deck: "Bridge", blurb: "AXION console, viewport, and agent ring.", lighting: "gold-warm", status: "built", href: "/", nav: "primary", shortLabel: "Command" },
  { id: "bot-city", title: "Bot City", deck: "Agent Command", blurb: "The crew roster. No agent is connected yet.", lighting: "cool-violet", status: "built", href: "/rooms/bot-city", nav: "primary", shortLabel: "Crew" },
  { id: "second-brain", title: "Second Brain", deck: "Memory", blurb: "Memories, knowledge, and the Brain Map.", lighting: "cool-violet", status: "built", href: "/rooms/second-brain", nav: "more" },
  { id: "inbox", title: "Universal Inbox", deck: "Capture", blurb: "Capture and review incoming work.", lighting: "neutral", status: "built", href: "/rooms/inbox", nav: "more" },
  { id: "files", title: "File Management", deck: "Capture", blurb: "An index of your files and links.", lighting: "neutral", status: "built", href: "/rooms/files", nav: "more" },
  { id: "mission-control", title: "Mission Control", deck: "Operations", blurb: "Missions and their objectives.", lighting: "gold-warm", status: "built", href: "/rooms/mission-control", nav: "more" },
  { id: "agent-board", title: "Agent Board", deck: "Agent Command", blurb: "Tasks across the crew.", lighting: "cool-violet", status: "built", href: "/rooms/agent-board", nav: "more" },
  { id: "workflows", title: "Workflow Orchestrator", deck: "Operations", blurb: "Workflow drafts. Nothing can run yet.", lighting: "tactical", status: "built", href: "/rooms/workflows", nav: "more" },
  { id: "skills", title: "Skills Engine", deck: "Operations", blurb: "Skill drafts. Nothing can run yet.", lighting: "gold-warm", status: "built", href: "/rooms/skills", nav: "more" },
  { id: "approvals", title: "Action Center", deck: "Operations", blurb: "Approvals you decide by hand. Nothing executes.", lighting: "tactical", status: "built", href: "/rooms/approvals", nav: "more" },
  { id: "watchers", title: "Watchers & Autopilot", deck: "Operations", blurb: "A watch list. Nothing is running yet.", lighting: "tactical", status: "built", href: "/rooms/watchers", nav: "more" },
  { id: "today", title: "Today", deck: "Personal", blurb: "Focus, habits, and the daily plan.", lighting: "gold-warm", status: "built", href: "/rooms/today", nav: "primary", shortLabel: "Today" },
  { id: "up2code", title: "UP2CODE Ops", deck: "Business", blurb: "Contractor and business deck.", lighting: "tactical", status: "placeholder", href: "/rooms/up2code", nav: "primary", shortLabel: "UP2CODE" },
  { id: "job-radar", title: "Job Radar", deck: "Business", blurb: "Pittsburgh lead radar.", lighting: "tactical", status: "placeholder", href: "/rooms/job-radar", nav: "more" },
  { id: "forge", title: "Luxury Forge", deck: "Production", blurb: "Product development and verify work.", lighting: "gold-warm", status: "placeholder", href: "/rooms/forge", nav: "more" },
  { id: "music", title: "Lil Wiz-Nap Music", deck: "Music", blurb: "Play your songs. Queue, scrubber, and lock screen controls.", lighting: "magenta-gold", status: "built", href: "/rooms/music", nav: "primary", shortLabel: "Music" },
  { id: "jukebox", title: "Cosmic Jukebox", deck: "Music", blurb: "Your library and the player that follows you between rooms.", lighting: "magenta-gold", status: "built", href: "/rooms/jukebox", nav: "more" },
  { id: "release-queue", title: "YouTube Release Queue", deck: "Music", blurb: "Plan uploads and approve batches. YouTube is not connected, so nothing uploads.", lighting: "magenta-gold", status: "built", href: "/rooms/release-queue", nav: "more" },
  { id: "mastering", title: "Audio Mastering", deck: "Music", blurb: "Mastering studio.", lighting: "magenta-gold", status: "placeholder", href: "/rooms/mastering", nav: "more" },
  { id: "album", title: "Album Builder", deck: "Music", blurb: "Album sequences and packaging.", lighting: "magenta-gold", status: "placeholder", href: "/rooms/album", nav: "more" },
  { id: "dojo", title: "Dojo Video", deck: "Music", blurb: "Dojo intro and music video system.", lighting: "magenta-gold", status: "placeholder", href: "/rooms/dojo", nav: "more" },
  { id: "visualizer", title: "Visualizer Studio", deck: "Music", blurb: "Audio visualizers.", lighting: "magenta-gold", status: "placeholder", href: "/rooms/visualizer", nav: "more" },
  { id: "photocraft", title: "PhotoCraft", deck: "Production", blurb: "Image studio.", lighting: "magenta-gold", status: "placeholder", href: "/rooms/photocraft", nav: "more" },
  { id: "thumbnails", title: "Thumbnail Studio", deck: "Production", blurb: "Thumbnails and covers.", lighting: "magenta-gold", status: "placeholder", href: "/rooms/thumbnails", nav: "more" },
  { id: "social", title: "Social Command", deck: "Release", blurb: "Social scheduling (Metricool later).", lighting: "tactical", status: "placeholder", href: "/rooms/social", nav: "more" },
  { id: "releases", title: "Release Management", deck: "Release", blurb: "Distribution and release checklist.", lighting: "magenta-gold", status: "placeholder", href: "/rooms/releases", nav: "more" },
  { id: "products", title: "Digital Products", deck: "Production", blurb: "Digital product suite.", lighting: "gold-warm", status: "placeholder", href: "/rooms/products", nav: "more" },
  { id: "hundred-days", title: "100-Day Challenge", deck: "Personal", blurb: "The 100-day program.", lighting: "gold-warm", status: "placeholder", href: "/rooms/hundred-days", nav: "more" },
  { id: "survival", title: "Survival Academy", deck: "Preparedness", blurb: "Pepper’s preparedness academy.", lighting: "amber-safe", status: "placeholder", href: "/rooms/survival", nav: "more" },
  { id: "money", title: "Money Center", deck: "Operations", blurb: "Money and financial overview.", lighting: "gold-warm", status: "placeholder", href: "/rooms/money", nav: "more" },
  { id: "research", title: "Research Scout", deck: "Operations", blurb: "Research and source-linked findings.", lighting: "cool-violet", status: "placeholder", href: "/rooms/research", nav: "more" },
  { id: "connections", title: "Connections Registry", deck: "System", blurb: "Tools and connection status.", lighting: "tactical", status: "placeholder", href: "/rooms/connections", nav: "more" },
  { id: "vault", title: "Connections Vault", deck: "System", blurb: "Server-side encrypted secrets.", lighting: "tactical", status: "placeholder", href: "/rooms/vault", nav: "more" },
  { id: "security", title: "Security", deck: "System", blurb: "Bastion and system administration.", lighting: "tactical", status: "placeholder", href: "/rooms/security", nav: "more" },
  { id: "voice", title: "Voice OS", deck: "System", blurb: "Spoken operating system.", lighting: "cool-violet", status: "placeholder", href: "/rooms/voice", nav: "more" },
  { id: "search", title: "Global Search", deck: "System", blurb: "Ask UTC.OS and search memory.", lighting: "cool-violet", status: "placeholder", href: "/rooms/search", nav: "more" },
  { id: "usage", title: "Usage Center", deck: "System", blurb: "Usage, cost, and budgets.", lighting: "tactical", status: "placeholder", href: "/rooms/usage", nav: "more" },
  { id: "activity", title: "Activity Timeline", deck: "System", blurb: "Event bus and activity log.", lighting: "cool-violet", status: "placeholder", href: "/rooms/activity", nav: "more" },
  { id: "settings", title: "Settings & Data", deck: "System", blurb: "World, import, and local data.", lighting: "neutral", status: "built", href: "/settings", nav: "more" },
];

/**
 * Room light colors for the directory and room glow.
 * gold-warm, cool-violet, and the purple/gold family come from sampled
 * bridge tokens; tactical, amber-safe, magenta-gold, and neutral are chosen
 * tints that stay inside the purple-gold language.
 */
export const LIGHT_HEX: Record<Lighting, string> = {
  "gold-warm": "#e9c188",
  "cool-violet": "#8452cb",
  "magenta-gold": "#c77aa8",
  tactical: "#6f8fd6",
  "amber-safe": "#d9a05b",
  neutral: "#a9a197",
};

export const LIGHT_LABEL: Record<Lighting, string> = {
  "gold-warm": "Warm gold",
  "cool-violet": "Cool violet",
  "magenta-gold": "Magenta gold",
  tactical: "Tactical blue",
  "amber-safe": "Amber safe",
  neutral: "Neutral",
};

export function roomById(id: string): Room | undefined {
  return ROOMS.find((r) => r.id === id);
}

export function roomFromPath(pathname: string): Room {
  if (pathname === "/" || pathname === "") return ROOMS[0];
  if (pathname === "/settings" || pathname.startsWith("/settings/")) {
    return roomById("settings")!;
  }
  const match = pathname.match(/^\/rooms\/([^/]+)/);
  if (match) {
    const found = roomById(match[1]);
    if (found) return found;
  }
  return ROOMS[0];
}

export const PRIMARY_NAV = ROOMS.filter((r) => r.nav === "primary");
