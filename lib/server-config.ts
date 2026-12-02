/**
 * SERVER-ONLY configuration.
 *
 * TEMPORARY: credentials are hardcoded here until they can be added as Vercel
 * environment variables. Environment variables always take precedence, so once
 * DATABASE_URL / R2_* are set in Vercel these fallbacks stop being used and this
 * file can be reduced to `process.env` reads. Rotate these keys after moving them.
 *
 * Never import this file from a client component ('use client').
 */

const FALLBACK = {
  DATABASE_URL:
    'postgresql://neondb_owner:npg_VNLltK5hDwR2@ep-holy-field-azcn19pl-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full',
  DIRECT_URL:
    'postgresql://neondb_owner:npg_VNLltK5hDwR2@ep-holy-field-azcn19pl.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full',
  R2_ACCOUNT_ID: 'fd31c988dab7c6c5cb76fc074d5fb586',
  R2_ACCESS_KEY_ID: 'e6949ade2b3cb12cca881551fa24f368',
  R2_SECRET_ACCESS_KEY: 'bdf0fd7ec516898ba8b4529cc765b620140eebf74e11c61f07bb7a5f2248a0ef',
  R2_BUCKET_NAME: 'earthpower-files-prod',
  R2_ENDPOINT: 'https://fd31c988dab7c6c5cb76fc074d5fb586.r2.cloudflarestorage.com',
  R2_PUBLIC_URL: '',
  R2_REGION: 'auto',
  ADMIN_PASSWORD: 'earthpowerbattery',
  ADMIN_SESSION_SECRET: '824a1d09eb2b321de0f07e702d7e00239f63f14dea972ff3c167bb5bed63b01f',
} as const

type Key = keyof typeof FALLBACK
const get = (k: Key): string => (process.env[k] && process.env[k]!.trim()) || FALLBACK[k]

if (typeof window !== 'undefined') {
  throw new Error('lib/server-config must never be imported in the browser')
}

export const serverConfig = {
  databaseUrl: get('DATABASE_URL'),
  directUrl: get('DIRECT_URL'),
  r2: {
    accountId: get('R2_ACCOUNT_ID'),
    accessKeyId: get('R2_ACCESS_KEY_ID'),
    secretAccessKey: get('R2_SECRET_ACCESS_KEY'),
    bucket: get('R2_BUCKET_NAME'),
    endpoint: get('R2_ENDPOINT').replace(/\/+$/, ''),
    publicUrl: get('R2_PUBLIC_URL').replace(/\/+$/, ''),
    region: get('R2_REGION'),
  },
  admin: {
    password: get('ADMIN_PASSWORD'),
    sessionSecret: get('ADMIN_SESSION_SECRET'),
  },
}
