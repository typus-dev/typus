/**
 * Typus CMS - Database-Agnostic Seed Script
 *
 * This script seeds baseline data into any database (MySQL, SQLite, PostgreSQL)
 * using Prisma Client for database abstraction.
 *
 * Environment Variables:
 * - SKIP_DEMO_DATA: Set to 'true' to skip demo data (only seed admin user and system config)
 * - LOAD_EXTENDED_DEMO: Set to 'true' to load extended demo data (logs, history, etc.)
 * - DATABASE_URL: Prisma database connection string
 */

// Import Prisma Client from pre-generated location (relative path from seed directory: /app/data/baseline/seed/)
import { PrismaClient } from '../../prisma/generated/client/index.js';
import { seedSystemConfig } from './001-system-config.ts';
import { seedAdminUser } from './002-admin-user.ts';
import { seedDemoData } from './003-demo-data.ts';
import { seedConfigPublic } from './004-config-public.ts';
import { seedDispatcherTasks } from './005-dispatcher-tasks.ts';
import { seedCmsPages } from './006-cms-pages.ts';
import { seedCmsRoutes } from './007-cms-routes.ts';
import { seedExtendedDemo } from './demo/index.ts';
import { MARKER_KEY, readMarker, looksAlreadySeeded, writeMarker } from './install-marker.ts';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting Typus CMS database seed...');
  console.log('');

  // WHETHER TO RUN AT ALL. See install-marker.ts for why this question is asked of the database
  // and not of a file. In short: the seed writes DEFAULTS, and re-running it over an install that
  // has been in service overwrites what an operator changed - one install lost the same backup retention
  // setting three times in one day. FORCE_BASELINE_SEED=true is the deliberate way back in.
  const forced = process.env.FORCE_BASELINE_SEED === 'true';
  const marker = await readMarker(prisma);

  if (marker && !forced) {
    console.log(`⏭️  Baseline already applied to this database: ${marker}`);
    console.log(`   Nothing to do. To run it again anyway: FORCE_BASELINE_SEED=true`);
    console.log(`   (or delete the '${MARKER_KEY}' row from system.config)`);
    console.log('');
    return;
  }

  if (!marker && !forced && await looksAlreadySeeded(prisma)) {
    // Seeded by a version that had no marker. Adopt it rather than seeding once more: another pass
    // here would reset one more set of operator settings before the marker started protecting them.
    await writeMarker(prisma, 'adopted: database already held baseline rows');
    console.log('⏭️  This database was already seeded by an earlier version.');
    console.log('   Recorded that, and skipping. Nothing was written except the marker.');
    console.log(`   To seed anyway: FORCE_BASELINE_SEED=true`);
    console.log('');
    return;
  }

  if (forced) {
    console.log('⚠️  FORCE_BASELINE_SEED=true: seeding over whatever is already here.');
    console.log('   Defaults will overwrite settings that were changed after installation.');
    console.log('');
  }

  // By default skip demo data for clean installation
  // Set LOAD_DEMO_DATA=true to load demo users/categories/tags
  const skipDemo = process.env.LOAD_DEMO_DATA !== 'true';

  try {
    // Step 1: System Configuration
    console.log('📋 [1/7] Seeding system configuration...');
    await seedSystemConfig(prisma);
    console.log('  ✅ System config applied');
    console.log('');

    // Step 2: Public Configuration
    console.log('🌐 [2/7] Seeding public configuration...');
    await seedConfigPublic(prisma);
    console.log('  ✅ Public config applied');
    console.log('');

    // Step 3: Admin User
    console.log('👤 [3/7] Seeding admin user...');
    await seedAdminUser(prisma);
    console.log('  ✅ Admin user created');
    console.log('');

    // Step 4: Dispatcher Tasks
    console.log('⚙️  [4/7] Seeding dispatcher tasks...');
    await seedDispatcherTasks(prisma);
    console.log('  ✅ Dispatcher tasks created');
    console.log('');

    // Step 5: CMS Pages
    console.log('📄 [5/7] Seeding CMS pages...');
    await seedCmsPages(prisma);
    console.log('  ✅ CMS pages created');
    console.log('');

    // Step 6: CMS Routes
    console.log('🛣️  [6/7] Seeding CMS routes...');
    await seedCmsRoutes(prisma);
    console.log('  ✅ CMS routes created');
    console.log('');

    // Step 7: Demo Data (optional)
    if (!skipDemo) {
      console.log('🎭 [7/7] Seeding demo data...');
      await seedDemoData(prisma);
      console.log('  ✅ Demo data applied');
      console.log('');
    } else {
      console.log('⏭️  [7/7] Skipping demo data (set LOAD_DEMO_DATA=true to enable)');
      console.log('');
    }

    // Step 8: Extended Demo Data (optional)
    const loadExtendedDemo = process.env.LOAD_EXTENDED_DEMO === 'true';
    if (loadExtendedDemo && !skipDemo) {
      console.log('🎯 [8/8] Seeding extended demo data...');
      await seedExtendedDemo(prisma);
      console.log('  ✅ Extended demo data applied');
      console.log('');
    }

    // LAST, and only on the way out of a run that finished: a marker written before the work would
    // hide a half-applied install behind a tick.
    await writeMarker(prisma, forced ? 'forced re-run' : 'first run');

    console.log('✅ Seed completed successfully');
    console.log('');

  } catch (error) {
    console.error('❌ Seed failed:', error);
    throw error;
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
