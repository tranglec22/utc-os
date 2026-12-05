import { DataError } from "./errors.ts";

/**
 * The record-style rooms: Agent Board, Mission Control, Inbox, Workflows, Files.
 * Shapes, allowed values and validation live here, pure and shared, so the server routes and the
 * on-device fallback follow exactly the same rules.
 */

export const ENTITIES = ["tasks", "missions", "inbox", "workflows", "files", "approvals", "skills", "watchers"] as const;
export type Entity = (typeof ENTITIES)[number];
export function isEntity(value: string): value is Entity {
  return (ENTITIES as readonly string[]).includes(value);
}

/** Crew roster ids that can be assigned work. Mirrors src/lib/agents.ts. */
export const CREW_IDS = [
  "margaret", "kara", "jarvis", "sauce", "bastion", "pepper", "casanova",
  "prime", "claude-code", "hermes", "vega", "forge", "muse", "ledger", "statute", "archive",
] as const;

export const TASK_STATUSES = ["todo", "in_progress", "blocked", "done", "cancelled"] as const;
export const MISSION_STATUSES = ["planned", "active", "blocked", "done", "cancelled"] as const;
export const INBOX_STATUSES = ["pending", "processing", "processed", "rejected"] as const;
export const FILE_PROVIDERS = ["local-device", "other"] as const; // Google Drive is not connected
export const FILE_SENSITIVITY = ["private", "public-safe"] as const;
export const APPROVAL_SUBJECTS = ["external_message", "publish", "spend", "deploy", "data_deletion", "other"] as const;
/** What an owner may do to a pending request. "pending" is never settable: asking is never approving. */
export const APPROVAL_DECISIONS = ["approved", "rejected", "cancelled"] as const;
export const WATCHER_KINDS = [
  "project_deadline", "business_lead", "music_release", "file_sync", "subscription_renewal",
  "financial_deadline", "connection_health", "system_failure", "research_update", "social_publishing", "custom",
] as const;
export const WATCHER_CADENCES = ["hourly", "daily", "weekly", "on_change"] as const;
/** Agent states the app may set. "available" and "busy" need a real runtime to report them, and none exists. */
export const CREW_STATES_SETTABLE = ["offline", "paused", "retired"] as const;

export type Task = {
  id: string; title: string; detail: string; status: (typeof TASK_STATUSES)[number];
  priority: number; assigneeSlug: string | null; createdAt: string; rev: string;
};
export type Mission = {
  id: string; title: string; objective: string; status: (typeof MISSION_STATUSES)[number];
  leadAgentSlug: string | null; createdAt: string; rev: string;
};
export type InboxItem = {
  id: string; title: string; text: string; sourceType: string; status: (typeof INBOX_STATUSES)[number];
  notes: string; createdAt: string; rev: string;
};
export type Workflow = {
  id: string; name: string; slug: string; steps: string[]; version: number; enabled: boolean;
  createdAt: string; rev: string;
};
export type FileRecord = {
  id: string; name: string; mimeType: string; sizeBytes: number | null;
  storageProvider: (typeof FILE_PROVIDERS)[number]; externalRef: string | null;
  sensitivity: (typeof FILE_SENSITIVITY)[number]; createdAt: string; rev: string;
};
export type Approval = {
  id: string; subjectType: (typeof APPROVAL_SUBJECTS)[number]; summary: string; detail: string;
  requestedBySlug: string | null; status: "pending" | "approved" | "rejected" | "expired" | "cancelled";
  decidedBy: string | null; decidedAt: string | null; reason: string; createdAt: string; rev: string;
};
export type Skill = {
  id: string; name: string; slug: string; description: string; instructions: string; version: number;
  enabled: boolean; createdAt: string; rev: string;
};
export type Watcher = {
  id: string; kind: (typeof WATCHER_KINDS)[number]; name: string; target: string;
  cadence: (typeof WATCHER_CADENCES)[number]; notes: string; enabled: boolean; lastRunAt: string | null;
  createdAt: string; rev: string;
};
export type EntityRecord = Task | Mission | InboxItem | Workflow | FileRecord | Approval | Skill | Watcher;

type Input = Record<string, unknown>;
const bad = (code: string, message: string) => new DataError(400, code, message);

