import { randomUUID } from 'node:crypto'
import { isValidStatus, type Enquiry, type EnquiryStatus } from './enquiry-types'
import { ensureWebsiteSchema, getPool } from './db'

export type { Enquiry, EnquiryStatus }
export { ENQUIRY_STATUSES, isValidStatus } from './enquiry-types'

/** Contact-form enquiries, stored in the Neon database (website.contact_enquiries). */

export interface CreateEnquiryInput {
  name: string
  phone: string
  email: string
  city: string
  state: string
  businessType: string
  model?: string
  message: string
}

export interface UpdateEnquiryInput {
  status?: EnquiryStatus
  notes?: string
}

export const getStorageMode = (): 'postgres' => 'postgres'

const COLUMNS = 'id, created_at, updated_at, name, phone, email, city, state, business_type, model, message, status, notes'

async function db() {
  await ensureWebsiteSchema()
  return getPool()
}

function rowToEnquiry(r: Record<string, unknown>): Enquiry {
  return {
    id: String(r.id),
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
    name: String(r.name),
    phone: String(r.phone),
    email: String(r.email),
    city: r.city ? String(r.city) : undefined,
    state: r.state ? String(r.state) : undefined,
    businessType: String(r.business_type),
    model: r.model ? String(r.model) : undefined,
    message: String(r.message),
    status: isValidStatus(r.status) ? r.status : 'new',
    notes: r.notes ? String(r.notes) : undefined,
  }
}

export async function listEnquiries(): Promise<Enquiry[]> {
  const { rows } = await (await db()).query(`SELECT ${COLUMNS} FROM website.contact_enquiries ORDER BY created_at DESC`)
  return rows.map(rowToEnquiry)
}

export async function createEnquiry(input: CreateEnquiryInput): Promise<Enquiry> {
  const now = new Date().toISOString()
  const { rows } = await (await db()).query(
    `INSERT INTO website.contact_enquiries (id, created_at, updated_at, name, phone, email, city, state, business_type, model, message, status)
     VALUES ($1, $2, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'new')
     RETURNING ${COLUMNS}`,
    [
      randomUUID(),
      now,
      input.name.trim(),
      input.phone.trim(),
      input.email.trim(),
      input.city.trim(),
      input.state.trim(),
      input.businessType.trim(),
      input.model?.trim() || null,
      input.message.trim(),
    ],
  )
  return rowToEnquiry(rows[0])
}

export async function updateEnquiry(id: string, patch: UpdateEnquiryInput): Promise<Enquiry | null> {
  const pool = await db()
  const existing = await pool.query(`SELECT ${COLUMNS} FROM website.contact_enquiries WHERE id = $1`, [id])
  if (!existing.rows.length) return null
  const cur = rowToEnquiry(existing.rows[0])
  const nextStatus = patch.status && isValidStatus(patch.status) ? patch.status : cur.status
  const nextNotes = patch.notes !== undefined ? patch.notes.trim() || null : cur.notes ?? null
  const { rows } = await pool.query(
    `UPDATE website.contact_enquiries SET status = $2, notes = $3, updated_at = NOW() WHERE id = $1 RETURNING ${COLUMNS}`,
    [id, nextStatus, nextNotes],
  )
  return rows.length ? rowToEnquiry(rows[0]) : null
}

export async function deleteEnquiry(id: string): Promise<boolean> {
  const { rows } = await (await db()).query('DELETE FROM website.contact_enquiries WHERE id = $1 RETURNING id', [id])
  return rows.length > 0
}
