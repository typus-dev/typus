import { Context } from '@/core/context/Context.js';
import { AuthenticatedUser } from './authenticated-user.js';

declare global {
  namespace Express {
    /**
     * The one declaration of who a request belongs to. No other library in this tree declares
     * `Request.user`: passport did, with a type of its own, until it was removed as unused.
     */
    interface Request {
      user?: AuthenticatedUser;
      context?: Context;
    }
  }
}

export {};
