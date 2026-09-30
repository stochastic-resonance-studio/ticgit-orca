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
  comments: Comment[];
  createdAt: string;
  createdBy: string;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
/** `ti` reports points as a JSON number (integers only); older fixtures carry a string. */
const pointsText = (v: unknown): string => (typeof v === "number" ? String(v) : str(v));
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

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
