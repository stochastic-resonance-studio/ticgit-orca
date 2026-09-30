import type { TicgitService } from "../service/ticgitService";
import type { WebviewPort } from "./webviewPort";
import { stateMessage } from "./wireState";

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
  const push = () => void webview.postMessage(stateMessage(service.state));
  const changes = service.onDidChange(push);

  const inbound = webview.onDidReceiveMessage((raw) => {
    const msg = raw as { command?: unknown; root?: unknown } | null;
    const command = msg?.command;
    switch (command) {
      case "ready": // page booted: deliver initial state now, then load
        push();
        onWork(service.refresh());
        break;
      case "refresh":
        onWork(service.refresh());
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
