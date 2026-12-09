// The Orca plugin worker: composition root of the TicGit host over Orca (what extension.ts was
// for VS Code). Everything below src/cli, src/service and src/host is shared with that build.
import type { OrcaWorkerApi } from "orca/worker";
import { RealCommandRunner } from "../cli/commandRunner";
import type { HostCommand } from "../host/commands";
import { createTicgitHost } from "../host/ticgitHost";
import { createOrcaHostEnv, createPanelPort } from "./orcaHostEnv";

/** Palette commands (orca-plugin.json `contributes.commands`) map one-to-one onto host commands. */
export const COMMANDS: Record<string, HostCommand> = {
  "ticgit.refresh": "refresh",
  "ticgit.sync": "sync",
  "ticgit.push": "push",
  "ticgit.importGh": "importGh",
  "ticgit.newTicket": "newTicket",
  "ticgit.nextTicket": "nextTicket",
  "ticgit.reloadView": "reloadView",
};

export default function activate(orca: OrcaWorkerApi): void {
  // Handlers first and synchronously: the panel's first request is what starts this worker.
  const panel = createPanelPort(orca);
  const host = createOrcaHostEnv(orca, panel).then((env) => {
    const host = createTicgitHost({ runner: new RealCommandRunner(), env });
    host.attach(panel.port);
    host.start();
    return host;
  });
  host.catch((e) => orca.log(`TicGit failed to start: ${e instanceof Error ? e.stack : String(e)}`));
  for (const [id, command] of Object.entries(COMMANDS)) {
    orca.commands.register(id, async () => {
      await (await host).execute(command);
    });
  }
}
