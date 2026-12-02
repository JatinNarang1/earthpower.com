import { AwsClient } from 'aws4fetch'
import { serverConfig } from './server-config'

/** Minimal Cloudflare R2 (S3-compatible) client for server-side uploads. */

let client: AwsClient | null = null
function r2(): AwsClient {
  const { accessKeyId, secretAccessKey, bucket, endpoint, region } = serverConfig.r2
  if (!accessKeyId || !secretAccessKey || !bucket || !endpoint) {
    throw new Error('Cloudflare R2 credentials are not configured.')
  }
  if (!client) {
    client = new AwsClient({
      accessKeyId,
      secretAccessKey,
      service: 's3',
      region: region || 'auto',
    })
  }
  return client
}

const objectUrl = (key: string) =>
  `${serverConfig.r2.endpoint}/${serverConfig.r2.bucket}/${key.split('/').map(encodeURIComponent).join('/')}`

export async function putObject(key: string, body: ArrayBuffer | Uint8Array, contentType: string): Promise<void> {
  const res = await r2().fetch(objectUrl(key), {
    method: 'PUT',
    body: body as BodyInit,
    headers: { 'Content-Type': contentType },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`R2 upload failed (${res.status}): ${text.slice(0, 200)}`)
  }
}

export async function deleteObject(key: string): Promise<void> {
  try {
    await r2().fetch(objectUrl(key), { method: 'DELETE' })
  } catch {
    /* best effort clean-up */
  }
}
