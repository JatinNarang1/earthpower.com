import { randomUUID } from 'node:crypto'
import { ensureWebsiteSchema, getPool } from './db'
import { deleteObject, putObject } from './r2'

/* ------------------------------------------------------------------ */
/* Field rules (shared with the client form)                           */
/* ------------------------------------------------------------------ */

export const MAX_INVOICE_BYTES = 10 * 1024 * 1024
const INVOICE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

const normSerial = (v: string) => v.trim().replace(/\s+/g, '').toUpperCase()
const normDealer = (v: string) => v.trim().toUpperCase()

/** 10-digit Indian mobile (first digit 6–9) or + international (E.164). Returns normalised value or null. */
function normPhone(raw: string): string | null {
  const v = raw.replace(/[\s\-().]/g, '')
  if (/^[6-9]\d{9}$/.test(v)) return v
  const in91 = v.match(/^(?:\+?91|0)([6-9]\d{9})$/)
  if (in91) return in91[1]
  if (/^\+[1-9]\d{7,14}$/.test(v)) return v
  return null
}

function validName(v: string): boolean {
  const t = v.trim()
  return /^[A-Za-z .'\-]+$/.test(t) && (t.match(/[A-Za-z]/g) || []).length >= 2
}

/** Today's date in India (YYYY-MM-DD). */
export const todayIST = () =>
  new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)

/* ------------------------------------------------------------------ */
/* Lookups against the Earth Power app database (read-only)            */
/* ------------------------------------------------------------------ */

interface SerialLookup {
  found: boolean
  batteryId?: string
  modelCode?: string
  modelId?: string
  registered?: boolean
}

export async function lookupSerial(serialRaw: string): Promise<SerialLookup> {
  const serial = normSerial(serialRaw)
  if (serial.length < 2) return { found: false }
  const { rows } = await getPool().query(
    `SELECT b.id, b."registrationStatus" AS reg, bm.id AS model_id, bm."modelCode" AS model_code
       FROM battery b LEFT JOIN battery_model bm ON bm.id = b."batteryModelId"
      WHERE UPPER(b.serial) = $1 AND b."deletedAt" IS NULL
      LIMIT 1`,
    [serial],
  )
  if (!rows.length) return { found: false }
  const r = rows[0]
  return {
    found: true,
    batteryId: r.id,
    modelCode: r.model_code ?? undefined,
    modelId: r.model_id ?? undefined,
    registered: r.reg === 'registered',
  }
}

async function findModel(code: string): Promise<{ id: string; modelCode: string } | null> {
  const { rows } = await getPool().query(
    `SELECT id, "modelCode" FROM battery_model WHERE UPPER("modelCode") = UPPER($1) AND "isActive" = true LIMIT 1`,
    [code.trim()],
  )
  return rows.length ? { id: rows[0].id, modelCode: rows[0].modelCode } : null
}

export async function findDealer(codeRaw: string): Promise<{ id: string; code: string } | null> {
  const code = normDealer(codeRaw)
  if (!code) return null
  const { rows } = await getPool().query(
    `SELECT id, code FROM dealer WHERE UPPER(code) = $1 AND "isActive" = true LIMIT 1`,
    [code],
  )
  return rows.length ? { id: rows[0].id, code: rows[0].code } : null
}

/* ------------------------------------------------------------------ */
/* Invoice file checks                                                 */
/* ------------------------------------------------------------------ */

/** Detects the real image type from the file's first bytes (not the browser's claim). */
function sniffImage(buf: Uint8Array): (typeof INVOICE_TYPES)[number] | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png'
  if (
    buf.length > 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  )
    return 'image/webp'
  return null
}

/* ------------------------------------------------------------------ */
/* Registration                                                        */
/* ------------------------------------------------------------------ */

interface RegistrationInput {
  serial: string
  model: string
  name: string
  phone: string
  address: string
  dateOfSale: string
  dealerCode: string
  invoice: { bytes: Uint8Array; size: number } | null
}

type FieldErrors = Partial<Record<'serial' | 'model' | 'name' | 'phone' | 'address' | 'dateOfSale' | 'dealerCode' | 'invoice', string>>

export class RegistrationError extends Error {
  constructor(public status: number, message: string, public fields?: FieldErrors) {
    super(message)
  }
}

