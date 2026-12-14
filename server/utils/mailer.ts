import nodemailer, { type Transporter } from 'nodemailer'

let transporter: Transporter | undefined

const FROM = () =>
  process.env.RESEND_API_KEY
    ? (process.env.RESEND_FROM ?? 'London Bikes <onboarding@resend.dev>')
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

// Railway blocks outbound SMTP ports (25/465/587); the Resend HTTPS API on
// port 443 is the production path. SMTP (nodemailer) remains for local dev
// against Mailpit.
async function sendViaResend(from: string, to: string, subject: string, text: string, html: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
  })
  if (!res.ok) {
    throw new Error(`Resend API error ${res.status}: ${await res.text()}`)
  }
}

export async function sendVerificationEmail(to: string, code: string) {
  const subject = 'Tu código de verificación'
  const text = `Tu código de verificación de London Bikes es: ${code}. Expira en 10 minutos.`
  const html = `<p>Tu código de verificación de London Bikes es:</p><p style="font-size:24px;font-weight:bold;letter-spacing:4px">${code}</p><p>Expira en 10 minutos.</p>`

  if (process.env.RESEND_API_KEY) {
    await sendViaResend(FROM(), to, subject, text, html)
    return
  }
  await useTransporter().sendMail({ from: FROM(), to, subject, text, html })
}
