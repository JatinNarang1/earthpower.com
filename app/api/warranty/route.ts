import { NextRequest, NextResponse } from 'next/server'
import { RegistrationError, createRegistration, MAX_INVOICE_BYTES } from '@/lib/warranty'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** POST multipart/form-data — website warranty registration. */
export async function POST(req: NextRequest) {
  try {
    const len = Number(req.headers.get('content-length') || 0)
    if (len > MAX_INVOICE_BYTES + 512 * 1024) {
      return NextResponse.json({ error: 'The invoice photo must be under 10 MB.', fields: { invoice: 'The invoice photo must be under 10 MB.' } }, { status: 413 })
    }
    const fd = await req.formData()
    const s = (k: string) => (typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '')
    const file = fd.get('invoice')
    let invoice: { bytes: Uint8Array; size: number } | null = null
    if (file && typeof file !== 'string') {
      const buf = new Uint8Array(await file.arrayBuffer())
      invoice = { bytes: buf, size: buf.byteLength }
    }
    const result = await createRegistration({
      serial: s('serial'),
      model: s('model'),
      name: s('name'),
      phone: s('phone'),
      address: s('address'),
      dateOfSale: s('dateOfSale'),
      dealerCode: s('dealerCode'),
      invoice,
    })
    return NextResponse.json({ success: true, registration: result }, { status: 201 })
  } catch (err) {
    if (err instanceof RegistrationError) {
      return NextResponse.json({ error: err.message, fields: err.fields }, { status: err.status })
    }
    console.error('Warranty registration failed:', err)
    return NextResponse.json({ error: 'We could not save your registration right now. Please try again shortly.' }, { status: 500 })
  }
}
