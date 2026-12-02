'use client'

import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import { BATTERIES } from '@/data/products'
import { Arrow } from './ui'

/*
 * Website warranty registration (customer flow).
 * Saves to the database through /api/warranty; the invoice photo is stored in Cloudflare R2.
 *
 * Web3Forms submission is paused while registrations go to the database:
 * const WEB3FORMS_ENDPOINT = 'https://api.web3forms.com/submit'
 * const WEB3FORMS_ACCESS_KEY = '8ae30dbd-7510-48f3-a4ba-6966d0b1a710'
 */

interface F {
  serial: string
  model: string
  name: string
  phone: string
  address: string
  dateOfSale: string
  dealerCode: string
  confirm: boolean
}

type ServerFields = Partial<Record<keyof F | 'invoice', string>>

const MAX_BYTES = 10 * 1024 * 1024
const UPLOAD_TARGET = 3.5 * 1024 * 1024 // keep requests under hosting body limits
const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)

/** Large photos are re-encoded in the browser so the upload stays small; the original is never altered. */
async function shrinkImage(file: File): Promise<Blob> {
  if (file.size <= UPLOAD_TARGET) return file
  const bmp = await createImageBitmap(file).catch(() => null)
  if (!bmp) return file
  let scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height))
  for (let i = 0; i < 4; i++) {
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * scale)
    c.height = Math.round(bmp.height * scale)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85))
    if (blob && blob.size <= UPLOAD_TARGET) return blob
    scale *= 0.75
  }
  return file
}

