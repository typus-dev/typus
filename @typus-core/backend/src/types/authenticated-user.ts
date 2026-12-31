/**
 * Who the request is, as the engine actually knows it.
 *
 * WHY THIS FILE EXISTS.
 *
 * `req.user` was declared as `Prisma.User`, imported from '@prisma/client', which tsconfig mapped to
 * a directory that does not exist - and `Prisma.User` was never a type the generated client exports
 * anyway (its models are AuthUser, AuthRole and so on). With skipLibCheck on, and the engine has
 * always been built with it on, an unresolved type in a .d.ts is not reported: the declaration read
 * as if the request carried a database row, and in fact it carried `any`.
 *
 * Everything expensive followed from that. `user.role` compiled, `user.roles` compiled, and the two
 * spellings meant different things: the middleware attaches an ARRAY, so every `user.role` check in
 * the engine was reading undefined and quietly deciding "not an admin": an
 * adminBypass that never fired, and an ownership guard that trusted it.
 *
 * So this type is deliberately NOT the database row. It is the object AuthMiddleware builds, which
 * is a different thing: it has the role list flattened to strings, it has the CASL rules already
 * resolved for the role, and for the internal token it is a synthetic user that has no row at all.
 * Writing it down is what makes `user.role` a compile error instead of a silent false.
 */

/**
 * One CASL rule as it is stored in auth.roles.ability_rules.
 *
 * Left as an open shape on purpose: parseAbilityRules validates that the column holds an ARRAY and
 * refuses otherwise, but what is inside a rule is CASL's
 * business, and narrowing it here would only move the guesswork into this file.
 */
export interface AbilityRule {
  action: string | string[];
  subject: string | string[];
  fields?: string[];
  conditions?: Record<string, unknown>;
  inverted?: boolean;
  reason?: string;
}

export interface AuthenticatedUser {
  /**
   * The row id, EXCEPT for the internal API token, which resolves to a synthetic user with id 0 and
   * no row behind it. Anything that reads this to look a user up has to survive that.
   */
  id: number;

  /** From the token, falling back to the row. Optional because the synthetic user's is a label. */
  email?: string;

  /**
   * ALWAYS an array, and there is deliberately no singular `role` here. The middleware builds it
   * from the single role column today, but the plural is the contract every guard already reads,
   * and pinning it is the whole reason this type exists.
   */
  roles: string[];

  /** Resolved for the role at authentication time, so the guards do not query per request. */
  abilityRules: AbilityRule[];

  /** Only the internal API token sets this. It is a machine, not a person, and owns nothing. */
  isTaskWorker?: boolean;

  /**
   * The CASL ability built from abilityRules, attached PER REQUEST by DslController rather than by
   * the middleware - which is why it is optional here and why abilityRules can be rewritten from
   * it. Typed loosely on purpose: narrowing it means naming CASL's generics, and the DSL is the
   * only thing that reads it.
   */
  ability?: { rules: readonly unknown[] };

  /**
   * The token's own claims. `jti` is not decoration: AuthMiddleware requires it and looks it up in
   * auth.refresh_tokens, which is why a validly signed token is still refused after a logout.
   */
  jti?: string;
  iat?: number;
  exp?: number;
}
