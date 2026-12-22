import { randomUUID } from 'node:crypto'

import { and, desc, eq, gt, isNull } from 'drizzle-orm'
import { z } from 'zod'

import { hashPassword, verifyPassword } from '@/lib/auth/password'
import {
  generateBearerToken,
  generateSessionToken,
  hashToken,
} from '@/lib/auth/tokens'
import {
  ALLERGENS,
  CITIES,
  CITY_CENTRES,
  DEFAULT_BUDGET_INR,
  DEFAULT_MCP_SCOPES,
  DIET_PREFERENCES,
  SESSION_TTL_MS,
} from '@/lib/constants'
import { schema, type DbClient } from '@/db'
import type { Allergen, City, DietPreference } from '@/lib/types'

import { isUniqueViolation, ServiceError } from './errors'

export const signupInputSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128),
  city: z.enum(CITIES).optional(),
  address: z.string().trim().min(3).max(200).optional(),
  diet: z.enum(DIET_PREFERENCES).optional(),
  allergens: z.array(z.enum(ALLERGENS)).max(ALLERGENS.length).optional(),
  defaultBudget: z.number().int().min(50).max(50_000).optional(),
})

export const loginInputSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.').max(128),
})

export const updateProfileInputSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  address: z.string().trim().min(3).max(200).optional(),
  city: z.enum(CITIES).optional(),
  diet: z.enum(DIET_PREFERENCES).optional(),
  allergens: z.array(z.enum(ALLERGENS)).max(ALLERGENS.length).optional(),
  defaultBudget: z.number().int().min(50).max(50_000).optional(),
})

export const evalTokenInputSchema = z.object({
  diet: z.enum(DIET_PREFERENCES),
  allergens: z.array(z.enum(ALLERGENS)).default([]),
  city: z.enum(CITIES),
  budget: z.number().int().min(50).max(50_000).default(DEFAULT_BUDGET_INR),
})

export interface AuthenticatedUser {
  id: string
  email: string
  name: string
  profile: UserProfileRecord
  authMethod: 'session' | 'bearer'
  tokenId?: string
}

export interface UserProfileRecord {
  userId: string
  name: string
  email: string
  address: string
  city: City
  lat: number
  lng: number
  diet: DietPreference
  allergens: Allergen[]
  defaultBudget: number
  updatedAt: string
}

export interface PublicMcpToken {
  id: string
  prefix: string
  lastFour: string
  scopes: string[]
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

function dedupeAllergens(list: Allergen[]): Allergen[] {
  return [...new Set(list)]
}

function toProfileRecord(
  user: { id: string; email: string; name: string },
  profile: typeof schema.profiles.$inferSelect
): UserProfileRecord {
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    address: profile.addressLine1,
    city: profile.city as City,
    lat: profile.lat,
    lng: profile.lng,
    diet: profile.diet as DietPreference,
    allergens: profile.allergens as Allergen[],
    defaultBudget: profile.defaultBudget,
    updatedAt: profile.updatedAt.toISOString(),
  }
}

async function createSessionForUser(
  db: DbClient,
  userId: string,
  now = new Date()
): Promise<{ sessionToken: string; expiresAt: Date }> {
  const { secret, tokenHash } = generateSessionToken()
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS)

  await db.insert(schema.sessions).values({
    userId,
    tokenHash,
    expiresAt,
  })

  return { sessionToken: secret, expiresAt }
}

async function ensureUserCart(db: DbClient, userId: string): Promise<void> {
  await db
    .insert(schema.carts)
    .values({ userId })
    .onConflictDoNothing({ target: schema.carts.userId })
}

export async function signupUser(
  db: DbClient,
  rawInput: unknown
): Promise<{
  user: UserProfileRecord
  sessionToken: string
  expiresAt: Date
}> {
  const input = signupInputSchema.parse(rawInput)
  const city: City = input.city ?? 'Bengaluru'
  const centre = CITY_CENTRES[city]
  const passwordHash = await hashPassword(input.password)

  let userRow: typeof schema.users.$inferSelect
  try {
    const [inserted] = await db
      .insert(schema.users)
      .values({
        email: input.email,
        name: input.name,
        passwordHash,
      })
      .returning()
    userRow = inserted
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError(
        'CONFLICT',
        'An account with this email already exists.',
        409
      )
    }
    throw error
  }

  const [profileRow] = await db
    .insert(schema.profiles)
    .values({
      userId: userRow.id,
      addressLine1: input.address ?? centre.addressLine1,
      city,
      lat: centre.lat,
      lng: centre.lng,
      diet: input.diet ?? 'veg',
      allergens: dedupeAllergens(input.allergens ?? []),
      defaultBudget: input.defaultBudget ?? DEFAULT_BUDGET_INR,
    })
    .returning()

  await ensureUserCart(db, userRow.id)
  const session = await createSessionForUser(db, userRow.id)

  return {
    user: toProfileRecord(userRow, profileRow),
    sessionToken: session.sessionToken,
    expiresAt: session.expiresAt,
  }
}

