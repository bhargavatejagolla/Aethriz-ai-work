/** The message of a caught value (an Error, or an object such as a database error), or the fallback. */
export function errorMessage(err: unknown, fallback: string): string {
  const message = (err as { message?: unknown } | null | undefined)?.message;
  return typeof message === "string" && message ? message : fallback;
}