function text(input: Input, key: string, max: number, opts: { required?: boolean; label?: string } = {}): string | undefined {
  const raw = input[key];
  if (raw === undefined) {
    if (opts.required) throw bad(`${key}-required`, `${opts.label ?? key} is required.`);
    return undefined;
  }
  if (raw === null) return "";
  if (typeof raw !== "string") throw bad(`${key}-invalid`, `${opts.label ?? key} must be text.`);
  const value = raw.trim();
  if (opts.required && !value) throw bad(`${key}-required`, `${opts.label ?? key} is required.`);
  if (value.length > max) throw bad(`${key}-too-long`, `${opts.label ?? key} is too long.`);
  return value;
}

function choice<T extends string>(input: Input, key: string, allowed: readonly T[]): T | undefined {
  const raw = input[key];
  if (raw === undefined) return undefined;
  if (typeof raw !== "string" || !(allowed as readonly string[]).includes(raw)) {
    throw bad(`${key}-invalid`, `${key} must be one of: ${allowed.join(", ")}.`);
  }
  return raw as T;
}

function crew(input: Input, key: string): string | null | undefined {
  const raw = input[key];
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  if (typeof raw !== "string" || !(CREW_IDS as readonly string[]).includes(raw)) {
    throw bad(`${key}-invalid`, "That crew member is not on the roster.");
  }
  return raw;
}

function intIn(input: Input, key: string, min: number, max: number): number | undefined {
  const raw = input[key];
  if (raw === undefined) return undefined;
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < min || raw > max) {
    throw bad(`${key}-invalid`, `${key} must be a whole number from ${min} to ${max}.`);
  }
  return raw;
}

export function slugify(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return slug || "workflow";
}

export type Fields = Record<string, unknown>;

/** Validate a new record. Unknown fields are ignored. Defaults are applied. */
export function validateCreate(entity: Entity, input: unknown): Fields {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw bad("bad-body", "Send a JSON object.");
  const i = input as Input;
  switch (entity) {
    case "tasks":
      return {
        title: text(i, "title", 200, { required: true, label: "Title" }),
        detail: text(i, "detail", 5000) ?? "",
        status: choice(i, "status", TASK_STATUSES) ?? "todo",
        priority: intIn(i, "priority", 1, 5) ?? 3,
        assigneeSlug: crew(i, "assigneeSlug") ?? null,
      };
    case "missions":
      return {
        title: text(i, "title", 200, { required: true, label: "Title" }),
        objective: text(i, "objective", 5000) ?? "",
        status: choice(i, "status", MISSION_STATUSES) ?? "planned",
        leadAgentSlug: crew(i, "leadAgentSlug") ?? null,
      };
    case "inbox":
      return {
        title: text(i, "title", 200, { required: true, label: "Title" }),
        text: text(i, "text", 20000) ?? "",
        status: choice(i, "status", INBOX_STATUSES) ?? "pending",
        notes: text(i, "notes", 2000) ?? "",
      };
    case "workflows": {
      const stepsRaw = i.steps;
      let steps: string[] = [];
      if (stepsRaw !== undefined) {
        if (!Array.isArray(stepsRaw) || stepsRaw.length > 50 || stepsRaw.some((s) => typeof s !== "string" || s.length > 300)) {
          throw bad("steps-invalid", "Steps must be up to 50 short lines of text.");
        }
        steps = (stepsRaw as string[]).map((s) => s.trim()).filter(Boolean);
      }
      return { name: text(i, "name", 120, { required: true, label: "Name" }), steps };
    }
    case "approvals":
      // No status field here on purpose: every request starts pending, whatever the caller sends.
      return {
        subjectType: choice(i, "subjectType", APPROVAL_SUBJECTS) ?? "other",
        summary: text(i, "summary", 500, { required: true, label: "Summary" }),
        detail: text(i, "detail", 5000) ?? "",
        requestedBySlug: crew(i, "requestedBySlug") ?? null,
      };
    case "skills":
      return {
        name: text(i, "name", 120, { required: true, label: "Name" }),
        description: text(i, "description", 500) ?? "",
        instructions: text(i, "instructions", 10000) ?? "",
      };
    case "watchers":
      return {
        kind: choice(i, "kind", WATCHER_KINDS) ?? "custom",
        name: text(i, "name", 120, { required: true, label: "Name" }),
        target: text(i, "target", 300) ?? "",
        cadence: choice(i, "cadence", WATCHER_CADENCES) ?? "daily",
        notes: text(i, "notes", 2000) ?? "",
      };
    case "files": {
      const provider = choice(i, "storageProvider", FILE_PROVIDERS) ?? "local-device";
      const name = text(i, "name", 255, { required: true, label: "File name" });
      let sizeBytes: number | null = null;
      if (i.sizeBytes !== undefined && i.sizeBytes !== null) {
        if (typeof i.sizeBytes !== "number" || !Number.isInteger(i.sizeBytes) || i.sizeBytes < 0) {
          throw bad("sizeBytes-invalid", "Size must be a whole number of bytes.");
        }
        sizeBytes = i.sizeBytes;
      }
      let externalRef: string | null = null;
      if (provider === "other") {
        const link = text(i, "externalRef", 2000, { required: true, label: "Link" })!;
        let url: URL;
        try {
          url = new URL(link);
        } catch {
          throw bad("externalRef-invalid", "The link must be a full https:// address.");
        }
        if (url.protocol !== "https:") throw bad("externalRef-invalid", "The link must start with https://.");
        externalRef = url.toString();
      }
      return {
        name,
        mimeType: text(i, "mimeType", 100) ?? "",
        sizeBytes,
        storageProvider: provider,
        externalRef,
        sensitivity: choice(i, "sensitivity", FILE_SENSITIVITY) ?? "private",
      };
    }
  }
}

