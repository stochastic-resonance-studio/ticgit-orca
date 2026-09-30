export type NotificationLevel = "info" | "warning" | "error";

/** A button on a notification; `run` fires when the user clicks it. */
export interface NotificationAction {
  label: string;
  run(): void;
}

/** Native notifications plus the "TicGit" Output channel that holds full `ti` stderr. */
export interface Notifications {
  show(n: { level: NotificationLevel; message: string; actions: NotificationAction[] }): void;
  /** Ask the user a modal question; resolves true only when they pick the accepting button. */
  confirm(message: string, acceptLabel: string): Promise<boolean>;
  /** Append text to the "TicGit" Output channel. */
  log(text: string): void;
  /** Reveal the "TicGit" Output channel. */
  showOutput(): void;
}
