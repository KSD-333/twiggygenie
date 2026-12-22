import { neon } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'

import { getDatabaseUrl } from '@/lib/env'

import * as schema from './schema'

export type DbClient = PgDatabase<PgQueryResultHKT, typeof schema>

const globalForDb = globalThis as typeof globalThis & {
  __twiggyDb?: DbClient
  __twiggyTestDb?: DbClient
}

/**
 * Returns the active Drizzle Postgres client.
 * In Vitest tests, setTestDb() injects an embedded PGlite Drizzle client.
 * In production/dev, connects to Neon Postgres via DATABASE_URL.
 */
export function getDb(): DbClient {
  if (globalForDb.__twiggyTestDb) {
    return globalForDb.__twiggyTestDb
  }
  if (globalForDb.__twiggyDb) {
    return globalForDb.__twiggyDb
  }

  const databaseUrl = getDatabaseUrl()
  if (!databaseUrl) {
    throw new Error(
      'DATABASE_URL is not configured. Set it in .env.local or call setTestDb() in tests.'
    )
  }

  const sql = neon(databaseUrl)
  const db = drizzle(sql, { schema }) as unknown as DbClient
  globalForDb.__twiggyDb = db
  return db
}

export function setTestDb(db: DbClient | undefined): void {
  globalForDb.__twiggyTestDb = db
}

export function resetDb(): void {
  globalForDb.__twiggyDb = undefined
  globalForDb.__twiggyTestDb = undefined
}

export { schema }
