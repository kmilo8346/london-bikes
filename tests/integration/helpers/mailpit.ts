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

export async function clearMailpit(): Promise<void> {
  const res = await fetch(`${mailpitBaseUrl()}/api/v1/messages`, { method: 'DELETE' })
  if (!res.ok) {
    throw new Error(`Failed to clear Mailpit messages: ${res.status}`)
  }
}

export async function listMailpitMessages(): Promise<MailpitMessageSummary[]> {
  const res = await fetch(`${mailpitBaseUrl()}/api/v1/messages`)
  if (!res.ok) {
    throw new Error(`Failed to list Mailpit messages: ${res.status}`)
  }
  const data = (await res.json()) as { messages?: MailpitMessageSummary[] }
  return data.messages ?? []
}

export async function getMailpitMessage(id: string): Promise<MailpitMessage> {
  const res = await fetch(`${mailpitBaseUrl()}/api/v1/message/${id}`)
  if (!res.ok) {
    throw new Error(`Failed to fetch Mailpit message ${id}: ${res.status}`)
  }
  return (await res.json()) as MailpitMessage
}

export async function waitForMailpitMessages(expectedCount: number, timeoutMs = 5000): Promise<MailpitMessageSummary[]> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const messages = await listMailpitMessages()
    if (messages.length >= expectedCount) return messages
    await new Promise(r => setTimeout(r, 100))
  }
  const finalMessages = await listMailpitMessages()
  throw new Error(`Expected ${expectedCount} Mailpit message(s), got ${finalMessages.length}`)
}

export function extractVerificationCode(content: string): string {
  const match = content.match(/\b(\d{6})\b/)
  if (!match?.[1]) {
    throw new Error(`Could not extract 6-digit verification code from email:\n${content}`)
  }
  return match[1]
}
