/** The one rule for a new password, checked on every sign-up screen and again by the server. */
export const MIN_PASSWORD_LENGTH = 8;

export function isAcceptablePassword(password: string): boolean {
  return password.length >= MIN_PASSWORD_LENGTH && /\p{N}/u.test(password) && /[^\p{L}\p{M}\p{N}\s]/u.test(password);
}
