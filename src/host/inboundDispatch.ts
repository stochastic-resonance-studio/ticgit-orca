import { batchEditOp } from "../cli/batchEdit";
import { clipboardInstallHint } from "../orca/clipboard";
import type { TicgitService } from "../service/ticgitService";
import { tiOperations } from "./commands";
import type { DrawerTracker } from "./drawerTracker";
import type { HostEnv } from "./hostEnv";
import type { CopyKind, InboundMessage } from "./inbound";
import type { WebviewPort } from "./webviewPort";
import { dispatchPanel, isPanelMessage } from "./panels";
import { historyMessage, statsMessage } from "./wireState";


/** What handling a page message can touch: the service, the page itself and the host's own actions. */
export interface DispatchContext {
  service: TicgitService;
  webview: WebviewPort;
  env: Pick<HostEnv, "openSetting" | "manageTrust" | "notifications" | "clipboard">;
  drawer: DrawerTracker;
  onWork: (p: Promise<unknown>) => void;
  /** Re-delivers settings and current state, as a booting page needs them. */
  pushInitial: () => void;
  /** Posts the current state even if the page was already sent it (ticket `ceb11b`). */
  resendState: () => void;
  refreshOnFocus: () => void;
  /** Consumes a New Ticket command issued before this page existed (ticket `4e03a0`); true at most once. */
  takeNewTicketRequest: () => boolean;
  takeGotoRequest: () => string | null;
  onNext: () => Promise<void>;
}

/** Asks the page to open its create form (ticket `4e03a0`). */
export const newTicketMessage = { command: "newTicket" } as const;

/** Names what was being copied and, where the user has to install them, the tools a copy needs. */
function copyFailureText(kind: CopyKind): string {
  const hint = clipboardInstallHint();
  return `Could not copy the Ticket ${kind} to the clipboard.${hint && ` ${hint}`}`;
}

