import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { serverConfig } from './server-config'

export const ADMIN_COOKIE_NAME = 'ep_admin_session'
const SESSION_TTL_MS = 1000 * 60 * 60 * 12 // 12 hours

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest()
}

function getSigningSecret(): string | null {
  const explicit = serverConfig.admin.sessionSecret
  if (explicit) return explicit
  const pw = serverConfig.admin.password
  if (!pw) return null
  return createHash('sha256').update(`earthpower-admin-secret:${pw}`).digest('hex')
}

export function isAdminConfigured(): boolean {
  return Boolean(serverConfig.admin.password && serverConfig.admin.password.length > 0)
}

export function verifyAdminPassword(candidate: string): boolean {
  const expected = serverConfig.admin.password
  if (!expected || !candidate) return false
  return timingSafeEqual(sha256(candidate), sha256(expected))
}

export function createAdminSessionToken(): string {
  const secret = getSigningSecret()
  if (!secret) throw new Error('ADMIN_PASSWORD is not configured')
  const payload = Buffer.from(
    JSON.stringify({ exp: Date.now() + SESSION_TTL_MS, nonce: randomBytes(12).toString('hex') }),
    'utf8',
  ).toString('base64url')
  const sig = createHmac('sha256', secret).update(payload).digest('base64url')
  return `${payload}.${sig}`
}

export function verifyAdminSessionToken(token: string | undefined): boolean {
  if (!token) return false
  const secret = getSigningSecret()
  if (!secret) return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const [payload, sig] = parts
  if (!payload || !sig) return false
  const expectedSig = createHmac('sha256', secret).update(payload).digest('base64url')
  const a = Buffer.from(sig, 'utf8')
  const b = Buffer.from(expectedSig, 'utf8')
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: number }
    return typeof parsed.exp === 'number' && parsed.exp > Date.now()
  } catch {
    return false
  }
}

export function isAdminAuthenticated(request: NextRequest): boolean {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value
  return verifyAdminSessionToken(token)
}
