import type { ErrorCode } from './i18n/translations'

/** A problem with a message for the listener, looked up in their language when shown. */
export class UserError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code)
  }
}

/** The error's own code if it was made for people, else the fallback, with the cause logged. */
export function errorCode(cause: unknown, fallback: ErrorCode): ErrorCode {
  if (cause instanceof UserError) return cause.code
  console.error(cause)
  return fallback
}
