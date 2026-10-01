/** Reading raw page fields: the small coercions every message parser shares. */
export const isString = (v: unknown): v is string => typeof v === "string";
export const stringOrEmpty = (v: unknown): string => (isString(v) ? v : "");
export const trimmed = (v: unknown): string => stringOrEmpty(v).trim();
/** A comma-separated string or an array of strings, trimmed, blanks dropped. */
export const stringList = (v: unknown): string[] =>
  (Array.isArray(v) ? v.filter(isString) : stringOrEmpty(v).split(","))
    .map((s) => s.trim())
    .filter(Boolean);
/** A boolean the page may send as `true` or as the string "true". */
export const flag = (v: unknown): boolean => v === true || v === "true";
