import { PrismaClient } from '../../../../../data/prisma/generated/client/index.js';

// Create a single Prisma instance that will be reused throughout the application
// Only log errors and warnings, not SQL queries to keep console clean
const prisma = new PrismaClient({
  log: ['info', 'warn', 'error']
});

// WHY: Prisma drops a condition whose value is undefined, so findFirst({ where: { userId: undefined } })
// answers with the first row of the table. A stranger could get a password reset for somebody
// else's account that way. In the sign-in tables such a question is a mistake, never a wish.
const ONE_OR_MANY = ['findFirst', 'findFirstOrThrow', 'updateMany', 'deleteMany'];
prisma.$use(async (params, next) => {
  if (params.model?.startsWith('Auth') && ONE_OR_MANY.includes(params.action)) {
    const empty = Object.entries(params.args?.where ?? {}).filter(([, value]) => value === undefined).map(([name]) => name);
    if (empty.length) throw new Error(`${params.model}.${params.action}: no value for ${empty.join(', ')}`);
  }
  return next(params);
});

// Export the instance as default
export default prisma;

// Also export for named imports
export { prisma };

// Configure Prisma logging
export const configurePrismaLogging = (enableQueryLogging: boolean = true) => {
  // Store original console.log
  const originalConsoleLog = console.log;

  console.log = (...args: any[]) => {
    // Skip system logs and error logs to prevent infinite loops
    if (typeof args[0] === 'string' && args[0].startsWith('prisma:query')) {
      if (args[0].includes('system.logs') || args[0].includes('system.errors')) {
        return; // Skip database logging table queries
      }
      
      if (!enableQueryLogging) {
        return; // Skip all Prisma queries if logging disabled
      }
    }
    
    // Call original console.log for everything else
    originalConsoleLog(...args);
  };
};

// Cleanup function for graceful shutdown
export async function disconnectPrisma() {
  await prisma.$disconnect();
}