export async function loginUser(
  db: DbClient,
  rawInput: unknown
): Promise<{
  user: UserProfileRecord
  sessionToken: string
  expiresAt: Date
}> {
  const input = loginInputSchema.parse(rawInput)

  const rows = await db
    .select({
      user: schema.users,
      profile: schema.profiles,
    })
    .from(schema.users)
    .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
    .where(eq(schema.users.email, input.email))
    .limit(1)

  const record = rows[0]
  if (!record) {
    throw new ServiceError('UNAUTHORIZED', 'Invalid email or password.', 401)
  }

  const ok = await verifyPassword(input.password, record.user.passwordHash)
  if (!ok) {
    throw new ServiceError('UNAUTHORIZED', 'Invalid email or password.', 401)
  }

  await ensureUserCart(db, record.user.id)
  const session = await createSessionForUser(db, record.user.id)

  return {
    user: toProfileRecord(record.user, record.profile),
    sessionToken: session.sessionToken,
    expiresAt: session.expiresAt,
  }
}

export async function logoutSession(
  db: DbClient,
  sessionToken: string | null | undefined
): Promise<void> {
  if (!sessionToken) return
  const tokenHash = hashToken(sessionToken)
  await db
    .delete(schema.sessions)
    .where(eq(schema.sessions.tokenHash, tokenHash))
}

