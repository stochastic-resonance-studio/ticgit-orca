import type { TicgitClient } from "../cli/ticgitClient";
import type { TicgitService } from "../service/ticgitService";
import type { WebviewPort } from "./webviewPort";
import { tiOperations } from "./commands";
import type { HostEnv } from "./hostEnv";
import { configMessage, resolveUiConfig } from "./uiConfig";
import { detailMessage, stateMessage } from "./wireState";

/**
 * Connects one webview to the host service: maps inbound page messages to
 * service operations and mirrors every state change back as a `state` message.
 */
export function attachBridge(
  port: WebviewPort,
  service: TicgitService,
  onWork: (p: Promise<unknown>) => void,
  openSetting: (id: string) => void,
  manageTrust: () => void,
  settings: HostEnv["config"],
  /** Consumes a New Ticket command issued before this page existed (ticket `4e03a0`); true at most once. */
  takeNewTicketRequest: () => boolean,
) {
  // Once disposed (view or editor tab closed) nothing more is posted, even by work still in flight.
  let disposed = false;
  const webview: WebviewPort = {
    ...port,
    postMessage: (message) => (disposed ? Promise.resolve(false) : port.postMessage(message)),
  };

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

  // UI settings (ticket `c07bc3`): pushed on boot and whenever the effective values change.
  let sentConfig: string | null = null;
  const pushConfig = () => {
    const config = resolveUiConfig(settings.ui());
    const key = JSON.stringify(config);
    if (key === sentConfig) return;
    sentConfig = key;
    void webview.postMessage(configMessage(config));
  };
  const configChanges = settings.onDidChange(pushConfig);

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

  // Focus fallback (ticket `e05235`): reload when the view regains focus, so it stays
  // current even if the file watcher is off or failed. A load already running covers it.
  const refreshOnFocus = () => {
    if (!service.state.loading) onWork(service.refresh());
  };
  const visibility = webview.onDidChangeVisibility?.((visible) => visible && refreshOnFocus());

  const inbound = webview.onDidReceiveMessage((raw) => {
    const msg = raw as { command?: unknown; root?: unknown; id?: unknown; value?: unknown } | null;
    const id = typeof msg?.id === "string" ? msg.id.trim() : "";
    const value = typeof msg?.value === "string" ? msg.value : "";
    const command = msg?.command;
    const fields = msg as Record<string, unknown> | null;
    switch (command) {
      case "ready": // page booted: deliver settings and initial state now, then load
        drawer = null; // a rebuilt page starts with its drawer closed
        seq++;
        sentConfig = null;
        pushConfig();
        push();
        if (takeNewTicketRequest()) void webview.postMessage(newTicketMessage);
        onWork(tiOperations.refresh(service));
        break;
      case "refresh":
        onWork(tiOperations.refresh(service));
        break;
      case "reloadView": // the error state's Reload button (ticket `4e03a0`): rebuild the page, or just reload the data
        if (webview.reload) webview.reload();
        else onWork(tiOperations.refresh(service));
        break;
      case "focus": // the page regained focus (bridge.js)
        refreshOnFocus();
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
        if (id && value.trim()) {
          const move = () => service.mutate(undefined, (c) => c.setState(id, value.trim()));
          // A blocked card dropped under the WARN policy (ticket `803ade`) carries its warning: the
          // page can't ask itself, as webviews ignore window.confirm.
          const warning = text(fields?.confirm).trim();
          if (!warning) onWork(move());
          else onWork(service.confirm(warning, "Move anyway").then((yes) => (yes ? move() : undefined)));
        }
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
      // Sub-issue and Dependency links (ticket `7ec184`). `value` is the other Ticket; a
      // blank parent un-parents, while a dependency needs one.
      case "setParent":
        if (id) onWork(service.mutate(undefined, (c) => c.setParent(id, value.trim() || null)));
        break;
      case "addDep":
        if (id && value.trim()) onWork(service.mutate(undefined, (c) => c.addDependency(id, value.trim())));
        break;
      case "removeDep":
        if (id && value.trim()) onWork(service.mutate(undefined, (c) => c.removeDependency(id, value.trim())));
        break;
      case "create": {
        // The form rejects a blank title itself; a message that slips past is dropped.
        const title = text(fields?.title).trim();
        if (!title) break;
        const args = {
          title,
          description: text(fields?.description).trim(),
          tags: csv(fields?.tags),
          assigned: text(fields?.assigned).trim(),
          parent: text(fields?.parent).trim(),
        };
        onWork(service.mutate(undefined, (c) => c.newTicket(args)));
        break;
      }
      case "editBatch": {
        const op = batchOp(id, fields ?? {});
        if (op) onWork(service.mutate(undefined, op));
        break;
      }
      case "saveView": {
        // Only the dimensions `ti list` can round-trip; the page drops the rest.
        const name = text(fields?.name).trim();
        if (!name) break;
        const filters = {
          status: text(fields?.status).trim(),
          tag: text(fields?.tag).trim(),
          assigned: text(fields?.assigned).trim(),
          order: text(fields?.order).trim(),
        };
        onWork(service.mutate("saveView", (c) => c.saveView(name, filters)));
        break;
      }
      case "deleteView":
        if (value.trim()) onWork(service.mutate("deleteView", (c) => c.deleteView(value.trim())));
        break;
      // Ticket metadata exchange (ticket `d872f6`); labelled so failures and successes get friendly text.
      case "sync":
        onWork(tiOperations.sync(service));
        break;
      case "push":
        onWork(tiOperations.push(service));
        break;
      case "importGh":
        onWork(tiOperations.importGh(service));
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
      disposed = true;
      changes.dispose();
      configChanges.dispose();
      inbound.dispose();
      visibility?.dispose();
    },
  };
}

/** Asks the page to open its create form (ticket `4e03a0`). */
export const newTicketMessage = { command: "newTicket" } as const;

const text = (v: unknown): string => (typeof v === "string" ? v : "");
const has = (v: unknown): v is string => typeof v === "string";
const csv = (v: unknown): string[] =>
  text(v)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Builds one write applying every present field change to a Ticket in a fixed
 * order: title and description (one `edit`), state, assigned, points, priority,
 * milestone, then tag adds and removes (one `tag` each, since `ti` refuses both in one call). An absent key makes no CLI
 * call. Blank `assigned` and `priority` clear the field; a blank state, points
 * or milestone is treated as absent, since `ti` would only reject it. The
 * first failing call stops the batch. Returns null when there is nothing to
 * run: no Ticket id, no change, or a title/description change with a blank
 * title (`edit` rewrites both, so the title is required).
 */
function batchOp(id: string, ch: Record<string, unknown>): ((c: TicgitClient) => Promise<void>) | null {
  if (!id) return null;
  const editsBody = has(ch.title) || has(ch.description);
  const title = text(ch.title).trim();
  if (editsBody && !title) return null;
  const state = text(ch.state).trim();
  const points = text(ch.points).trim();
  const milestone = text(ch.milestone).trim();
  const add = csv(ch.tagsAdd);
  const remove = csv(ch.tagsRemove);
  const assigned = has(ch.assigned) ? ch.assigned.trim() : null;
  const priority = has(ch.priority) ? ch.priority.trim() : null;
  const steps: Array<(c: TicgitClient) => Promise<void>> = [];
  if (editsBody) steps.push((c) => c.edit(id, title, text(ch.description).trim()));
  if (state) steps.push((c) => c.setState(id, state));
  if (assigned !== null) steps.push((c) => c.assign(id, assigned || null));
  if (points) steps.push((c) => c.setPoints(id, points));
  if (priority !== null) steps.push((c) => c.setPriority(id, priority));
  if (milestone) steps.push((c) => c.setMilestone(id, milestone));
  if (add.length || remove.length) steps.push((c) => c.tag(id, add, remove));
  if (steps.length === 0) return null;
  return async (c) => {
    for (const step of steps) await step(c);
  };
}
