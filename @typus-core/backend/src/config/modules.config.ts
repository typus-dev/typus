/**
 * Module configuration
 * This file contains settings for module loading
 */

export interface ModulesConfig {
  /**
   * List of module names that should be disabled
   * These modules will not be loaded by the ModuleLoader
   */
  disabledModules: string[];

  /**
   * If true, a module that fails to load is skipped and the application starts without it.
   * If false, the process refuses to start at all.
   *
   * Not a constant: it is decided by NODE_ENV, see the value below.
   */
  ignoreLoadErrors: boolean;
}

/**
 * Module configuration
 */
export const modulesConfig: ModulesConfig = {
  // List of modules to disable (folder names in src/modules directory)
  disabledModules: [
    // 'auth',   // Re-enabled for lite
    'shop',
    'server',
    'subscription'
    // Make sure 'log' is not in this list
  ],
  
  // WHY THIS DEPENDS ON THE ENVIRONMENT.
  //
  // A module that fails to load takes its routes, handlers and models with it. The process is
  // healthy, /api/health answers 200, and the only symptom is a 404 on everything that module
  // owned - which reads as "not implemented yet", not as "broken". Starting anyway is therefore
  // the wrong default while somebody is building: the hole is cheaper to fix in the minute it
  // appears than in the hour it is mistaken for a missing feature.
  //
  // In production the trade goes the other way. A live install with one plugin missing still
  // serves everyone the rest of the product; refusing to boot serves nobody. What makes that
  // survivable rather than silent is the startup summary, which NAMES what did
  // not load at the end of the log instead of counting it at the top.
  //
  // An unset NODE_ENV counts as development on purpose: the loud side is the safe side to be
  // wrong on, and a production image that forgets to declare itself is a defect worth meeting.
  ignoreLoadErrors: process.env.NODE_ENV === 'production'
};

export default modulesConfig;
