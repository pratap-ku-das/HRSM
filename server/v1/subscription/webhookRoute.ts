import { Router, type Request, type Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { processRazorpayWebhook } from './subscriptionManager.js';
import { razorpayService } from './razorpayClient.js';

export function createRazorpayWebhookRouter(prisma: PrismaClient) {
  const router = Router();

  /**
   * POST /webhooks/razorpay or /api/webhooks/razorpay
   * Handles incoming webhooks from Razorpay with raw body verification.
   */
  router.post('/webhooks/razorpay', async (req: Request, res: Response) => {
    const signature = (req.headers['x-razorpay-signature'] as string) || '';

    // Extract raw body
    const rawBody = (req as any).rawBody || (typeof req.body === 'string' ? req.body : JSON.stringify(req.body));

    const webhookSecret = razorpayService.getWebhookSecret() || process.env.RAZORPAY_WEBHOOK_SECRET;

    // Fail closed in every environment: require a configured secret AND a signature.
    // (Not gated on NODE_ENV — the EC2 deployment does not set NODE_ENV=production.)
    if (!webhookSecret) {
      console.error('[RAZORPAY_WEBHOOK_ERROR] RAZORPAY_WEBHOOK_SECRET is not configured — rejecting webhook.');
      return res.status(503).json({ error: 'Webhook endpoint is not configured on this server.' });
    }
    if (!signature) {
      return res.status(400).json({ error: 'Missing x-razorpay-signature header' });
    }

    try {
      // Razorpay puts the event's unique id in this header; the body carries no id.
      const headerEventId = (req.headers['x-razorpay-event-id'] as string) || undefined;
      const result = await processRazorpayWebhook(prisma, rawBody, signature, headerEventId);
      return res.status(200).json({ status: 'ok', result });
    } catch (err: any) {
      console.error('[RAZORPAY_WEBHOOK_ERROR]', err?.message || err);
      return res.status(400).json({ error: err?.message || 'Webhook processing failed' });
    }
  });

  return router;
}

