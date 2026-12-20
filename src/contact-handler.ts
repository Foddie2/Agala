import { Resend } from 'resend';

/**
 * Contact form logic shared by the local Express server (src/contact-api.ts)
 * and the Vercel function (api/contact.ts). No framework code in here.
 *
 * Needs RESEND_API_KEY, EMAIL_FROM and CONTACT_TO (see .env.example).
 */
export const env = (key: string) => process.env[key]?.trim() ?? '';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 5;
const hits = new Map<string, number[]>();

let resend: Resend | undefined;
export function getResend(): Resend {
  resend ??= new Resend(env('RESEND_API_KEY'));
  return resend;
}

/**
 * In memory, so on serverless hosts it only counts requests that reach the
 * same running instance. A light brake on spam, not a guarantee.
 */
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > RATE_MAX;
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface ContactResult {
  status: number;
  body: unknown;
}

/** Validates a contact form submission and emails it to CONTACT_TO. */
export async function handleContact(input: unknown, ip: string): Promise<ContactResult> {
  const data = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const name = clean(data['name'], 100).replace(/[\r\n]+/g, ' ');
  const email = clean(data['email'], 200);
  const message = clean(data['message'], 5000);
  const website = clean(data['website'], 200);

  // Honeypot filled in: answer as if it worked, send nothing.
  if (website) return { status: 200, body: { ok: true } };

  const errors: string[] = [];
  if (name.length < 2) errors.push('Please enter your name.');
  if (!EMAIL_RE.test(email)) errors.push('Please enter a valid email address.');
  if (message.length < 20) errors.push('Please write at least 20 characters.');
  if (errors.length) {
    return { status: 400, body: { errors: errors.map((m) => ({ message: m })) } };
  }

  if (rateLimited(ip)) {
    return { status: 429, body: { error: 'Too many messages — please try again in a few minutes.' } };
  }

  const to = env('CONTACT_TO');
  if (!env('RESEND_API_KEY') || !env('EMAIL_FROM') || !to) {
    console.error('[contact] Resend is not configured — set RESEND_API_KEY, EMAIL_FROM, CONTACT_TO.');
    return { status: 503, body: { error: 'The contact form is temporarily unavailable.' } };
  }

  const { error } = await getResend().emails.send({
    from: `Portfolio contact form <${env('EMAIL_FROM')}>`,
    to,
    replyTo: `"${name.replace(/"/g, '')}" <${email}>`,
    subject: `New enquiry from ${name}`,
    text: `Name: ${name}\nEmail: ${email}\n\n${message}`,
    html: `<p><strong>Name:</strong> ${escapeHtml(name)}<br><strong>Email:</strong> ${escapeHtml(email)}</p><p style="white-space:pre-wrap">${escapeHtml(message)}</p>`,
  });
  if (error) {
    console.error('[contact] Failed to send email:', error);
    return { status: 502, body: { error: 'Your message could not be delivered. Please try again shortly.' } };
  }
  return { status: 200, body: { ok: true } };
}
