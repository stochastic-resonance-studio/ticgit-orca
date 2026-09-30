/** A named saved filter set (`ti views`). Each field is the value of the `ti list` flag the view carries. */
export interface SavedView {
  name: string;
  status?: string;
  state?: string;
  tag?: string;
  assigned?: string;
  order?: string;
  search?: string;
}

// flag -> SavedView field. `-s` is --state (not --status); --status has no short form.
const VALUE_FLAGS: Record<string, keyof Omit<SavedView, "name">> = {
  "--status": "status",
  "--state": "state",
  "-s": "state",
  "--tag": "tag",
  "-g": "tag",
  "--assigned": "assigned",
  "-a": "assigned",
  "--order": "order",
  "-o": "order",
  "--search": "search",
};

/**
 * Parses the plain-text output of `ti views`, which has no `--json` mode. Each
 * saved view is one indented line, `<name> <flags...>`, e.g.
 * `  open-features --status open --tag feature --order priority`; a view saved
 * without filters prints `  all (no filters)`. The empty case prints
 * `(no saved views)` plus a hint line starting `Run `.
 */
export function parseSavedViews(stdout: string): SavedView[] {
  return stdout
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("(") && !l.startsWith("Run "))
    .flatMap((l) => parseLine(l) ?? []);
}

function parseLine(line: string): SavedView | null {
  const toks = line.split(/\s+/).filter(Boolean);
  // The name runs until the first flag or the `(no filters)` marker.
  const nameLen = toks.findIndex((t) => t.startsWith("-") || t.startsWith("("));
  const nameToks = nameLen === -1 ? toks : toks.slice(0, nameLen);
  if (nameToks.length === 0) return null; // only flags: no view name
  const flags = toks.slice(nameToks.length);
  const view: SavedView = { name: nameToks.join(" ") };
  for (let i = 0; i < flags.length; ) {
    const field = VALUE_FLAGS[flags[i]!];
    if (field !== undefined && i + 1 < flags.length) {
      view[field] ??= flags[i + 1]; // first occurrence wins
      i += 2;
    } else i += 1;
  }
  return view;
}
