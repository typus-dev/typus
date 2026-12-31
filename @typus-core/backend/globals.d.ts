
import { ILogger } from './src/core/logger/ILogger.js'; // Correct Logger interface import
import { Context } from './src/core/context/Context.js'; // Correct Context import
import { PrismaClient } from '@prisma/client';
import { RuntimeConfig } from './src/config/runtime.config.js';

declare global {
  // Global variables
  var prisma: PrismaClient;
  // Set once at boot by src/config/runtime.config.ts, read all over the engine, and until now
  // declared nowhere: every `global.runtimeConfig.x` was an index into globalThis with no type
  // behind it.
  var runtimeConfig: RuntimeConfig;
  var logger: ILogger;
  var context: Context;
  
  // Define global object properties for NodeJS
  namespace NodeJS {
    interface Global {
      prisma: PrismaClient;
      logger: ILogger;
      context: Context;
    }
    
    interface GlobalThis {
      prisma: PrismaClient;
      logger: Logger;
      context: Context;
    }
  }
}