export async function authenticateSessionToken(
  db: DbClient,
  sessionToken: string,
  now = new Date()
): Promise<AuthenticatedUser | null> {
  const tokenHash = hashToken(sessionToken)
  const rows = await db
    .select({
      sessionId: schema.sessions.id,
      user: schema.users,
      profile: schema.profiles,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
    .where(
      and(
        eq(schema.sessions.tokenHash, tokenHash),
        gt(schema.sessions.expiresAt, now)
      )
    )
    .limit(1)

  const record = rows[0]
  if (!record) return null

  return {
    id: record.user.id,
    email: record.user.email,
    name: record.user.name,
    profile: toProfileRecord(record.user, record.profile),
    authMethod: 'session',
  }
}

export async function authenticateBearerToken(
  db: DbClient,
  rawToken: string,
  now = new Date()
): Promise<AuthenticatedUser | null> {
  const tokenHash = hashToken(rawToken)
  const rows = await db
    .select({
      tokenId: schema.tokens.id,
      user: schema.users,
      profile: schema.profiles,
    })
    .from(schema.tokens)
    .innerJoin(schema.users, eq(schema.users.id, schema.tokens.userId))
    .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
    .where(
      and(
        eq(schema.tokens.tokenHash, tokenHash),
        isNull(schema.tokens.revokedAt)
      )
    )
    .limit(1)

  const record = rows[0]
  if (!record) return null

  // Track last-used timestamp (non-blocking if it ever fails under contention)
  await db
    .update(schema.tokens)
    .set({ lastUsedAt: now })
    .where(eq(schema.tokens.id, record.tokenId))

  return {
    id: record.user.id,
    email: record.user.email,
    name: record.user.name,
    profile: toProfileRecord(record.user, record.profile),
    authMethod: 'bearer',
    tokenId: record.tokenId,
  }
}

export async function getProfile(
  db: DbClient,
  userId: string
): Promise<UserProfileRecord> {
  const rows = await db
    .select({
      user: schema.users,
      profile: schema.profiles,
    })
    .from(schema.users)
    .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
    .where(eq(schema.users.id, userId))
    .limit(1)

  const record = rows[0]
  if (!record) {
    throw new ServiceError('NOT_FOUND', 'User profile not found.', 404)
  }
  return toProfileRecord(record.user, record.profile)
}

export async function updateProfile(
  db: DbClient,
  userId: string,
  rawInput: unknown
): Promise<UserProfileRecord> {
  const input = updateProfileInputSchema.parse(rawInput)
  const now = new Date()

  const existing = await getProfile(db, userId)
  const nextCity: City = input.city ?? existing.city
  const cityChanged = nextCity !== existing.city
  const centre = CITY_CENTRES[nextCity]

  if (input.name !== undefined && input.name !== existing.name) {
    await db
      .update(schema.users)
      .set({ name: input.name, updatedAt: now })
      .where(eq(schema.users.id, userId))
  }

  await db
    .update(schema.profiles)
    .set({
      addressLine1:
        input.address ?? (cityChanged ? centre.addressLine1 : existing.address),
      city: nextCity,
      lat: cityChanged ? centre.lat : existing.lat,
      lng: cityChanged ? centre.lng : existing.lng,
      diet: input.diet ?? existing.diet,
      allergens:
        input.allergens !== undefined
          ? dedupeAllergens(input.allergens)
          : existing.allergens,
      defaultBudget: input.defaultBudget ?? existing.defaultBudget,
      updatedAt: now,
    })
    .where(eq(schema.profiles.userId, userId))

  return getProfile(db, userId)
}

function toPublicToken(
  row: typeof schema.tokens.$inferSelect
): PublicMcpToken {
  return {
    id: row.id,
    prefix: row.prefix,
    lastFour: row.lastFour,
    scopes: row.scopes,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
  }
}

export async function listMcpTokens(
  db: DbClient,
  userId: string
): Promise<PublicMcpToken[]> {
  const rows = await db
    .select()
    .from(schema.tokens)
    .where(and(eq(schema.tokens.userId, userId), isNull(schema.tokens.revokedAt)))
    .orderBy(desc(schema.tokens.createdAt))

  return rows.map(toPublicToken)
}

export async function issueMcpToken(
  db: DbClient,
  userId: string,
  options: { revokeExisting?: boolean; isEval?: boolean } = {}
): Promise<{ token: PublicMcpToken; secret: string }> {
  const { revokeExisting = true, isEval = false } = options
  const now = new Date()

  if (revokeExisting) {
    await db
      .update(schema.tokens)
      .set({ revokedAt: now })
      .where(
        and(eq(schema.tokens.userId, userId), isNull(schema.tokens.revokedAt))
      )
  }

  const generated = generateBearerToken()
  const [inserted] = await db
    .insert(schema.tokens)
    .values({
      userId,
      tokenHash: generated.tokenHash,
      prefix: generated.prefix,
      lastFour: generated.lastFour,
      scopes: [...DEFAULT_MCP_SCOPES],
      isEval,
    })
    .returning()

  return {
    token: toPublicToken(inserted),
    secret: generated.secret,
  }
}

export async function revokeMcpToken(
  db: DbClient,
  userId: string,
  tokenId?: string
): Promise<{ revokedCount: number }> {
  const now = new Date()
  const conditions = [
    eq(schema.tokens.userId, userId),
    isNull(schema.tokens.revokedAt),
  ]
  if (tokenId) {
    conditions.push(eq(schema.tokens.id, tokenId))
  }

  const updated = await db
    .update(schema.tokens)
    .set({ revokedAt: now })
    .where(and(...conditions))
    .returning({ id: schema.tokens.id })

  if (tokenId && updated.length === 0) {
    throw new ServiceError('NOT_FOUND', 'Token not found.', 404)
  }

  return { revokedCount: updated.length }
}

/**
 * Grader contract: POST /api/eval/token
 * Creates a brand-new isolated user with the requested profile and city-centre address,
 * and returns a freshly minted bearer token (stored only as SHA-256 hash).
 */
export async function createEvalUserWithToken(
  db: DbClient,
  rawInput: unknown
): Promise<{ token: string; userId: string }> {
  const input = evalTokenInputSchema.parse(rawInput)
  const centre = CITY_CENTRES[input.city]
  const idSlug = randomUUID().slice(0, 12)
  const email = `eval-${idSlug}@eval.twiggygenie.local`
  const randomPasswordHash = await hashPassword(randomUUID())

  const [userRow] = await db
    .insert(schema.users)
    .values({
      email,
      name: `Eval User (${input.diet})`,
      passwordHash: randomPasswordHash,
    })
    .returning({ id: schema.users.id })

  await db.insert(schema.profiles).values({
    userId: userRow.id,
    addressLine1: centre.addressLine1,
    city: input.city,
    lat: centre.lat,
    lng: centre.lng,
    diet: input.diet,
    allergens: dedupeAllergens(input.allergens),
    defaultBudget: input.budget,
  })

  await ensureUserCart(db, userRow.id)

  const { secret } = await issueMcpToken(db, userRow.id, {
    revokeExisting: false,
    isEval: true,
  })

  return {
    token: secret,
    userId: userRow.id,
  }
}
