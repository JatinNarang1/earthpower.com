import { NextRequest, NextResponse } from 'next/server'
import { findDealer, lookupSerial } from '@/lib/warranty'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/warranty/lookup?serial=…  → { found, modelCode?, registered? }
 * GET /api/warranty/lookup?dealer=…  → { valid }
 * Only the minimum needed to pre-fill/validate the form is returned.
 */
export async function GET(req: NextRequest) {
  try {
    const serial = req.nextUrl.searchParams.get('serial')
    const dealer = req.nextUrl.searchParams.get('dealer')
    if (serial !== null) {
      const r = await lookupSerial(serial.slice(0, 64))
      return NextResponse.json({ found: r.found, modelCode: r.modelCode ?? null, registered: !!r.registered })
    }
    if (dealer !== null) {
      const d = await findDealer(dealer.slice(0, 32))
      return NextResponse.json({ valid: !!d })
    }
    return NextResponse.json({ error: 'Provide serial or dealer.' }, { status: 400 })
  } catch (err) {
    console.error('Warranty lookup failed:', err)
    return NextResponse.json({ error: 'Lookup unavailable' }, { status: 503 })
  }
}
