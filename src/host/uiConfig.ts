/**
 * The live-applied UI settings (ticket `c07bc3`), as the page consumes them.
 * Defaults match the JetBrains plugin's `TicgitSettings.State`; `defaultView`
 * (list or board) has no JetBrains counterpart and defaults to the page's list.
 */
export interface UiConfig {
  defaultView: "list" | "board";
  defaultListTree: boolean;
  defaultGroupByEpic: boolean;
  blockedDragPolicy: "WARN" | "ALLOW" | "BLOCK";
  showRelationshipBadges: boolean;
}

export const UI_CONFIG_DEFAULTS: Readonly<UiConfig> = {
  defaultView: "list",
  defaultListTree: true,
  defaultGroupByEpic: false,
  blockedDragPolicy: "WARN",
  showRelationshipBadges: true,
};

/** Raw `ticgit.*` values as the user typed them (any type); anything invalid falls back to its default. */
export function resolveUiConfig(raw: Readonly<Record<string, unknown>>): UiConfig {
  const d = UI_CONFIG_DEFAULTS;
  const flag = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.find((a) => a === v) ?? fallback;
  return {
    defaultView: oneOf(raw.defaultView, ["list", "board"], d.defaultView),
    defaultListTree: flag(raw.defaultListTree, d.defaultListTree),
    defaultGroupByEpic: flag(raw.defaultGroupByEpic, d.defaultGroupByEpic),
    blockedDragPolicy: oneOf(raw.blockedDragPolicy, ["WARN", "ALLOW", "BLOCK"], d.blockedDragPolicy),
    showRelationshipBadges: flag(raw.showRelationshipBadges, d.showRelationshipBadges),
  };
}

export const configMessage = (config: UiConfig) => ({ command: "config", config });

/** `ticgit.watchGitMeta` (ticket `e05235`): live refresh from file events; anything but `false` means on. */
export const resolveWatchGitMeta = (raw: Readonly<Record<string, unknown>>): boolean => raw.watchGitMeta !== false;
