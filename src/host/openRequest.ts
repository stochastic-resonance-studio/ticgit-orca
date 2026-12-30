import type { TicgitService } from "../service/ticgitService";
import type { HostEnv, OpenRequestFile } from "./hostEnv";
import type { InboundMessage } from "./inbound";

const MAX_AGE_MS = 60_000;
const MIN_PREFIX = 6;
const ISO_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/;

export interface OpenRequest {
  /** A full Ticket id or a prefix of one. */
  ticket: string;
  /** When it was asked, in epoch milliseconds. */
  at: number;
}

/** Null when the text is not a request docs/open-request.md describes. */
export function parseOpenRequest(text: string): OpenRequest | null {
  let raw: { ticket?: unknown; at?: unknown } | null;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const ticket = raw?.ticket;
  const time = raw?.at;
  if (typeof ticket !== "string" || ticket.length < MIN_PREFIX) return null;
  if (typeof time !== "string" || !ISO_TIME.test(time)) return null;
  const at = Date.parse(time);
  return Number.isNaN(at) ? null : { ticket, at };
}

/** The one Ticket an id or prefix names; null when none does, or several do. */
function resolveTicket(ticket: string, tickets: readonly { id: string }[]): string | null {
  const matches = tickets.filter((t) => t.id.startsWith(ticket));
  return matches.length === 1 ? matches[0]!.id : (matches.find((t) => t.id === ticket)?.id ?? null);
}

export interface OpenRequestDeps {
  env: Pick<HostEnv, "openRequestFile">;
  service: TicgitService;
  /** Makes a Ticket the Selection on every page. */
  goto: (id: string) => void;
  /** Registers async work so the host can report when it has settled (tests). */
  onWork: (p: Promise<unknown>) => void;
}

/** The active Root's request file, watched from when git has located it. */
interface Armed {
  root: string;
  file: Promise<OpenRequestFile | null>;
  watcher: { dispose(): void } | null;
}

/**
 * Selects the Ticket another plugin asked for (docs/open-request.md). The file is read when it
 * changes and after every load, which covers a booting panel and a change of Root.
 *
 * The host cannot tell whether a panel is open: this worker outlives a closed one, and posts to it
 * vanish. So a request stays on disk until the page answers its `goto` with `show`, and a page that
 * boots before that gets it again.
 */
export function createOpenRequests({ env, service, goto, onWork }: OpenRequestDeps) {
  let armed: Armed | null = null;
  let reloadOwed = false;
  let sent: { id: string; text: string; file: OpenRequestFile; answered: boolean } | null = null;

  const check = async (reloadIfUnknown: boolean): Promise<void> => {
    const target = armed;
    const file = await target?.file;
    const text = await file?.read();
    if (!file || !text || armed !== target || text === sent?.text) return;
    if (service.state.loading) {
      // The end of the load checks again, but it may have listed the Tickets before this one existed.
      reloadOwed ||= reloadIfUnknown;
      return;
    }
    const mayReload = reloadIfUnknown || reloadOwed;
    reloadOwed = false;
    const request = parseOpenRequest(text);
    if (!request || Math.abs(Date.now() - request.at) >= MAX_AGE_MS) return;
    const id = resolveTicket(request.ticket, service.state.tickets);
    if (id === null) {
      if (mayReload) await service.refresh(); // it may have been created since the last load
      return;
    }
    sent = { id, text, file, answered: false };
    goto(id);
  };

  const disarm = () => {
    armed?.watcher?.dispose();
    armed = null;
  };

  const arm = async (root: string) => {
    const entry: Armed = { root, file: env.openRequestFile(root), watcher: null };
    armed = entry;
    const file = await entry.file;
    if (armed === entry) entry.watcher = file?.watch(() => onWork(check(true))) ?? null;
  };

  const changes = service.onDidChange(() => {
    const { activeRoot, untrusted, loading } = service.state;
    const root = untrusted ? null : activeRoot;
    if (root !== (armed?.root ?? null)) {
      disarm();
      if (root !== null) onWork(arm(root));
    }
    if (!loading) onWork(check(false));
  });

  return {
    /** Call with every page message, before it is dispatched. */
    onPageMessage(msg: InboundMessage) {
      if (sent === null || sent.answered) return;
      if (msg.command === "ready") sent = null; // a new page: the `goto` reached none, or one that is gone
      else if (msg.command === "show" && msg.id === sent.id) {
        sent.answered = true;
        onWork(sent.file.remove(sent.text));
      }
    },
    dispose() {
      changes.dispose();
      disarm();
    },
  };
}
