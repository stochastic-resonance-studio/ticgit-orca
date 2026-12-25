import { countOpen, type HistoryEntry, type Stats, type Ticket } from "../cli/types";
import type { TicgitState } from "../service/state";
import type { RunResult } from "../service/ticgitService";


/** Ticket in the shape the webview front end consumes (kept from the JetBrains bridge). */
function wireTicket(t: Ticket) {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    state: t.state,
    status: t.status,
    assigned: t.assigned,
    points: t.points,
    priority: t.priority === null ? "" : String(t.priority),
    milestone: t.milestone,
    createdAt: t.createdAt,
    createdBy: t.createdBy, // ticket `6a8802`
    parent: t.parent,
    children: t.children,
    dependsOn: t.dependsOn,
    blocks: t.blocks,
    subissues: t.subissues, // ticket `c5af65`
    tags: t.tags,
    code: t.code, // ticket `89bcec`
    meta: t.meta, // ticket `89bcec`
    comments: t.comments.map((c) => ({ author: c.author, text: c.text })),
  };
}

export function stateMessage(state: TicgitState) {
  return {
    command: "state",
    state: {
      tickets: state.tickets.map(wireTicket),
      savedViews: state.savedViews.map((v) => ({
        name: v.name,
        status: v.status ?? "",
        state: v.state ?? "",
        tag: v.tag ?? "",
        assigned: v.assigned ?? "",
        order: v.order ?? "",
        search: v.search ?? "",
      })),
      currentUser: state.currentUser,
      metaRemoteConfigured: state.metaRemoteConfigured,
      ghAvailable: state.ghAvailable,
      roots: state.roots,
      activeRoot: state.activeRoot ?? "",
      gitDisabled: state.gitDisabled,
      binaryMissing: state.binaryMissing,
      initialized: state.initialized,
      managedBy: state.managed?.by ?? "",
      untrusted: state.untrusted,
      error: state.error,
      loading: state.loading,
      openCount: countOpen(state.tickets),
    },
  };
}

/** The drawer's content; `null` when the Ticket could not be fetched. */
export function detailMessage(ticket: Ticket | null) {
  return { command: "detail", ticket: ticket === null ? null : wireTicket(ticket) };
}

/** A result as the page reads it: the value (or its empty stand-in) and an error string, "" on success. */
function outcome<T>(result: RunResult<T>, empty: T): { value: T; error: string } {
  return result.ok ? { value: result.value, error: "" } : { value: empty, error: result.error };
}

/** The ticket change history for the drawer (ticket `6c4b6d`). */
export function historyMessage(id: string, result: RunResult<HistoryEntry[]>) {
  const { value, error } = outcome(result, []);
  return { command: "history", id, entries: value, error };
}

/** Repository ticket statistics message (ticket `d449a1`). */
export function statsMessage(result: RunResult<Stats>) {
  const { value, error } = outcome<Stats | null>(result, null);
  return { command: "stats", stats: value, error };
}

/** Users mailmap message (ticket `b77885`). */
export function usersMessage(result: RunResult<Record<string, string[]>>) {
  const { value, error } = outcome(result, {});
  return { command: "users", users: value, error };
}

/** Whether a panel reply carries the whole list or one item's detail. */
export type PanelView = "list" | "show";

/** A panel's raw `ti` text, as a list or a single item; `command` names the page handler. */
function textMessage(command: string, kind: PanelView, result: RunResult<string>) {
  const { value, error } = outcome(result, "");
  return { command, kind, text: value, error };
}

/** Writeup text message (ticket `b4c4f4`). */
export const writeupMessage = (kind: PanelView, result: RunResult<string>) => textMessage("writeupText", kind, result);

/** Code review data message (ticket `7d6ec6`). */
export const reviewMessage = (kind: PanelView, result: RunResult<string>) => textMessage("reviewData", kind, result);
