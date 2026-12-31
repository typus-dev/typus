/**
 * Has this DATABASE been seeded before?
 *
 * WHY THIS IS IN THE DATABASE AND NOT IN A FILE.
 *
 * The baseline seed was gated by `migrations_applied` in /app/typus-manifest.json, and that gate
 * never closed. Three reasons at once: the manifest is copied into the image owned by root while the
 * process runs as appuser, so the write failed with Permission denied; the failure was swallowed and
 * the script printed a tick anyway; and even with the write working, the manifest is a BUILD
 * artifact - it holds version, build_number and release_id, and LayoutTemplateService reads the
 * build version out of it - so every rebuild shipped the flag back to false. An install that is
 * three years old was "starting for the first time" after each deploy.
 *
 * The cost was not theoretical. 005-dispatcher-tasks overwrites the whole `data` JSON of every task
 * it knows about, so an operator who tuned backup retention or the garbage-collection thresholds in
 * the admin UI lost it at the next restart, silently, and would reasonably conclude the admin UI
 * does not work.
 *
 * "Has this been seeded" is a fact about the DATABASE, and nothing else can answer it. Point a fresh
 * container at an existing database and the seed must not run; point an existing container at an
 * empty database and it must. No file on the container's filesystem knows which of those happened,
 * which is why this marker is a row.
 */

import { PrismaClient } from '../../prisma/generated/client/index.js';

export const MARKER_KEY = 'install.baseline_seeded';

export async function readMarker(prisma: PrismaClient): Promise<string | null> {
  const row = await prisma.systemConfig.findUnique({ where: { key: MARKER_KEY } });
  return row ? String(row.value ?? '') : null;
}

/**
 * A database seeded by a version that had no marker.
 *
 * Without this, the first start after upgrading would seed one more time and reset one more set of
 * operator settings - the very thing this change exists to stop - and only then start behaving.
 * Baseline rows in system.config are the evidence: 001 writes them and nothing else does, so their
 * presence means the seed has run here before.
 */
export async function looksAlreadySeeded(prisma: PrismaClient): Promise<boolean> {
  const configRows = await prisma.systemConfig.count();
  return configRows > 0;
}

export async function writeMarker(prisma: PrismaClient, how: string): Promise<void> {
  const value = `${new Date().toISOString()} (${how})`;
  await prisma.systemConfig.upsert({
    where: { key: MARKER_KEY },
    update: { value, updatedAt: new Date() },
    create: {
      key: MARKER_KEY,
      value,
      category: 'system',
      dataType: 'string',
      description:
        'When the baseline seed last ran on this database. Delete this row to let it run again.',
      isEncrypted: false,
      requiresRestart: false,
      createdAt: new Date(),
      updatedAt: new Date()
    }
  });
}
