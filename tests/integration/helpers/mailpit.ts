export interface MailpitAddress {
  Name: string
  Address: string
}

export interface MailpitMessageSummary {
  ID: string
  From: MailpitAddress
  To: MailpitAddress[]
  Subject: string
  Snippet: string
  Created: string
}

export interface MailpitMessage extends MailpitMessageSummary {
  Text: string
  HTML: string
}

function mailpitBaseUrl(): string {
  return process.env.MAILPIT_URL || 'http://localhost:8025'
}

function matchesDomain(msg: MailpitMessageSummary, domain: string): boolean {
  const suffix = `@${domain.toLowerCase()}`
  return msg.To.some(recipient => recipient.Address.toLowerCase().endsWith(suffix))
}

export async function listMailpitMessages(domain?: string): Promise<MailpitMessageSummary[]> {
  const res = await fetch(`${mailpitBaseUrl()}/api/v1/messages?limit=500`)
  if (!res.ok) {
    throw new Error(`Failed to list Mailpit messages: ${res.status}`)
  }
  const data = (await res.json()) as { messages?: MailpitMessageSummary[] }
  const messages = data.messages ?? []
  return domain ? messages.filter(m => matchesDomain(m, domain)) : messages
}

export async function clearMailpitForDomain(domain: string): Promise<void> {
  const messages = await listMailpitMessages(domain)
  if (messages.length === 0) return

  const res = await fetch(`${mailpitBaseUrl()}/api/v1/messages`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ IDs: messages.map(m => m.ID) }),
  })
  if (!res.ok) {
    throw new Error(`Failed to delete Mailpit messages: ${res.status}`)
  }
}

export async function getMailpitMessage(id: string): Promise<MailpitMessage> {
  const res = await fetch(`${mailpitBaseUrl()}/api/v1/message/${id}`)
  if (!res.ok) {
    throw new Error(`Failed to fetch Mailpit message ${id}: ${res.status}`)
  }
  return (await res.json()) as MailpitMessage
}

export async function waitForMailpitMessages(
  expectedCount: number,
  domain?: string,
  timeoutMs = 5000,
): Promise<MailpitMessageSummary[]> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const messages = await listMailpitMessages(domain)
    if (messages.length >= expectedCount) return messages
    await new Promise(r => setTimeout(r, 100))
  }
  const finalMessages = await listMailpitMessages(domain)
  throw new Error(`Expected ${expectedCount} Mailpit message(s), got ${finalMessages.length}`)
}

export function extractVerificationCode(content: string): string {
  const match = content.match(/\b(\d{6})\b/)
  if (!match?.[1]) {
    throw new Error(`Could not extract 6-digit verification code from email:\n${content}`)
  }
  return match[1]
}
