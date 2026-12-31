/**
 * Minimal declarations for `speakeasy`, which ships no types and has no @types package.
 *
 * WHY THIS FILE AND NOT `any`: the module is the whole of the app's TOTP implementation - it decides
 * whether a second factor is accepted - and an untyped import made every one of its calls invisible
 * to the compiler, including the argument order of verify(), which is the one place where a mistake
 * silently weakens a check rather than breaking it. Only what this engine actually calls is
 * declared; adding to it means having read what the function does.
 */
declare module 'speakeasy' {
  export interface GeneratedSecret {
    ascii: string;
    hex: string;
    base32: string;
    otpauth_url?: string;
  }

  export function generateSecret(options?: {
    length?: number;
    name?: string;
    issuer?: string;
    otpauth_url?: boolean;
  }): GeneratedSecret;

  export namespace totp {
    function verify(options: {
      secret: string;
      encoding?: 'ascii' | 'hex' | 'base32';
      token: string;
      window?: number;
      step?: number;
      time?: number;
    }): boolean;
  }

  export function totp(options: {
    secret: string;
    encoding?: 'ascii' | 'hex' | 'base32';
    step?: number;
    time?: number;
  }): string;
}