export default function WarrantyForm() {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ serial: string; modelCode: string; dateOfSale: string; name: string } | null>(null)
  const [apiError, setApiError] = useState<string | null>(null)
  const [serialState, setSerialState] = useState<'idle' | 'checking' | 'found' | 'new' | 'registered'>('idle')
  const [dealerState, setDealerState] = useState<'idle' | 'checking' | 'valid' | 'invalid'>('idle')
  const [invoice, setInvoice] = useState<File | null>(null)
  const [invoiceErr, setInvoiceErr] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const inFlight = useRef(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const {
    register, handleSubmit, setValue, setError, clearErrors, reset, getValues,
    formState: { errors },
  } = useForm<F>({ defaultValues: { model: '', dateOfSale: todayIST() } })

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  /* -------- live checks against the database -------- */
  const checkSerial = async () => {
    const serial = getValues('serial').trim()
    if (serial.length < 2) return setSerialState('idle')
    setSerialState('checking')
    try {
      const r = await fetch(`/api/warranty/lookup?serial=${encodeURIComponent(serial)}`)
      const j = await r.json()
      if (!r.ok) return setSerialState('idle')
      if (j.found && j.registered) {
        setSerialState('registered')
        setError('serial', { message: 'This battery is already registered. Contact Earth Power if you need help.' })
      } else if (j.found) {
        setSerialState('found')
        clearErrors(['serial', 'model'])
        if (j.modelCode) setValue('model', j.modelCode, { shouldValidate: true })
      } else {
        setSerialState('new')
        clearErrors('serial')
      }
    } catch {
      setSerialState('idle')
    }
  }

  const checkDealer = async () => {
    const code = getValues('dealerCode').trim()
    if (!code) return setDealerState('idle')
    setDealerState('checking')
    try {
      const r = await fetch(`/api/warranty/lookup?dealer=${encodeURIComponent(code)}`)
      const j = await r.json()
      if (!r.ok) return setDealerState('idle')
      if (j.valid) {
        setDealerState('valid')
        clearErrors('dealerCode')
      } else {
        setDealerState('invalid')
        setError('dealerCode', { message: 'This dealer code was not found. Check it with your dealer.' })
      }
    } catch {
      setDealerState('idle')
    }
  }

  const onFile = (f: File | null) => {
    setInvoiceErr(null)
    if (preview) URL.revokeObjectURL(preview)
    setPreview(null)
    setInvoice(null)
    if (!f) return
    if (!TYPES.includes(f.type)) return setInvoiceErr('Use a JPEG, PNG or WebP photo of the invoice.')
    if (f.size > MAX_BYTES) return setInvoiceErr('The invoice photo must be under 10 MB.')
    setInvoice(f)
    setPreview(URL.createObjectURL(f))
  }

  /* -------- submit -------- */
  const onSubmit = async (d: F) => {
    if (inFlight.current) return
    if (!invoice) {
      setInvoiceErr('Add a photo of the purchase invoice.')
      return
    }
    if (serialState === 'registered') return
    inFlight.current = true
    setBusy(true)
    setApiError(null)
    try {
      const blob = await shrinkImage(invoice)
      const fd = new FormData()
      fd.set('serial', d.serial)
      fd.set('model', d.model || getValues('model') || '')
      fd.set('name', d.name)
      fd.set('phone', d.phone)
      fd.set('address', d.address)
      fd.set('dateOfSale', d.dateOfSale)
      fd.set('dealerCode', d.dealerCode)
      fd.set('invoice', blob, blob === invoice ? invoice.name : 'invoice.jpg')

      const r = await fetch('/api/warranty', { method: 'POST', body: fd })
      const j = await r.json().catch(() => null)
      if (r.ok && j?.success) {
        setDone({ serial: j.registration.serial, modelCode: j.registration.modelCode, dateOfSale: j.registration.dateOfSale, name: d.name.trim() })
        toast.success('Warranty registration submitted.')
        reset({ model: '', dateOfSale: todayIST(), serial: '', name: '', phone: '', address: '', dealerCode: '', confirm: false })
        onFile(null)
        if (fileRef.current) fileRef.current.value = ''
        setSerialState('idle')
        setDealerState('idle')
      } else {
        const fields: ServerFields = j?.fields || {}
        ;(Object.keys(fields) as (keyof ServerFields)[]).forEach((k) => {
          if (k === 'invoice') setInvoiceErr(fields[k] || null)
          else setError(k as keyof F, { message: fields[k] })
        })
        const msg = j?.error || 'We could not save your registration right now. Please try again.'
        setApiError(msg)
        toast.error(msg)
      }
    } catch {
      const msg = 'Unable to reach the registration service. Please check your connection and try again.'
      setApiError(msg)
      toast.error(msg)
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  const Err = ({ m }: { m?: string | null }) => (m ? <span className="err" role="alert">{m}</span> : null)
  const Hint = ({ children }: { children: React.ReactNode }) => <span className="wf-hint">{children}</span>
  const serialField = register('serial', {
    required: 'Enter the battery serial number.',
    validate: (v) => v.trim().replace(/\s+/g, '').length >= 2 || 'Enter at least 2 characters.',
  })
  const dealerField = register('dealerCode', { required: 'Enter the dealer code (e.g. RT-001).' })

  return (
    <form className="f" onSubmit={handleSubmit(onSubmit)} noValidate aria-label="Warranty registration">
      <h3>Warranty registration</h3>
      <p>Fields marked * are required. Your registration is checked against Earth Power&apos;s records.</p>

      <fieldset>
        <legend>Battery</legend>
        <div className="fld"><label htmlFor="ws">Battery serial number *</label>
          <input
            id="ws" autoComplete="off" spellCheck={false} placeholder="e.g. EPL121058H-261104"
            className={errors.serial ? 'bad' : ''}
            {...serialField}
            onBlur={(e) => { serialField.onBlur(e); checkSerial() }}
            onChange={(e) => { serialField.onChange(e); setSerialState('idle') }}
          />
          {serialState === 'checking' && <Hint>Checking…</Hint>}
          {serialState === 'found' && <Hint>✓ Battery found — model filled in.</Hint>}
          {serialState === 'new' && <Hint>Not on record yet — please choose the model.</Hint>}
          <Err m={errors.serial?.message} />
        </div>
        <div className="fld"><label htmlFor="wm">Model *</label>
          <select id="wm" disabled={serialState === 'found'} className={errors.model ? 'bad' : ''} {...register('model', { required: 'Choose the battery model.' })}>
            <option value="">Select model</option>
            {BATTERIES.map((p) => <option key={p.id} value={p.id}>{p.id} — {p.voltage}, {p.capacity}</option>)}
          </select>
          <Err m={errors.model?.message} />
        </div>
      </fieldset>

      <fieldset>
        <legend>Customer</legend>
        <div className="fld"><label htmlFor="wn">Customer name *</label>
          <input id="wn" autoComplete="name" className={errors.name ? 'bad' : ''} {...register('name', {
            required: 'Enter the customer name.',
            validate: (v) => (/^[A-Za-z .'\-]+$/.test(v.trim()) && (v.match(/[A-Za-z]/g) || []).length >= 2) || 'At least 2 letters; only letters, spaces and . \' - are allowed.',
          })} /><Err m={errors.name?.message} /></div>
        <div className="fld"><label htmlFor="wp">Mobile number *</label>
          <input id="wp" inputMode="tel" autoComplete="tel" placeholder="10-digit mobile or +country code" className={errors.phone ? 'bad' : ''} {...register('phone', {
            required: 'Enter the mobile number.',
            validate: (raw) => {
              const v = raw.replace(/[\s\-().]/g, '')
              return /^(?:(?:\+?91|0)?[6-9]\d{9})$/.test(v) || /^\+[1-9]\d{7,14}$/.test(v) || 'Enter a 10-digit Indian mobile (starting 6–9) or an international number with +.'
            },
          })} /><Err m={errors.phone?.message} /></div>
        <div className="fld full"><label htmlFor="wa">Address *</label>
          <textarea id="wa" autoComplete="street-address" rows={3} className={errors.address ? 'bad' : ''} {...register('address', {
            required: 'Enter the address.',
            validate: (v) => v.trim().length >= 5 || 'Enter at least 5 characters.',
          })} /><Err m={errors.address?.message} /></div>
      </fieldset>

      <fieldset>
        <legend>Purchase</legend>
        <div className="fld"><label htmlFor="wd">Date of sale *</label>
          <input id="wd" type="date" max={todayIST()} className={errors.dateOfSale ? 'bad' : ''} {...register('dateOfSale', {
            required: 'Choose the date of sale.',
            validate: (v) => v <= todayIST() || 'The date of sale cannot be in the future.',
          })} /><Err m={errors.dateOfSale?.message} /></div>
        <div className="fld"><label htmlFor="wdc">Dealer code *</label>
          <input
            id="wdc" autoComplete="off" spellCheck={false} placeholder="e.g. RT-001"
            style={{ textTransform: 'uppercase' }}
            className={errors.dealerCode ? 'bad' : ''}
            {...dealerField}
            onBlur={(e) => { dealerField.onBlur(e); checkDealer() }}
            onChange={(e) => { dealerField.onChange(e); setDealerState('idle') }}
          />
          {dealerState === 'checking' && <Hint>Checking…</Hint>}
          {dealerState === 'valid' && <Hint>✓ Dealer code verified.</Hint>}
          <Err m={errors.dealerCode?.message} />
        </div>
        <div className="fld full"><label htmlFor="wi">Purchase invoice photo *</label>
          <div className={`wf-file${invoiceErr ? ' bad' : ''}`}>
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Invoice preview" />
            ) : (
              <span className="wf-file-ico" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 7h3l2-3h6l2 3h3v13H4z" /><circle cx="12" cy="13" r="4" /></svg>
              </span>
            )}
            <div className="wf-file-body">
              <b>{invoice ? invoice.name : 'Take a photo or choose from gallery'}</b>
              <span>{invoice ? `${(invoice.size / 1024 / 1024).toFixed(2)} MB` : 'JPEG, PNG or WebP · under 10 MB'}</span>
            </div>
            <label className="btn btn-outline btn-sm" htmlFor="wi">{invoice ? 'Change' : 'Add photo'}</label>
            <input
              ref={fileRef} id="wi" type="file" accept="image/jpeg,image/png,image/webp" className="sr"
              onChange={(e) => onFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <Err m={invoiceErr} />
        </div>
      </fieldset>

      <label className="chk2">
        <input type="checkbox" {...register('confirm', { required: 'Please confirm the details are correct' })} />
        <span>I confirm the details above are correct and that I have read the <a className="link" style={{ display: 'inline' }} href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>. *</span>
      </label>
      <Err m={errors.confirm?.message} />

      <div className="fsub">
        <small>Keep your purchase invoice safe for any warranty claim.</small>
        <button className="btn btn-dark" type="submit" disabled={busy}>{busy ? 'Submitting…' : <>Submit registration <Arrow /></>}</button>
      </div>

      {apiError && <div className="err" role="alert" style={{ gridColumn: '1/-1' }}>{apiError}</div>}

      {done && (
        <div className="result on" role="status">
          <h4>Registration submitted</h4>
          <p style={{ marginBottom: 10 }}>Thank you, {done.name}. Earth Power will review your registration and confirm it.</p>
          <dl>
            <dt>Serial number</dt><dd>{done.serial}</dd>
            <dt>Model</dt><dd>{done.modelCode}</dd>
            <dt>Date of sale</dt><dd>{done.dateOfSale}</dd>
          </dl>
        </div>
      )}
    </form>
  )
}
