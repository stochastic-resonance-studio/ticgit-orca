import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** The file at a Root that says another tool manages its Tickets (ticket `665659`). */
export const MARKER_FILE = ".ticgit-ui.json";

/** Who manages a Root's Tickets, and what TicGit UI may still do there (CONTEXT.md: Managed Root). */
export interface Managed {
  readonly by: string;
  /** What the user reads when an operation is refused. */
  readonly message: string;
  /** The `ti` commands still allowed, such as `comment`. Reads always are. */
  readonly allow: readonly string[];
  readonly url: string | null;
}

/** What a Root's marker says. `problem` names a marker that cannot be used, which leaves the Root unmanaged. */
export interface MarkerReading {
  readonly managed: Managed | null;
  readonly problem: string | null;
}

export const unmanaged: MarkerReading = { managed: null, problem: null };

/** Reads the marker of a Root; a missing file is an ordinary, unmanaged Root. Never throws. */
export async function readMarker(root: string): Promise<MarkerReading> {
  let text: string;
  try {
    text = await readFile(join(root, MARKER_FILE), "utf8");
  } catch (e) {
    if ((e as { code?: unknown }).code === "ENOENT") return unmanaged;
    return invalid(e instanceof Error ? e.message : String(e));
  }
  return parseMarker(text);
}

/** Pure. Keys it does not know are ignored, so a later version can add some. */
export function parseMarker(text: string): MarkerReading {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return invalid("it is not valid JSON");
  }
  if (!isRecord(root)) return invalid("it is not a JSON object");
  if (root.managed === undefined) return unmanaged;
  if (!isRecord(root.managed)) return invalid("`managed` is not an object");
  const { by, message, allow = [], url = null } = root.managed;
  if (!isText(by)) return invalid("`managed.by` is missing or blank");
  if (!isText(message)) return invalid("`managed.message` is missing or blank");
  if (!Array.isArray(allow) || !allow.every(isText)) return invalid("`managed.allow` is not a list of command names");
  if (url !== null && !isText(url)) return invalid("`managed.url` is not a text");
  return { managed: { by: by.trim(), message: message.trim(), allow: allow.map((verb) => verb.trim()), url: url?.trim() ?? null }, problem: null };
}

const invalid = (problem: string): MarkerReading => ({ managed: null, problem });
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/** An operation the marker of a Managed Root does not allow; `ti` was not run. */
export class ManagedRefusal extends Error {
  constructor(managed: Managed) {
    super(managed.url ? `${managed.message} See ${managed.url}` : managed.message);
    this.name = "ManagedRefusal";
  }
}

/** Throws a ManagedRefusal for a `ti` call the Root's manager does not allow. */
export function checkAllowed(managed: Managed | null, args: readonly string[]): void {
  if (managed && !isRead(args) && !managed.allow.includes(args[0] ?? "")) throw new ManagedRefusal(managed);
}

const READS: ReadonlySet<string> = new Set(["list", "show", "history", "stats"]);

/**
 * Whether a `ti` call only reads. It lists the reads, not the writes, so a command added later is
 * refused on a Managed Root until it is listed here. `init` counts: it changes no Ticket.
 */
function isRead([verb = "", sub]: readonly string[]): boolean {
  switch (verb) {
    case "init":
      return true;
    case "views":
      return sub === undefined;
    case "users":
      return sub === undefined || sub === "--json";
    case "writeup":
    case "review":
      return sub === "list" || sub === "show";
    default:
      return READS.has(verb);
  }
}
