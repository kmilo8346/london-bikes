import nodemailer, { type Transporter } from 'nodemailer'

let transporter: Transporter | undefined

const FROM = () =>
  process.env.SENDGRID_API_KEY
    ? (process.env.MAIL_FROM ?? 'London Bikes <no-reply@london-bikes.local>')
    : (process.env.SMTP_FROM ?? 'London Bikes <no-reply@london-bikes.local>')

function useTransporter(): Transporter {
  transporter ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? 'localhost',
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  })
  return transporter
}

// Railway blocks outbound SMTP ports (25/465/587); the SendGrid HTTPS API
// on port 443 is the production path. SMTP (nodemailer) remains for local
// dev against Mailpit.
function splitFrom(from: string): { name?: string; email: string } {
  const match = from.match(/^(?:"?([^"<]*)"?\s*)?<?([^<>\s]+@[^<>\s]+)>?$/)
  return match ? { name: match[1]?.trim() || undefined, email: match[2]! } : { email: from }
}

async function sendViaSendGrid(from: string, to: string, subject: string, text: string, html: string) {
  const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: to }] }],
      from: splitFrom(from),
      subject,
      content: [
        { type: 'text/plain', value: text },
        { type: 'text/html', value: html },
      ],
    }),
  })
  if (!res.ok) {
    throw new Error(`SendGrid API error ${res.status}: ${await res.text()}`)
  }
}

export type EmailLocale = 'es' | 'en'

export function resolveEmailLocale(locale?: unknown, acceptLanguage?: string | null): EmailLocale {
  if (locale === 'en' || locale === 'es') return locale
  if (!acceptLanguage) return 'es'

  const candidates = acceptLanguage
    .split(',')
    .map((part) => {
      const [rawTag, ...params] = part.trim().split(';')
      const tag = (rawTag ?? '').trim().toLowerCase().split('-')[0]
      const qParam = params.find(p => p.trim().startsWith('q='))
      const q = qParam ? Number.parseFloat(qParam.trim().slice(2)) : 1
      return { tag, q: Number.isFinite(q) ? q : 0 }
    })
    .sort((a, b) => b.q - a.q)

  for (const { tag } of candidates) {
    if (tag === 'en' || tag === 'es') return tag
  }
  return 'es'
}

const VERIFICATION_EMAIL_COPY: Record<EmailLocale, {
  subject: string
  text: (code: string) => string
  html: (code: string) => string
}> = {
  es: {
    subject: 'Tu código de verificación',
    text: code => `Tu código de verificación de London Bikes es: ${code}. Expira en 10 minutos.`,
    html: code => `<p>Tu código de verificación de London Bikes es:</p><p style="font-size:24px;font-weight:bold;letter-spacing:4px">${code}</p><p>Expira en 10 minutos.</p>`,
  },
  en: {
    subject: 'Your verification code',
    text: code => `Your London Bikes verification code is: ${code}. It expires in 10 minutes.`,
    html: code => `<p>Your London Bikes verification code is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:4px">${code}</p><p>It expires in 10 minutes.</p>`,
  },
}

export async function sendVerificationEmail(to: string, code: string, locale: EmailLocale = 'es') {
  const copy = VERIFICATION_EMAIL_COPY[locale]
  const subject = copy.subject
  const text = copy.text(code)
  const html = copy.html(code)

  if (process.env.SENDGRID_API_KEY) {
    await sendViaSendGrid(FROM(), to, subject, text, html)
    return
  }
  await useTransporter().sendMail({ from: FROM(), to, subject, text, html })
}
