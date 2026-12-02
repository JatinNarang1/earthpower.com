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
    'postgresql://neondb_owner:npg_Bvjyk5b9hHlQ@ep-royal-block-bitldfew-pooler.c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
  DIRECT_URL:
    'postgresql://neondb_owner:npg_Bvjyk5b9hHlQ@ep-royal-block-bitldfew.c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
  R2_ACCOUNT_ID: '74e98aa441016d82129ee8559c73b4db',
  R2_ACCESS_KEY_ID: 'af659b3cc5594a7a25e11d806bf8ed5b',
  R2_SECRET_ACCESS_KEY: '378a36306416113ab64630fed217b19a651ff07ad1e86765fa9d294f4bef7ae5',
  R2_BUCKET_NAME: 'earthpower-prod-files',
  R2_ENDPOINT: 'https://74e98aa441016d82129ee8559c73b4db.r2.cloudflarestorage.com',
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

const r2AccountId = get('R2_ACCOUNT_ID')
const r2Endpoint = (
  (process.env.R2_ENDPOINT && process.env.R2_ENDPOINT.trim()) ||
  (r2AccountId ? `https://${r2AccountId}.r2.cloudflarestorage.com` : '') ||
  FALLBACK.R2_ENDPOINT
).replace(/\/+$/, '')

export const serverConfig = {
  databaseUrl: get('DATABASE_URL'),
  directUrl: get('DIRECT_URL'),
  r2: {
    accountId: r2AccountId,
    accessKeyId: get('R2_ACCESS_KEY_ID'),
    secretAccessKey: get('R2_SECRET_ACCESS_KEY'),
    bucket: get('R2_BUCKET_NAME'),
    endpoint: r2Endpoint,
    publicUrl: get('R2_PUBLIC_URL').replace(/\/+$/, ''),
    region: get('R2_REGION'),
  },
  admin: {
    password: get('ADMIN_PASSWORD'),
    sessionSecret: get('ADMIN_SESSION_SECRET'),
  },
}
