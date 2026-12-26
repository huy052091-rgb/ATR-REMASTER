/** An error whose message is written for the listener. */
export class UserError extends Error {}

/** The message to show: the error's own if it was written for people, else the fallback. */
export function userMessage(cause: unknown, fallback: string): string {
  if (cause instanceof UserError) return cause.message
  console.error(cause)
  return fallback
}
