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
    parent: t.parent,
    children: t.children,
    dependsOn: t.dependsOn,
    blocks: t.blocks,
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

/** The ticket change history for the drawer (ticket `6c4b6d`). */
export function historyMessage(id: string, result: RunResult<HistoryEntry[]>) {
  return {
    command: "history",
    id,
    entries: result.ok ? result.value : [],
    error: result.ok ? "" : result.error,
  };
}

/** Repository ticket statistics message (ticket `d449a1`). */
export function statsMessage(result: RunResult<Stats>) {
  return {
    command: "stats",
    stats: result.ok ? result.value : null,
    error: result.ok ? "" : result.error,
  };
}

/** Users mailmap message (ticket `b77885`). */
export function usersMessage(result: RunResult<Record<string, string[]>>) {
  return {
    command: "users",
    users: result.ok ? result.value : {},
    error: result.ok ? "" : result.error,
  };
}

/** Writeup text message (ticket `b4c4f4`). */
export function writeupMessage(kind: "list" | "show", result: RunResult<string>) {
  return {
    command: "writeupText",
    kind,
    text: result.ok ? result.value : "",
    error: result.ok ? "" : result.error,
  };
}

/** Code review data message (ticket `7d6ec6`). */
export function reviewMessage(kind: "list" | "show", result: RunResult<string>) {
  return {
    command: "reviewData",
    kind,
    text: result.ok ? result.value : "",
    error: result.ok ? "" : result.error,
  };
}