/** Runs one validated page message: every command maps to a service operation or a host action. */
export function dispatchInbound(msg: InboundMessage, ctx: DispatchContext): void {
  const { service, webview, env, drawer, onWork } = ctx;
  if (isPanelMessage(msg)) return dispatchPanel(msg, { service, webview, onWork });
  /** Asks before a write, but not about one the Root's manager refuses anyway (ticket `665659`). */
  const askFirst = async (verb: string, question: string, accept: string, write: () => Promise<void>) => {
    if ((await service.allows(verb)) && (await env.notifications.confirm(question, accept))) await write();
  };
  switch (msg.command) {
    case "ready": { // page booted: deliver settings and initial state now, then load
      drawer.close(); // a rebuilt page starts with its drawer closed
      ctx.pushInitial();
      if (ctx.takeNewTicketRequest()) void webview.postMessage(newTicketMessage);
      const gotoId = ctx.takeGotoRequest();
      if (gotoId) void webview.postMessage({ command: "goto", id: gotoId });
      onWork(service.refresh());
      break;
    }
    case "refresh":
      onWork(service.refresh());
      break;
    case "resend": // the page lost part of a message, maybe the state (ticket `ceb11b`)
      ctx.resendState();
      onWork(service.refresh());
      break;
    case "next":
      onWork(ctx.onNext());
      break;
    case "reloadView": // the error state's Reload button (ticket `4e03a0`): rebuild the page, or just reload the data
      if (webview.reload) webview.reload();
      else onWork(service.refresh());
      break;
    case "focus": // the page regained focus (bridge.js)
      ctx.refreshOnFocus();
      break;
    case "copyId": // ticket `b31e9a`; the page confirms only once the clipboard took it
      onWork(
        env.clipboard.writeText(msg.text).then(
          () => void webview.postMessage({ command: "copied", id: msg.text }),
          () => env.notifications.show({ level: "error", message: copyFailureText(msg.kind), actions: [] }),
        ),
      );
      break;
    case "history": // ticket `6c4b6d`
      onWork(
        service.run((c) => c.history(msg.id)).then((r) => void webview.postMessage(historyMessage(msg.id, r))),
      );
      break;
    case "stats": // ticket `d449a1`
      onWork(service.run((c) => c.stats()).then((r) => void webview.postMessage(statsMessage(r))));
      break;
    case "show": // open (or switch) the drawer; it then follows every reload
      drawer.open(msg.id);
      break;
    case "closeDetail":
      drawer.close();
      break;
    case "setState": {
      const move = () => service.mutate(undefined, (c) => c.setState(msg.id, msg.state));
      // A blocked card dropped under the WARN policy (ticket `803ade`) carries its warning: the
      // page can't ask itself, as webviews ignore window.confirm.
      if (!msg.confirm) onWork(move());
      else onWork(askFirst("state", msg.confirm, "Move anyway", move));
      break;
    }
    case "assign":
      onWork(service.mutate(undefined, (c) => c.assign(msg.id, msg.assignee)));
      break;
    case "setPoints":
      onWork(service.mutate(undefined, (c) => c.setPoints(msg.id, msg.points)));
      break;
    case "setPriority": // ticket `01eea3`
      onWork(service.mutate(undefined, (c) => c.setPriority(msg.id, msg.priority)));
      break;
    case "comment":
      onWork(service.mutate(undefined, (c) => c.comment(msg.id, msg.text)));
      break;
    case "setCode": // ticket `89bcec`
      onWork(service.mutate(undefined, (c) => c.setCode(msg.id, msg.code)));
      break;
    case "setMeta": // ticket `89bcec`
      onWork(service.mutate(undefined, (c) => c.setMeta(msg.id, msg.field, msg.value)));
      break;
    case "checkout":
      onWork(service.mutate("checkout", (c) => c.checkout(msg.id)));
      break;
    case "close":
      onWork(service.mutate("close", (c) => c.close(msg.id)));
      break;
    // Confirmed on the host, as webviews ignore window.confirm (ticket `4f1eae`). The open drawer
    // closes by itself: its next re-fetch finds no Ticket and posts an empty detail.
    case "deleteTicket": {
      const title = service.state.tickets.find((t) => t.id === msg.id)?.title || msg.id;
      const message = `Delete “${title}” and all of its sub-issues? This permanently removes the ticket from TicGit and cannot be undone.`;
      onWork(askFirst("delete", message, "Delete", () => service.mutate(undefined, (c) => c.deleteTickets([msg.id]).then(() => undefined))));
      break;
    }
    case "setParent":
      onWork(service.mutate(undefined, (c) => c.setParent(msg.id, msg.parent)));
      break;
    case "addDep":
      onWork(service.mutate(undefined, (c) => c.addDependency(msg.id, msg.dep)));
      break;
    case "removeDep":
      onWork(service.mutate(undefined, (c) => c.removeDependency(msg.id, msg.dep)));
      break;
    case "create":
      onWork(service.mutate(undefined, (c) => c.newTicket(msg.ticket)));
      break;
    case "editBatch": {
      const op = batchEditOp(msg.id, msg.changes);
      if (op) onWork(service.mutate(undefined, op));
      break;
    }
    case "saveView":
      onWork(service.mutate("saveView", (c) => c.saveView(msg.name, msg.filters)));
      break;
    case "deleteView":
      onWork(service.mutate("deleteView", (c) => c.deleteView(msg.name)));
      break;
    // In-panel Initialize TicGit (ticket `692da4`).
    case "init":
      onWork(
        env.notifications
          .confirm(
            "Initialize TicGit in this repository? This runs `ti init`, which creates the ticket metadata store. It does not change your working tree.",
            "Initialize",
          )
          .then((yes) => (yes ? service.mutate("init", (c) => c.init()) : undefined)),
      );
      break;
    // Ticket metadata exchange (ticket `d872f6`); labelled so failures and successes get friendly text.
    case "sync":
    case "push":
      onWork(tiOperations[msg.command](service));
      break;
    case "importGh": // ticket `e1d31f`
      onWork(service.mutate("importGh", (c) => c.importGh(msg.repo ?? undefined)));
      break;
    case "importLinear": // ticket `e1d31f`
      onWork(service.mutate("importLinear", (c) => c.importLinear(msg.team ?? undefined, msg.limit ?? undefined)));
      break;
    case "setRoot":
      onWork(service.setRoot(msg.root));
      break;
    case "openGitSetting": // the Git-disabled empty state's button (ADR-0002)
      env.openSetting("git.enabled");
      break;
    case "openTiSetting": // the ti-not-found empty state's button
      env.openSetting("ticgit.binaryPath");
      break;
    case "manageTrust": // the Restricted Mode empty state's button
      env.manageTrust();
      break;
    default:
      return assertNever(msg);
  }
}

function assertNever(msg: never): never {
  throw new Error(`unhandled page message ${JSON.stringify(msg)}`);
}
