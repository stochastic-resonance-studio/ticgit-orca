import type { TicgitService } from "../service/ticgitService";
import type { WebviewPort } from "./webviewPort";
import { createConfigPusher } from "./configPusher";
import { createDrawerTracker } from "./drawerTracker";
import type { HostEnv } from "./hostEnv";
import { parseInbound, type InboundMessage } from "./inbound";
import { dispatchInbound } from "./inboundDispatch";
import { stateMessage } from "./wireState";

export { newTicketMessage } from "./inboundDispatch";

/** What the bridge needs of the host beside the page itself. */
export interface BridgeDeps {
  service: TicgitService;
  env: Pick<HostEnv, "config" | "openSetting" | "manageTrust" | "notifications" | "clipboard">;
  onWork: (p: Promise<unknown>) => void;
  /** Consumes a New Ticket command issued before this page existed (ticket `4e03a0`); true at most once. */
  takeNewTicketRequest: () => boolean;
  takeGotoRequest: () => string | null;
  onNext: () => Promise<void>;
  /** Sees every valid page message before it is dispatched. */
  onPageMessage: (msg: InboundMessage) => void;
}

/**
 * Connects one webview to the host service: maps inbound page messages to
 * service operations and mirrors every state change back as a `state` message.
 */
export function attachBridge(port: WebviewPort, { service, env, onWork, takeNewTicketRequest, takeGotoRequest, onNext, onPageMessage }: BridgeDeps) {
  // Once disposed (view or editor tab closed) nothing more is posted, even by work still in flight.
  let disposed = false;
  const webview: WebviewPort = {
    ...port,
    postMessage: (message) => (disposed ? Promise.resolve(false) : port.postMessage(message)),
  };
  const post = (message: unknown) => void webview.postMessage(message);

  const drawer = createDrawerTracker(service, post, onWork);
  const config = createConfigPusher(env.config, post);
  const push = () => post(stateMessage(service.state));
  const changes = service.onDidChange(() => {
    push();
    drawer.onStateChange();
  });

  // Focus fallback (ticket `e05235`): reload when the view regains focus, so it stays
  // current even if the file watcher is off or failed. A load already running covers it.
  const refreshOnFocus = () => {
    if (!service.state.loading) onWork(service.refresh());
  };
  const visibility = webview.onDidChangeVisibility?.((visible) => visible && refreshOnFocus());

  const context = {
    service,
    webview,
    env,
    drawer,
    onWork,
    pushInitial() {
      config.resend();
      push();
    },
    refreshOnFocus,
    takeNewTicketRequest,
    takeGotoRequest,
    onNext,
  };
  const inbound = webview.onDidReceiveMessage((raw) => {
    const msg = parseInbound(raw);
    if (!msg) return;
    onPageMessage(msg);
    dispatchInbound(msg, context);
  });

  return {
    dispose() {
      disposed = true;
      changes.dispose();
      config.dispose();
      inbound.dispose();
      visibility?.dispose();
    },
  };
}
