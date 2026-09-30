import type { TicgitService } from "../service/ticgitService";
import type { WebviewPort } from "./webviewPort";
import { detailMessage, stateMessage } from "./wireState";

/**
 * Connects one webview to the host service: maps inbound page messages to
 * service operations and mirrors every state change back as a `state` message.
 */
export function attachBridge(
  webview: WebviewPort,
  service: TicgitService,
  onWork: (p: Promise<unknown>) => void,
  openSetting: (id: string) => void,
  manageTrust: () => void,
) {
  // The open drawer: which Ticket in which Root, plus a sequence number so a
  // slow `show` never overwrites a newer one (or lands after the drawer closed).
  let drawer: { id: string; root: string | null } | null = null;
  let seq = 0;
  let seenTickets = service.state.tickets;

  const fetchDetail = async () => {
    if (drawer === null) return;
    const mine = ++seq;
    const ticket = await service.show(drawer.id);
    if (mine === seq && drawer !== null) void webview.postMessage(detailMessage(ticket));
  };

  const push = () => void webview.postMessage(stateMessage(service.state));
  const changes = service.onDidChange(() => {
    push();
    // Re-fetch once per completed load, never for intermediate states.
    const { tickets, loading, activeRoot } = service.state;
    if (tickets === seenTickets || loading) return;
    seenTickets = tickets;
    if (drawer !== null && drawer.root === null) drawer.root = activeRoot; // shown before the first load
    if (drawer !== null && drawer.root !== activeRoot) drawer = null; // another Root: the Ticket is gone
    else onWork(fetchDetail());
  });

  const inbound = webview.onDidReceiveMessage((raw) => {
    const msg = raw as { command?: unknown; root?: unknown; id?: unknown; value?: unknown } | null;
    const id = typeof msg?.id === "string" ? msg.id.trim() : "";
    const value = typeof msg?.value === "string" ? msg.value : "";
    const command = msg?.command;
    switch (command) {
      case "ready": // page booted: deliver initial state now, then load
        push();
        onWork(service.refresh());
        break;
      case "refresh":
        onWork(service.refresh());
        break;
      case "show": // open (or switch) the drawer; it then follows every reload
        if (typeof msg?.id === "string" && msg.id !== "") {
          drawer = { id: msg.id, root: service.state.activeRoot };
          onWork(fetchDetail());
        }
        break;
      // Single-field writes: each needs a ticket id; the value-carrying ones
      // also need a non-blank value (assign's blank value clears the assignee).
      case "setState":
        if (id && value.trim()) onWork(service.mutate(undefined, (c) => c.setState(id, value.trim())));
        break;
      case "assign":
        if (id) onWork(service.mutate(undefined, (c) => c.assign(id, value.trim() || null)));
        break;
      case "setPoints":
        if (id && value.trim()) onWork(service.mutate(undefined, (c) => c.setPoints(id, value.trim())));
        break;
      case "comment":
        if (id && value.trim()) onWork(service.mutate(undefined, (c) => c.comment(id, value)));
        break;
      case "checkout":
        if (id) onWork(service.mutate("checkout", (c) => c.checkout(id)));
        break;
      case "closeDetail":
        drawer = null;
        seq++; // drop any fetch still in flight
        break;
      case "setRoot":
        if (typeof msg?.root === "string") onWork(service.setRoot(msg.root));
        break;
      case "openGitSetting": // the Git-disabled empty state's button (ADR-0002)
        openSetting("git.enabled");
        break;
      case "openTiSetting": // the ti-not-found empty state's button
        openSetting("ticgit.binaryPath");
        break;
      case "manageTrust": // the Restricted Mode empty state's button
        manageTrust();
        break;
    }
  });

  return {
    dispose() {
      changes.dispose();
      inbound.dispose();
    },
  };
}