/** Validate a partial update. Only fields that may change are accepted. */
export function validatePatch(entity: Entity, input: unknown): Fields {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw bad("bad-body", "Send a JSON object.");
  const i = input as Input;
  const out: Fields = {};
  const set = (key: string, value: unknown) => {
    if (value !== undefined) out[key] = value;
  };
  switch (entity) {
    case "tasks":
      set("title", text(i, "title", 200, { label: "Title", required: i.title !== undefined }));
      set("detail", text(i, "detail", 5000));
      set("status", choice(i, "status", TASK_STATUSES));
      set("priority", intIn(i, "priority", 1, 5));
      set("assigneeSlug", crew(i, "assigneeSlug"));
      break;
    case "missions":
      set("title", text(i, "title", 200, { label: "Title", required: i.title !== undefined }));
      set("objective", text(i, "objective", 5000));
      set("status", choice(i, "status", MISSION_STATUSES));
      set("leadAgentSlug", crew(i, "leadAgentSlug"));
      break;
    case "inbox":
      set("status", choice(i, "status", INBOX_STATUSES));
      set("notes", text(i, "notes", 2000));
      break;
    case "workflows": {
      if (i.name !== undefined) set("name", text(i, "name", 120, { required: true, label: "Name" }));
      if (i.steps !== undefined) set("steps", validateCreate("workflows", { name: "x", steps: i.steps }).steps);
      break;
    }
    case "files":
      if (i.name !== undefined) set("name", text(i, "name", 255, { required: true, label: "File name" }));
      set("sensitivity", choice(i, "sensitivity", FILE_SENSITIVITY));
      break;
    case "approvals": {
      // The only change an owner can make is a decision, and only to approved, rejected or cancelled.
      const status = choice(i, "status", APPROVAL_DECISIONS);
      if (status === undefined) throw bad("status-required", "Choose approved, rejected or cancelled.");
      set("status", status);
      set("reason", text(i, "reason", 1000));
      break;
    }
    case "skills":
      if (i.name !== undefined) set("name", text(i, "name", 120, { required: true, label: "Name" }));
      set("description", text(i, "description", 500));
      set("instructions", text(i, "instructions", 10000));
      break;
    case "watchers":
      if (i.name !== undefined) set("name", text(i, "name", 120, { required: true, label: "Name" }));
      set("target", text(i, "target", 300));
      set("cadence", choice(i, "cadence", WATCHER_CADENCES));
      set("notes", text(i, "notes", 2000));
      break;
  }
  if (!Object.keys(out).length) throw bad("nothing-to-change", "No allowed fields to change.");
  return out;
}
