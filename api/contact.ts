import { handleContact } from '../src/contact-handler';

/**
 * Vercel function for POST /api/contact. Same logic as the local Express
 * route; set RESEND_API_KEY, EMAIL_FROM and CONTACT_TO in the Vercel project.
 */
export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  if (raw.length > 20_000) {
    return Response.json({ error: 'Your message is too long.' }, { status: 413 });
  }

  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    // Invalid JSON: handleContact answers with the usual field errors.
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const { status, body: result } = await handleContact(body, ip);
  return Response.json(result, { status });
}
