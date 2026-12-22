import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'

import { resetDb, schema, setTestDb, type DbClient } from '@/db'
import { SCHEMA_SQL } from '@/db/migrate-sql'
import { seedCatalog } from '@/db/seed'

export interface TestDbContext {
  pg: PGlite
  db: DbClient
  cleanup: () => Promise<void>
}

export async function createTestDb(options: { seed?: boolean } = {}): Promise<TestDbContext> {
  const pg = new PGlite()
  await pg.exec(SCHEMA_SQL)

  const db = drizzle(pg, { schema }) as unknown as DbClient
  setTestDb(db)

  if (options.seed) {
    await seedCatalog(db)
  }

  return {
    pg,
    db,
    cleanup: async () => {
      resetDb()
      await pg.close()
    },
  }
}
