import { countOpen, type Ticket } from "../cli/types";
import type { TicgitState } from "../service/state";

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
