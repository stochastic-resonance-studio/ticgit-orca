import { join } from "node:path";

/** What the locator may ask of the machine (asynchronously, so the extension host never blocks); supplied by the host so tests can fake it. */
export interface SystemProbe {
  /** Directories on the process PATH, in order. */
  pathDirs(): readonly string[];
  home(): string | undefined;
  isWindows: boolean;
  /** A regular file that can be executed. */
  isExecutable(file: string): Promise<boolean>;
}

/**
 * Finds `ti`: the user's binary-path setting, else PATH, else common install
 * directories. A setting that is filled in but not an executable is an error
 * (null, "ti not found"), never a reason to quietly run some other `ti`: the
 * user asked for that one. A GUI-launched VS Code does not inherit the login
 * shell's PATH, so `ti` under e.g. `~/.cargo/bin` is invisible to it; the
 * fallbacks bridge that gap. Returns null when `ti` is nowhere to be found.
 */
export async function locateBinary(override: string, system: SystemProbe): Promise<string | null> {
  const explicit = override.trim();
  if (explicit) return (await system.isExecutable(explicit)) ? explicit : null;

  const names = system.isWindows ? ["ti.exe", "ti.bat", "ti"] : ["ti"];
  const dirs = new Set([...system.pathDirs().filter((d) => d.trim() !== ""), ...commonBinDirs(system)]);
  for (const dir of dirs) {
    for (const name of names) {
      const file = join(dir, name);
      if (await system.isExecutable(file)) return file;
    }
  }
  return null;
}

/** Common places CLI tools land, searched after PATH. */
function commonBinDirs(system: SystemProbe): string[] {
  if (system.isWindows) return [];
  const home = system.home()?.trim();
  return [
    "/opt/homebrew/bin", // Homebrew on Apple Silicon
    "/usr/local/bin", // Homebrew on Intel, manual installs
    "/opt/local/bin", // MacPorts
    "/usr/bin",
    ...(home ? [join(home, ".cargo/bin"), join(home, ".local/bin"), join(home, "bin")] : []),
  ];
}
