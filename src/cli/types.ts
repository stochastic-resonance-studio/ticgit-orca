export type TicketStatus = "open" | "closed" | "unknown";

export interface Comment {
  author: string;
  addedAt: string;
  text: string;
}

/**
 * One open sub-issue in the recursive tree `ti show` and `ti next` emit (ticket `c5af65`);
 * absent from `ti list`, so list rows carry an empty tree.
 */
export interface SubissueNode {
  id: string;
  title: string;
  state: string;
  subissues: SubissueNode[];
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
  subissues: SubissueNode[]; // ticket `c5af65`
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
/** The entries of a JSON object whose values pass `keep`; anything that is not an object gives {}. */
function recordOf<T>(v: unknown, keep: (val: unknown) => val is T): Record<string, T> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const res: Record<string, T> = {};
  for (const [k, val] of Object.entries(v)) {
    if (keep(val)) res[k] = val;
  }
  return res;
}
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number";
const strRecord = (v: unknown) => recordOf(v, isStr);

function parseStatus(v: unknown): TicketStatus {
  return v === "open" || v === "closed" ? v : "unknown";
}

function parseComment(raw: any): Comment {
  return { author: str(raw?.author), addedAt: str(raw?.at), text: str(raw?.body) };
}

/** The tree of a `subissues` array; anything that is not an array gives [], malformed nodes are dropped. */
function parseSubissues(v: unknown): SubissueNode[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((n) => n && typeof n === "object" && !Array.isArray(n))
    .map((n) => ({ id: str(n.id), title: str(n.title), state: str(n.state), subissues: parseSubissues(n.subissues) }));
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
    subissues: parseSubissues(raw?.subissues),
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

/**
 * The Tickets of a `--json` array reply, as `ti delete` prints them; blank output (nothing
 * deleted) is an empty list rather than a parse error (ticket `4f1eae`).
 */
export function parseTicketsJson(text: string): Ticket[] {
  return text.trim() === "" ? [] : parseTicketList(text);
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

/**
 * `ti` 0.4.1 emits `{action, field, value, by, at}`; older `ti` emitted
 * `{field, value, operation, email, at}`. Both map onto the one HistoryEntry shape
 * the webview reads (ticket `cb9074`).
 */
function parseHistoryEntry(raw: any): HistoryEntry {
  return {
    field: str(raw?.field),
    value: str(raw?.value),
    operation: str(raw?.action ?? raw?.operation),
    email: str(raw?.by ?? raw?.email),
    at: str(raw?.at),
  };
}

/** Parse change log entries from `ti history --json` (ticket `6c4b6d`). */
export function parseHistory(text: string): HistoryEntry[] {
  const raw = JSON.parse(text);
  if (!Array.isArray(raw)) throw new Error("expected a JSON array from `ti history`");
  // Newest first, whatever order `ti` lists them in; the sort is stable, so ties keep `ti`'s order.
  return raw.map(parseHistoryEntry).sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || 0);
}

/** A Ticket named by `ti sync --json` in its `pulled` and `updated` lists: the full id and the title. */
export interface SyncTicketRef {
  id: string;
  title: string;
}

/**
 * What one `ti sync --json` or `ti push --json` did (ticket `0352e0`): the Tickets the
 * pull brought in or changed, the count on the remote after the push, and how many times
 * the push merged a remote that advanced under it. `ti push` has no pull, so its lists are empty.
 */
export interface SyncResult {
  pulled: SyncTicketRef[];
  updated: SyncTicketRef[];
  pushedTotal: number | null;
  pushRetries: number;
}

function parseSyncRefs(v: unknown): SyncTicketRef[] {
  if (!Array.isArray(v)) return [];
  const refs: SyncTicketRef[] = [];
  for (const item of v) {
    if (!item || typeof item !== "object") continue;
    const { id, title } = item as Record<string, unknown>;
    if (typeof id === "string") refs.push({ id, title: str(title) });
  }
  return refs;
}

const nonNegInt = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

/**
 * Parses the JSON `ti sync` or `ti push` prints. Defensive by design: anything that is not a
 * JSON object gives null, and a missing or mistyped field takes its neutral value, so a
 * report-only reading can never fail a sync that succeeded.
 */
export function parseSyncResult(text: string): SyncResult | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  return {
    pulled: parseSyncRefs(o.pulled),
    updated: parseSyncRefs(o.updated),
    pushedTotal: nonNegInt(o.pushed_total),
    pushRetries: nonNegInt(o.push_retries) ?? 0,
  };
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

const parseCountMap = (v: unknown) => recordOf(v, isNum);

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