export async function createRegistration(input: RegistrationInput) {
  await ensureWebsiteSchema()
  const errors: FieldErrors = {}

  // 1. Serial
  const serial = normSerial(input.serial || '')
  if (serial.length < 2) errors.serial = 'Enter the battery serial number (at least 2 characters).'

  // 4–7. Customer + sale
  const name = (input.name || '').trim().replace(/\s+/g, ' ')
  if (!validName(name)) errors.name = 'Enter at least 2 letters; only letters, spaces and . \' - are allowed.'
  const phone = normPhone(input.phone || '')
  if (!phone) errors.phone = 'Enter a 10-digit Indian mobile number (starting 6–9) or an international number with +.'
  const address = (input.address || '').trim()
  if (address.length < 5) errors.address = 'Enter the address (at least 5 characters).'
  const dateOfSale = (input.dateOfSale || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfSale) || Number.isNaN(Date.parse(dateOfSale))) errors.dateOfSale = 'Choose the date of sale.'
  else if (dateOfSale > todayIST()) errors.dateOfSale = 'The date of sale cannot be in the future.'

  // 9. Invoice
  let mime: (typeof INVOICE_TYPES)[number] | null = null
  if (!input.invoice || !input.invoice.size) errors.invoice = 'Add a photo of the purchase invoice.'
  else if (input.invoice.size > MAX_INVOICE_BYTES) errors.invoice = 'The invoice photo must be under 10 MB.'
  else {
    mime = sniffImage(input.invoice.bytes)
    if (!mime) errors.invoice = 'The invoice photo must be a JPEG, PNG or WebP image.'
  }

  // 1–2. Serial lookup → model
  let lookup: SerialLookup = { found: false }
  let model: { id: string; modelCode: string } | null = null
  if (!errors.serial) {
    lookup = await lookupSerial(serial)
    if (lookup.found && lookup.registered) {
      errors.serial = 'This battery is already registered. Contact Earth Power if you need help.'
    }
  }
  if (lookup.found && lookup.modelId && lookup.modelCode) {
    model = { id: lookup.modelId, modelCode: lookup.modelCode } // model always comes from the battery record
  } else if (!(input.model || '').trim()) {
    errors.model = 'Choose the battery model.'
  } else {
    model = await findModel(input.model)
    if (!model) errors.model = 'Choose a model from the Earth Power catalogue.'
  }

  // 8. Dealer code
  let dealer: { id: string; code: string } | null = null
  if (!normDealer(input.dealerCode || '')) errors.dealerCode = 'Enter the dealer code (e.g. RT-001).'
  else {
    dealer = await findDealer(input.dealerCode)
    if (!dealer) errors.dealerCode = 'This dealer code was not found. Check it with your dealer.'
  }

  // Duplicate pending registration for the same serial
  if (!errors.serial) {
    const { rows } = await getPool().query(
      `SELECT 1 FROM website.warranty_registration WHERE UPPER(battery_serial) = $1 AND status IN ('pending','approved') LIMIT 1`,
      [serial],
    )
    if (rows.length) errors.serial = 'A registration for this serial number has already been submitted.'
  }

  if (Object.keys(errors).length) throw new RegistrationError(422, 'Please correct the highlighted fields.', errors)

  // Upload invoice, then save the row (removing the upload if the save fails)
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg'
  const key = `warranty-invoices/${todayIST().slice(0, 7)}/${serial.replace(/[^A-Z0-9_-]/g, '_')}-${randomUUID()}.${ext}`
  await putObject(key, input.invoice!.bytes, mime!)

  try {
    const { rows } = await getPool().query(
      `INSERT INTO website.warranty_registration
         (battery_serial, serial_on_record, battery_id, model_code, battery_model_id,
          customer_name, customer_phone, customer_address, date_of_sale,
          dealer_code, dealer_id, invoice_key, invoice_mime, invoice_size)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING id, created_at`,
      [
        serial, lookup.found, lookup.batteryId ?? null, model!.modelCode, model!.id,
        name, phone, address, dateOfSale,
        dealer!.code, dealer!.id, key, mime, input.invoice!.size,
      ],
    )
    return { id: rows[0].id as string, serial, modelCode: model!.modelCode, dateOfSale, onRecord: lookup.found }
  } catch (err: unknown) {
    await deleteObject(key)
    if ((err as { code?: string })?.code === '23505') {
      throw new RegistrationError(409, 'A registration for this serial number has already been submitted.', {
        serial: 'A registration for this serial number has already been submitted.',
      })
    }
    throw err
  }
}
