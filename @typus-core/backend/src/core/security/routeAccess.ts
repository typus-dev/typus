import type { Application, RequestHandler } from 'express';

/**
 * Who may call a route, and what happens to a route that does not say.
 *
 * WHY: a route used to be open unless somebody remembered to put this.auth() on it, and nothing
 * reported the ones that were forgotten. In 2026-12 that was 50-odd routes: publishing pages,
 * deleting themes, reading logs, running operations. Now a route says who it is for, and one that
 * says nothing answers to an administrator only. Forgetting closes a door instead of opening it.
 *
 * The declaration is the middleware itself: auth(), authOptional(), roles([...]) and publicRoute()
 * each carry a mark, so what a route claims and what it checks cannot drift apart.
 */
// Symbol.for and not Symbol: a plugin that imports the core by a relative path gets a second copy of
// this file, and the mark has to be the same one in both.
const ACCESS = Symbol.for('typus.routeAccess');

/** Marks a middleware with the access it stands for. */
export function declareAccess<T extends RequestHandler>(middleware: T, access: string): T {
  (middleware as any)[ACCESS] = access;
  return middleware;
}

/** For a route that is open to anyone on purpose. */
export function publicRoute(): RequestHandler {
  return declareAccess((_req, _res, next) => next(), 'public');
}

export interface RouteEntry {
  method: string;
  path: string;
  access: string;
}

/**
 * Walks every route of the application, puts the guards in front of the ones that declare nothing,
 * and returns the full list. Called once, after the last route is mounted.
 */
export function closeUndeclaredRoutes(app: Application, guards: RequestHandler[]): RouteEntry[] {
  const entries: RouteEntry[] = [];

  const walk = (stack: any[], prefix: string) => {
    for (const layer of stack) {
      if (layer.route) {
        const route = layer.route;
        const declared: string[] = route.stack.map((l: any) => l.handle[ACCESS]).filter(Boolean);
        // The strictest one names the route: [auth(), roles(['admin'])] is an admin route.
        const access = declared.find(a => a.startsWith('roles:')) ?? declared.find(a => a !== 'public') ?? declared[0];

        if (!access) {
          const own = route.stack.length;
          for (const method of Object.keys(route.methods)) {
            method === '_all' ? route.all(...guards) : route[method](...guards);
          }
          // Express appends; a guard has to run before the handler, not after it.
          route.stack = [...route.stack.slice(own), ...route.stack.slice(0, own)];
        }

        for (const method of Object.keys(route.methods)) {
          entries.push({ method: method.toUpperCase(), path: prefix + route.path, access: access ?? 'roles:admin (undeclared)' });
        }
      } else if (Array.isArray(layer.handle?.stack)) {
        walk(layer.handle.stack, prefix + mountPath(layer.regexp));
      }
    }
  };

  walk((app as any)._router.stack, '');
  return entries;
}

/** Express 4 keeps only the regular expression of a mount path: /^\/api\/logs\/?(?=\/|$)/i */
function mountPath(regexp: RegExp & { fast_slash?: boolean }): string {
  if (regexp.fast_slash) return '';
  return regexp.source.replace('^', '').replace('\\/?(?=\\/|$)', '').replace(/\\(.)/g, '$1');
}
