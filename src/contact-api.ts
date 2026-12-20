import express, { Router } from 'express';
import { env, getResend, handleContact } from './contact-handler';

/**
 * Email over Resend (https://resend.com).
 *
 *   POST /api/contact         the contact form (logic in src/contact-handler.ts).
 *   POST /api/resend/inbound  Resend webhook (event: email.received). Forwards
 *                             every email sent to your receiving address to
 *                             INBOX_FORWARD_TO.
 *
 * Configure with environment variables (or a `.env` file in the project root):
 *   RESEND_API_KEY, EMAIL_FROM, CONTACT_TO,
 *   RESEND_WEBHOOK_SECRET, INBOX_FORWARD_TO   (see .env.example)
 */
export function contactApi(): Router {
  const router = Router();

  router.post('/api/contact', express.json({ limit: '20kb' }), async (req, res) => {
    const { status, body } = await handleContact(req.body, req.ip ?? 'unknown');
    res.status(status).json(body);
  });

  // The signature covers the exact bytes Resend sent, so read the body raw.
  router.post('/api/resend/inbound', express.text({ type: '*/*', limit: '1mb' }), async (req, res) => {
    const secret = env('RESEND_WEBHOOK_SECRET');
    const forwardTo = env('INBOX_FORWARD_TO');
    if (!secret || !env('RESEND_API_KEY') || !env('EMAIL_FROM') || !forwardTo) {
      console.error('[inbound] Not configured — set RESEND_WEBHOOK_SECRET, RESEND_API_KEY, EMAIL_FROM, INBOX_FORWARD_TO.');
      res.status(503).end();
      return;
    }

    let event;
    try {
      event = getResend().webhooks.verify({
        payload: typeof req.body === 'string' ? req.body : '',
        headers: {
          id: req.header('svix-id') ?? '',
          timestamp: req.header('svix-timestamp') ?? '',
          signature: req.header('svix-signature') ?? '',
        },
        webhookSecret: secret,
      });
    } catch {
      res.status(401).end();
      return;
    }

    // Acknowledge other event types so Resend doesn't retry them.
    if (event.type !== 'email.received') {
      res.status(204).end();
      return;
    }

    const { email_id, from, subject } = event.data;
    const { error } = await getResend().emails.receiving.forward(
      { emailId: email_id, to: forwardTo, from: env('EMAIL_FROM') },
      // Resend retries webhooks; this stops a retry from forwarding twice.
      { idempotencyKey: `forward-${email_id}` },
    );
    if (error) {
      console.error(`[inbound] Failed to forward ${email_id}:`, error);
      res.status(502).end(); // non-2xx makes Resend retry later
      return;
    }
    console.log(`[inbound] Forwarded "${subject}" from ${from} to ${forwardTo}`);
    res.status(204).end();
  });

  return router;
}
