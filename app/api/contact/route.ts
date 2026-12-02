import { NextRequest, NextResponse } from 'next/server'
import nodemailer from 'nodemailer'
import { createEnquiry } from '@/lib/enquiries'

export const runtime = 'nodejs'

interface ContactData {
  name: string
  phone: string
  email: string
  city: string
  state: string
  businessType: string
  model?: string
  message: string
}

const esc = (v: string) =>
  String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

export async function POST(request: NextRequest) {
  try {
    const data: ContactData = await request.json()
    const name = typeof data.name === 'string' ? data.name.trim() : ''
    const phone = typeof data.phone === 'string' ? data.phone.replace(/[\s\-()]/g, '').replace(/^\+?91/, '') : ''
    const email = typeof data.email === 'string' ? data.email.trim() : ''
    const city = typeof data.city === 'string' ? data.city.trim() : ''
    const state = typeof data.state === 'string' ? data.state.trim() : ''
    const businessType = typeof data.businessType === 'string' ? data.businessType.trim() : ''
    const model = typeof data.model === 'string' ? data.model.trim() : ''
    const message = typeof data.message === 'string' ? data.message.trim() : ''

    if (!name || !phone || !email || !city || !state || !businessType || !message) {
      return NextResponse.json({ error: 'All required fields must be filled in.' }, { status: 400 })
    }

    const emailRegex = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i
    if (!emailRegex.test(email)) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 })
    }

    const phoneRegex = /^[0-9]{10}$/
    if (!phoneRegex.test(phone)) {
      return NextResponse.json({ error: 'Please enter a valid 10-digit phone number.' }, { status: 400 })
    }

    // Persist enquiry to DATABASE_URL (PostgreSQL) when configured, or local store otherwise
    const saved = await createEnquiry({
      name,
      phone,
      email,
      city,
      state,
      businessType,
      model: model || undefined,
      message,
    })

    // Optional SMTP notification when EMAIL_USER & EMAIL_PASS are configured
    if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
      try {
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASS,
          },
        })
        await transporter.sendMail({
          from: process.env.EMAIL_USER,
          replyTo: email,
          to: process.env.CONTACT_TO || 'contact@earthpowerbattery.com',
          subject: model
            ? `New Earth Power Enquiry (${businessType} · ${model}) from ${name}`
            : `New Earth Power Enquiry (${businessType}) from ${name}`,
          html: `
            <h2>New Contact Form Submission</h2>
            <p><strong>Name:</strong> ${esc(name)}</p>
            <p><strong>Phone:</strong> ${esc(phone)}</p>
            <p><strong>Email:</strong> ${esc(email)}</p>
            <p><strong>City:</strong> ${esc(city)}</p>
            <p><strong>State:</strong> ${esc(state)}</p>
            <p><strong>Business Type:</strong> ${esc(businessType)}</p>
            ${model ? `<p><strong>Model of Interest:</strong> ${esc(model)}</p>` : ''}
            <p><strong>Message:</strong></p>
            <p>${esc(message).split('\n').join('<br>')}</p>
            <br>
            <p><small>Received on ${new Date().toLocaleString('en-IN')}</small></p>
          `,
        })
      } catch (mailError) {
        console.warn('Enquiry saved, but optional SMTP email notification failed:', mailError)
      }
    }

    return NextResponse.json(
      {
        success: true,
        id: saved.id,
        message: 'Thank you for contacting us. Our team will get back to you soon.',
      },
      { status: 200 },
    )
  } catch (error) {
    console.error('Contact form error:', error)
    return NextResponse.json(
      { error: 'Unable to submit your enquiry right now. Please try again shortly.' },
      { status: 500 },
    )
  }
}
