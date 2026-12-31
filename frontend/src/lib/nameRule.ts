/** The message shown when a name is refused. */
export const PERSON_NAME_ERROR = "Please enter your real name (letters only).";

/** A person's name: letters from any script, with spaces and . , ' - ( ) between them. No digits, symbols or emoji. */
export function isPersonName(value: string): boolean {
  const name = value.trim();
  return (
    name.length <= 120 &&
    /^[\p{L}\p{M}\u200C\u200D .,'’()-]+$/u.test(name) &&
    /\p{L}/u.test(name) &&
    (name.match(/[\p{L}\p{M}]/gu)?.length ?? 0) >= 2
  );
}
