import nodemailer, { type Transporter } from 'nodemailer'

let transporter: Transporter | undefined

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

export async function sendVerificationEmail(to: string, code: string) {
  await useTransporter().sendMail({
    from: process.env.SMTP_FROM ?? 'London Bikes <no-reply@london-bikes.local>',
    to,
    subject: 'Tu código de verificación',
    text: `Tu código de verificación de London Bikes es: ${code}. Expira en 10 minutos.`,
    html: `<p>Tu código de verificación de London Bikes es:</p><p style="font-size:24px;font-weight:bold;letter-spacing:4px">${code}</p><p>Expira en 10 minutos.</p>`,
  })
}
