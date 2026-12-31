import type { Request } from 'express';
import { AuthenticatedUser } from '@/types/authenticated-user.js';
import { UnauthorizedError } from '@/core/base/BaseError.js';

/**
 * The signed-in user, or a refusal.
 *
 * WHY THIS EXISTS. `req.user` is optional, and it has to be: a request that never passed
 * through AuthMiddleware genuinely has none. Controllers behind the guard then read `req.user.id`
 * on the reasonable assumption that the guard ran - and that assumption was invisible, unenforced
 * and repeated at more than twenty call sites in AuthController alone. If a route is ever mounted
 * without the middleware, or the middleware's order changes, every one of those reads becomes
 * "cannot read id of undefined" at request time, in whatever endpoint happens to be hit first.
 *
 * The alternative on offer was `req.user!` at each site, which silences the compiler and keeps the
 * assumption. This states it once and turns it into the answer the caller should get anyway: a
 * request with no identity behind it is unauthorized, not a 500.
 */
export function requireUser(req: Request): AuthenticatedUser {
  const user = req.user;
  if (!user) {
    throw new UnauthorizedError('Authentication required');
  }
  return user;
}
