/**
 * What a caught value actually is.
 *
 * WHY THIS EXISTS. Under strict, `catch (error)` binds `unknown`, and there are 271 places
 * in this tree that immediately read `error.message`, `error.stack`, `error.status` or `error.code`
 * off it. Those reads are not wrong - almost everything thrown here IS an Error, and most of it is
 * a BaseError carrying a status and a code - but nothing checked, and a thrown string or a rejected
 * object would have turned the error handler itself into the error. Rewriting 271 catches into 271
 * hand-written type guards would be a week of noise; this says the thing once.
 *
 * It does NOT invent information. status and code fall back to the pair the engine already sends
 * for an unclassified failure (500 / INTERNAL_ERROR), which is what the call sites were writing by
 * hand as `error.status || 500`; everything else is reported as what it is, including the case
 * where somebody threw a plain string.
 */

export interface ErrorInfo {
  /** The error class name where there is one. Callers branch on it (`!== 'NotFoundError'`). */
  name: string;
  message: string;
  stack?: string;
  /** HTTP status if the thrown thing named one, otherwise 500. */
  status: number;
  /** Machine-readable code if the thrown thing named one, otherwise INTERNAL_ERROR. */
  code: string;
}

/** True when the value carries a property, without asserting anything about its type. */
function has<K extends string>(value: unknown, key: K): value is Record<K, unknown> {
  return typeof value === 'object' && value !== null && key in value;
}

export function errorInfo(error: unknown): ErrorInfo {
  const status = has(error, 'status') && typeof error.status === 'number' ? error.status : 500;
  const code = has(error, 'code') && typeof error.code === 'string' ? error.code : 'INTERNAL_ERROR';

  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack, status, code };
  }
  // Not an Error. Say so rather than printing "[object Object]" or an empty message, because the
  // whole reason somebody is reading this line is that something unexpected came through.
  return { name: 'NonError', message: typeof error === 'string' ? error : `non-Error thrown: ${String(error)}`, status, code };
}

/** The common case, for a log line that only wants the text. */
export function errorMessage(error: unknown): string {
  return errorInfo(error).message;
}
