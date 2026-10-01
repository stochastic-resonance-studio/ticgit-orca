export type TicketStatus = "open" | "closed" | "unknown";

export interface Comment {
  author: string;
  addedAt: string;
  text: string;
}

/**
 * A Ticket as `ti` reports it. `state` and `status` are carried through as
 * reported and never derived from each other (see CONTEXT.md); `status` is
 * "unknown" when `ti` does not report a recognised value (older `ti`).
 */
export interface Ticket {
  id: string;
  title: string;
  description: string;
  state: string;
  status: TicketStatus;
  assigned: string;
  points: string;
  priority: number | null;
  milestone: string;
  parent: string;
  children: string[];
  dependsOn: string[];
  blocks: string[];
  tags: string[];
  code: string; // ticket `89bcec`
  meta: Record<string, string>; // ticket `89bcec`
  comments: Comment[];
  createdAt: string;
  createdBy: string;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
/** `ti` reports points as a JSON number (integers only); older fixtures carry a string. */
const pointsText = (v: unknown): string => (typeof v === "number" ? String(v) : str(v));
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const strRecord = (v: unknown): Record<string, string> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const res: Record<string, string> = {};
  for (const [k, val] of Object.entries(v)) {
    if (typeof val === "string") res[k] = val;
  }
  return res;
};

function parseStatus(v: unknown): TicketStatus {
  return v === "open" || v === "closed" ? v : "unknown";
}

function parseComment(raw: any): Comment {
  return { author: str(raw?.author), addedAt: str(raw?.at), text: str(raw?.body) };
}

function parseTicket(raw: any): Ticket {
  return {
    id: str(raw?.id),
    title: str(raw?.title),
    description: str(raw?.description),
    state: str(raw?.state),
    status: parseStatus(raw?.status),
    assigned: str(raw?.assigned),
    points: pointsText(raw?.points),
    priority: typeof raw?.priority === "number" ? raw.priority : null,
    milestone: str(raw?.milestone),
    parent: str(raw?.parent),
    children: strList(raw?.children),
    dependsOn: strList(raw?.depends_on),
    blocks: strList(raw?.blocks),
    tags: strList(raw?.tags),
    code: str(raw?.code),
    meta: strRecord(raw?.meta),
    comments: Array.isArray(raw?.comments) ? raw.comments.map(parseComment) : [],
    createdAt: str(raw?.created_at),
    createdBy: str(raw?.created_by),
  };
}

/** One Ticket from `ti show --json`. */
export function parseTicketJson(text: string): Ticket {
  return parseTicket(JSON.parse(text));
}

export function parseTicketList(text: string): Ticket[] {
  const raw = JSON.parse(text);
  if (!Array.isArray(raw)) throw new Error("expected a JSON array of tickets from `ti list`");
  return raw.map(parseTicket);
}

/** Tickets whose Status is open. Reads Status directly, never State. */
export function countOpen(tickets: readonly Ticket[]): number {
  return tickets.filter((t) => t.status === "open").length;
}

/** One change log entry from `ti history` (ticket `6c4b6d`). */
export interface HistoryEntry {
  field: string;
  value: string;
  operation: string;
  email: string;
  at: string;
}

function parseHistoryEntry(raw: any): HistoryEntry {
  return {
    field: str(raw?.field),
    value: str(raw?.value),
    operation: str(raw?.operation),
    email: str(raw?.email),
    at: str(raw?.at),
  };
}

/** Parse change log entries from `ti history --json` (ticket `6c4b6d`). */
export function parseHistory(text: string): HistoryEntry[] {
  const raw = JSON.parse(text);
  if (!Array.isArray(raw)) throw new Error("expected a JSON array from `ti history`");
  return raw.map(parseHistoryEntry);
}

/**
 * Summary counters and breakdown maps from `ti stats` (ticket `d449a1`).
 */
export interface Stats {
  total: number;
  open: number;
  closed: number;
  created7d: number;
  closed7d: number;
  withComments: number;
  states: Record<string, number>;
  tags: Record<string, number>;
  assignees: Record<string, number>;
}

const num = (v: unknown): number => (typeof v === "number" ? v : 0);

function parseCountMap(v: unknown): Record<string, number> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const res: Record<string, number> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (typeof val === "number") {
      res[k] = val;
    }
  }
  return res;
}

/** Parse repository ticket statistics from `ti stats --json` (ticket `d449a1`). */
export function parseStats(text: string): Stats {
  const raw = JSON.parse(text);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("expected a JSON object from `ti stats`");
  }
  return {
    total: num(raw.total),
    open: num(raw.open),
    closed: num(raw.closed),
    created7d: num(raw.created_7d),
    closed7d: num(raw.closed_7d),
    withComments: num(raw.with_comments),
    states: parseCountMap(raw.states),
    tags: parseCountMap(raw.tags),
    assignees: parseCountMap(raw.assignees),
  };
}

/**
 * Parse users mailmap from `ti users --json` (ticket `b77885`).
 */
export function parseUsers(text: string): Record<string, string[]> {
  const raw = JSON.parse(text);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("expected a JSON object from `ti users`");
  }
  const res: Record<string, string[]> = {};
  for (const [k, val] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(val)) {
      res[k] = val.filter((item): item is string => typeof item === "string");
    }
  }
  return res;
}

