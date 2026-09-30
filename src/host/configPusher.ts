import type { HostEnv } from "./hostEnv";
import { configMessage, resolveUiConfig } from "./uiConfig";

/**
 * UI settings (ticket `c07bc3`) pushed to one page: on boot and whenever the effective values
 * change, never twice with the same values.
 */
export function createConfigPusher(settings: HostEnv["config"], post: (message: unknown) => void) {
  let sentConfig: string | null = null;
  const push = () => {
    const config = resolveUiConfig(settings.ui());
    const key = JSON.stringify(config);
    if (key === sentConfig) return;
    sentConfig = key;
    post(configMessage(config));
  };
  const changes = settings.onDidChange(push);
  return {
    /** Sends the settings again even if unchanged: a rebuilt page has forgotten them. */
    resend() {
      sentConfig = null;
      push();
    },
    dispose: () => changes.dispose(),
  };
}
