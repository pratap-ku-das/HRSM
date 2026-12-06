import crypto from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { razorpayService, OFFICIAL_PLANS } from './razorpayClient.js';
import {
  ensureDefaultPlans,
  getCompanySubscription,
  initializeSubscriptionCheckout,
  verifyAndActivateSubscription,
  processRazorpayWebhook,
  superAdminOverrideSubscription,
  TRIAL_PERIOD_DAYS,
  RENEWAL_SETTLEMENT_MS,
} from './subscriptionManager.js';
import { createSubscriptionRouter } from './routes.js';
import { createRazorpayWebhookRouter } from './webhookRoute.js';
import { createSubscriptionEnforcementMiddleware } from './subscriptionMiddleware.js';

const WEBHOOK_SECRET = 'whsec_test_suite_secret';
const hmac = (payload: string, secret: string) => crypto.createHmac('sha256', secret).update(payload).digest('hex');

/** Configures the webhook secret and returns a raw event body with its valid signature. */
const signedWebhook = (event: unknown) => {
  vi.spyOn(razorpayService, 'getWebhookSecret').mockReturnValue(WEBHOOK_SECRET);
  const raw = JSON.stringify(event);
  return [raw, hmac(raw, WEBHOOK_SECRET)] as const;
};

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const KEY_SECRET = 'rzp_key_secret_test';
const orderSig = (orderId: string, paymentId: string) => hmac(`${orderId}|${paymentId}`, KEY_SECRET);
const subSig = (paymentId: string, subscriptionId: string) => hmac(`${paymentId}|${subscriptionId}`, KEY_SECRET);
/** Uses the real signature verification with a known key secret. */
const withKeySecret = () => vi.spyOn(razorpayService as any, 'keySecret', 'get').mockReturnValue(KEY_SECRET);

const futureDate = (days: number) => new Date(Date.now() + days * 86_400_000);

const plan = (code: string, price: number, billingCycle = 'monthly') => ({
  id: `plan_${code.toLowerCase()}_id`,
  code,
  name: code,
  price,
  billingCycle,
  razorpayPlanId: null,
  isActive: true,
});

const PLANS = {
  STARTER: plan('STARTER', 299),
  BUSINESS: plan('BUSINESS', 1199),
  STARTER_YEARLY: plan('STARTER_YEARLY', 3199, 'yearly'),
  GROWTH_YEARLY: plan('GROWTH_YEARLY', 7999, 'yearly'),
  BUSINESS_YEARLY: plan('BUSINESS_YEARLY', 11999, 'yearly'),
};

/** Mocks a configured Razorpay client. `recurring` controls whether a plan id exists. */
function mockRazorpay(opts: { recurring: boolean; subscriptionId?: string; orderId?: string }) {
  const subscriptionsCreate = vi.fn().mockResolvedValue({ id: opts.subscriptionId ?? 'sub_rzp_1', status: 'created' });
  const ordersCreate = vi.fn().mockResolvedValue({ id: opts.orderId ?? 'order_rzp_1' });
  vi.spyOn(razorpayService, 'getClient').mockReturnValue({
    subscriptions: { create: subscriptionsCreate },
    orders: { create: ordersCreate },
  } as any);
  vi.spyOn(razorpayService, 'getKeyId').mockReturnValue('rzp_test_key');
  vi.spyOn(razorpayService, 'getPlanIdForCode').mockReturnValue(opts.recurring ? 'plan_rzp_configured' : undefined);
  return { subscriptionsCreate, ordersCreate };
}

function checkoutPrisma(planRecord: unknown, currentSub: Record<string, unknown> | null) {
  const checkoutCreate = vi.fn().mockResolvedValue({});
  const subUpsert = vi.fn();
  const subUpdate = vi.fn();
  const prisma = {
    subscriptionPlan: { upsert: vi.fn().mockResolvedValue({}), findUnique: vi.fn().mockResolvedValue(planRecord) },
    company: {
      findUnique: vi.fn().mockResolvedValue({ id: 'comp_1', slug: 'comp-1', name: 'Acme', email: 'acme@test.com' }),
    },
    companySubscription: { findUnique: vi.fn().mockResolvedValue(currentSub), upsert: subUpsert, update: subUpdate },
    subscriptionCheckout: { create: checkoutCreate },
  };
  return { prisma, checkoutCreate, subUpsert, subUpdate };
}

function pendingCheckout(overrides: Record<string, unknown> = {}) {
  return {
    id: 'chk_1',
    companyId: 'comp_1',
    planId: PLANS.STARTER.id,
    plan: PLANS.STARTER,
    razorpaySubscriptionId: null,
    razorpayOrderId: 'order_1',
    isTrialAutopay: false,
    trialEndsAt: null,
    amount: 299,
    status: 'PENDING',
    razorpayPaymentId: null,
    createdAt: new Date(),
    completedAt: null,
    ...overrides,
  };
}

function verifyPrisma(checkout: unknown, currentSub: Record<string, unknown> | null = null) {
  const claim = vi.fn().mockResolvedValue({ count: 1 });
  const subUpsert = vi.fn().mockImplementation((args: any) => Promise.resolve({ id: 'sub_db_1', status: args.update.status }));
  const paymentUpsert = vi.fn().mockResolvedValue({});
  const companyUpdate = vi.fn().mockResolvedValue({});
  const auditCreate = vi.fn().mockResolvedValue({});
  const tx = {
    subscriptionCheckout: { updateMany: claim },
    companySubscription: { findUnique: vi.fn().mockResolvedValue(currentSub), upsert: subUpsert },
    paymentHistory: { upsert: paymentUpsert },
    company: { update: companyUpdate },
    subscriptionAuditLog: { create: auditCreate },
  };
  const transaction = vi.fn().mockImplementation(async (callback: (t: typeof tx) => unknown) => callback(tx));
  const prisma = {
    subscriptionCheckout: { findUnique: vi.fn().mockResolvedValue(checkout) },
    companySubscription: { findUnique: vi.fn().mockResolvedValue(currentSub) },
    paymentHistory: { create: vi.fn().mockResolvedValue({}) },
    $transaction: transaction,
  };
  return { prisma, claim, subUpsert, paymentUpsert, companyUpdate, auditCreate, transaction };
}

/** Subscription router with a company-admin session for comp_1. */
function routerApp(prisma: unknown) {
  const auth = (req: any, _res: unknown, next: () => void) => {
    req.auth = { id: 'user_admin_1', companyId: 'comp_1', role: 'COMPANY_ADMIN', permissions: [] };
    next();
  };
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createSubscriptionRouter(prisma as any, auth as any));
  return app;
}

describe('OrbitHR Razorpay Subscription Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Spies on razorpayService (secrets, client, signature checks) must not leak between
  // tests: a leaked "signature valid" stub would mask a real verification failure.
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  describe('1. Subscription Plans & Pricing Integrity', () => {
    it('defines the three exact plans with exact monthly prices and yearly plans with 20% discount', () => {
      expect(OFFICIAL_PLANS.STARTER.monthlyPrice).toBe(299);
      expect(OFFICIAL_PLANS.STARTER.name).toBe('Starter');

      expect(OFFICIAL_PLANS.GROWTH.monthlyPrice).toBe(799);
      expect(OFFICIAL_PLANS.GROWTH.name).toBe('Growth');

      expect(OFFICIAL_PLANS.BUSINESS.monthlyPrice).toBe(1199);
      expect(OFFICIAL_PLANS.BUSINESS.name).toBe('Business');

      // Yearly Plans with 20% limited time offer
      expect(OFFICIAL_PLANS.STARTER_YEARLY.yearlyPrice).toBe(3199);
      expect(OFFICIAL_PLANS.STARTER_YEARLY.originalPrice).toBe(3999);
      expect(OFFICIAL_PLANS.STARTER_YEARLY.discountPercent).toBe(20);

      expect(OFFICIAL_PLANS.GROWTH_YEARLY.yearlyPrice).toBe(7999);
      expect(OFFICIAL_PLANS.GROWTH_YEARLY.originalPrice).toBe(9999);
      expect(OFFICIAL_PLANS.GROWTH_YEARLY.discountPercent).toBe(20);

      expect(OFFICIAL_PLANS.BUSINESS_YEARLY.yearlyPrice).toBe(11999);
      expect(OFFICIAL_PLANS.BUSINESS_YEARLY.originalPrice).toBe(14999);
      expect(OFFICIAL_PLANS.BUSINESS_YEARLY.discountPercent).toBe(20);
    });

    it('upserts all 6 plans (monthly and yearly) in database during initialization', async () => {
      const upsertMock = vi.fn().mockResolvedValue({});
      const mockPrisma = {
        subscriptionPlan: {
          upsert: upsertMock,
        },
      };

      await ensureDefaultPlans(mockPrisma as any);
      expect(upsertMock).toHaveBeenCalledTimes(6);
      expect(upsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { code: 'STARTER' },
          create: expect.objectContaining({ price: 299, currency: 'INR', billingCycle: 'monthly' }),
        })
      );
      expect(upsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { code: 'STARTER_YEARLY' },
          create: expect.objectContaining({ price: 3199, currency: 'INR', billingCycle: 'yearly' }),
        })
      );
      expect(upsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { code: 'GROWTH_YEARLY' },
          create: expect.objectContaining({ price: 7999, currency: 'INR', billingCycle: 'yearly' }),
        })
      );
      expect(upsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { code: 'BUSINESS_YEARLY' },
          create: expect.objectContaining({ price: 11999, currency: 'INR', billingCycle: 'yearly' }),
        })
      );
    });

    it('rejects invalid plan selection during checkout', async () => {
      const mockPrisma = {
        subscriptionPlan: {
          findUnique: vi.fn().mockResolvedValue(null),
          upsert: vi.fn().mockResolvedValue({}),
        },
        company: {
          findUnique: vi.fn().mockResolvedValue({ id: 'comp-1', name: 'Test Corp' }),
        },
      };

      await expect(
        initializeSubscriptionCheckout(mockPrisma as any, 'comp-1', 'INVALID_TIER')
      ).rejects.toThrow('Invalid or inactive subscription plan');
    });
  });

  describe('2. Cryptographic Signature Verification', () => {
    it('verifies valid HMAC-SHA256 subscription payment signature', () => {
      const secret = 'test_secret_key_12345';
      const paymentId = 'pay_001';
      const subscriptionId = 'sub_001';
      const payload = `${paymentId}|${subscriptionId}`;
      const validSig = crypto.createHmac('sha256', secret).update(payload).digest('hex');

      // Inject secret for test
      vi.spyOn(razorpayService as any, 'keySecret', 'get').mockReturnValue(secret);

      const isValid = razorpayService.verifySubscriptionPaymentSignature(
        paymentId,
        subscriptionId,
        validSig
      );
      expect(isValid).toBe(true);

      const isInvalid = razorpayService.verifySubscriptionPaymentSignature(
        paymentId,
        subscriptionId,
        'forged_tampered_signature'
      );
      expect(isInvalid).toBe(false);
    });

    it('verifies valid webhook HMAC signature with raw request body', () => {
      const secret = 'webhook_secret_xyz';
      const rawBody = JSON.stringify({ event: 'subscription.activated', id: 'evt_001' });
      const validSig = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

      const isValid = razorpayService.verifyWebhookSignature(rawBody, validSig, secret);
      expect(isValid).toBe(true);

      const isInvalid = razorpayService.verifyWebhookSignature(rawBody, 'bad_sig', secret);
      expect(isInvalid).toBe(false);
    });

    it('rejects verification if payment ID or signature is missing', async () => {
      const mockPrisma = {} as any;
      await expect(
        verifyAndActivateSubscription(mockPrisma, 'comp-1', {
          razorpay_payment_id: '',
          razorpay_signature: '',
        })
      ).rejects.toThrow('Payment ID and cryptographic signature are required');
    });
  });

  describe('3. Webhooks & Idempotent Event Processing', () => {
    it('idempotently handles duplicate webhook events without re-processing', async () => {
      const mockPrisma = {
        razorpayWebhookEvent: {
          findUnique: vi.fn().mockResolvedValue({ id: 'evt_record_1', status: 'PROCESSED' }),
        },
      };

      const [raw, sig] = signedWebhook({ id: 'evt_dup_1', event: 'subscription.charged' });
      const res = await processRazorpayWebhook(mockPrisma as any, raw, sig);
      expect(res.status).toBe('ALREADY_PROCESSED');
    });

    it('processes subscription.activated and updates subscription to ACTIVE', async () => {
      const updateManyMock = vi.fn().mockResolvedValue({ count: 1 });
      const createAuditMock = vi.fn().mockResolvedValue({});
      const createEventMock = vi.fn().mockResolvedValue({});
      const updateEventMock = vi.fn().mockResolvedValue({});

      const mockPrisma = {
        razorpayWebhookEvent: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: createEventMock,
          update: updateEventMock,
        },
        companySubscription: {
          updateMany: updateManyMock,
          findUnique: vi.fn().mockResolvedValue(null),
        },
        subscriptionAuditLog: {
          create: createAuditMock,
        },
      };

      const eventPayload = {
        id: 'evt_act_1',
        event: 'subscription.activated',
        payload: {
          subscription: {
            entity: {
              id: 'sub_123',
              current_start: 1700000000,
              current_end: 1702592000,
              notes: { companyId: 'comp-123' },
            },
          },
        },
      };

      const [raw, sig] = signedWebhook(eventPayload);
      const res = await processRazorpayWebhook(mockPrisma as any, raw, sig);
      expect(res.status).toBe('PROCESSED');
      expect(updateManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { companyId: 'comp-123' },
          data: expect.objectContaining({ status: 'ACTIVE' }),
        })
      );
      expect(createAuditMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            companyId: 'comp-123',
            action: 'WEBHOOK_SUBSCRIPTION_ACTIVATED',
            newStatus: 'ACTIVE',
          }),
        })
      );
    });

    it('processes subscription.charged and prevents duplicate payment history entries', async () => {
      const updateSubMock = vi.fn().mockResolvedValue({});
      const upsertPaymentMock = vi.fn().mockResolvedValue({});

      const mockPrisma = {
        razorpayWebhookEvent: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({}),
          update: vi.fn().mockResolvedValue({}),
        },
        companySubscription: {
          findUnique: vi.fn().mockResolvedValue({ id: 'sub_rec_1', companyId: 'comp-123' }),
          update: updateSubMock,
        },
        paymentHistory: {
          upsert: upsertPaymentMock,
        },
        subscriptionAuditLog: {
          create: vi.fn().mockResolvedValue({}),
        },
      };

      const eventPayload = {
        id: 'evt_charged_1',
        event: 'subscription.charged',
        payload: {
          subscription: {
            entity: {
              id: 'sub_123',
              notes: { companyId: 'comp-123' },
            },
          },
          payment: {
            entity: {
              id: 'pay_123',
              amount: 79900,
              currency: 'INR',
              method: 'card',
            },
          },
        },
      };

      const [raw, sig] = signedWebhook(eventPayload);
      const res = await processRazorpayWebhook(mockPrisma as any, raw, sig);
      expect(res.status).toBe('PROCESSED');
      expect(upsertPaymentMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { razorpayPaymentId: 'pay_123' },
          create: expect.objectContaining({
            amount: 799,
            status: 'SUCCESS',
          }),
        })
      );
    });

    it('processes payment.failed and marks company subscription PAST_DUE with grace period', async () => {
      const upsertPaymentMock = vi.fn().mockResolvedValue({});
      const updateSubMock = vi.fn().mockResolvedValue({});

      const mockPrisma = {
        razorpayWebhookEvent: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({}),
          update: vi.fn().mockResolvedValue({}),
        },
        companySubscription: {
          findUnique: vi.fn().mockResolvedValue({ id: 'sub-1', status: 'ACTIVE', companyId: 'comp-123' }),
          update: updateSubMock,
        },
        paymentHistory: {
          upsert: upsertPaymentMock,
        },
        subscriptionAuditLog: {
          create: vi.fn().mockResolvedValue({}),
        },
      };

      const eventPayload = {
        id: 'evt_fail_1',
        event: 'payment.failed',
        payload: {
          payment: {
            entity: {
              id: 'pay_failed_1',
              amount: 79900,
              error_description: 'Card declined by issuing bank',
              notes: { companyId: 'comp-123' },
            },
          },
        },
      };

      const [raw, sig] = signedWebhook(eventPayload);
      const res = await processRazorpayWebhook(mockPrisma as any, raw, sig);
      expect(res.status).toBe('PROCESSED');
      expect(upsertPaymentMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { razorpayPaymentId: 'pay_failed_1' },
          create: expect.objectContaining({ status: 'FAILED' }),
        })
      );
      expect(updateSubMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'sub-1' },
          data: expect.objectContaining({ status: 'PAST_DUE' }),
        })
      );
    });
  });

  describe('4. Subscription Access Control Middleware', () => {
    const buildApp = (statusMock: any) => {
      const app = express();
      app.use(express.json());

      const authMiddleware = (req: any, _res: any, next: any) => {
        req.auth = {
          id: 'user-1',
          companyId: 'comp-tenant-a',
          role: req.headers['x-test-role'] || 'EMPLOYEE',
          permissions: [],
        };
        next();
      };

      const mockPrisma = {
        subscriptionPlan: {
          upsert: vi.fn().mockResolvedValue({}),
          findUnique: vi.fn().mockResolvedValue({ code: 'GROWTH', name: 'Growth', price: 799, features: [] }),
        },
        companySubscription: {
          findUnique: vi.fn().mockResolvedValue(statusMock),
          create: vi.fn().mockResolvedValue(statusMock),
          update: vi.fn().mockResolvedValue(statusMock),
        },
        subscriptionAuditLog: {
          create: vi.fn().mockResolvedValue({}),
        },
      };

      app.use(authMiddleware);
      app.use(createSubscriptionEnforcementMiddleware(mockPrisma as any));

      // Protected employee route
      app.get('/api/v1/attendance', (_req, res) => res.json({ ok: true }));

      // Exempt billing route
      app.get('/api/v1/subscription/status', (_req, res) => res.json({ ok: true, billing: true }));

      return app;
    };

    it('allows access when company subscription is ACTIVE', async () => {
      const now = new Date();
      const app = buildApp({
        id: 'sub-1',
        companyId: 'comp-tenant-a',
        status: 'ACTIVE',
        currentPeriodStart: now,
        currentPeriodEnd: new Date(now.getTime() + 15 * 86_400_000),
        plan: { code: 'GROWTH', name: 'Growth', price: 799, features: [] },
      });

      const res = await request(app).get('/api/v1/attendance');
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
    });

    it('allows access during valid 14-day TRIAL', async () => {
      const now = new Date();
      const app = buildApp({
        id: 'sub-1',
        companyId: 'comp-tenant-a',
        status: 'TRIAL',
        currentPeriodStart: now,
        currentPeriodEnd: new Date(now.getTime() + 10 * 86_400_000),
        trialEndsAt: new Date(now.getTime() + 10 * 86_400_000),
        plan: { code: 'GROWTH', name: 'Growth', price: 799, features: [] },
      });

      const res = await request(app).get('/api/v1/attendance');
      expect(res.status).toBe(200);
    });

    it('blocks access with HTTP 402 SUBSCRIPTION_REQUIRED when subscription is EXPIRED', async () => {
      const now = new Date();
      const app = buildApp({
        id: 'sub-1',
        companyId: 'comp-tenant-a',
        status: 'EXPIRED',
        trialEndsAt: new Date(now.getTime() - 2 * 86_400_000),
        plan: { code: 'GROWTH', name: 'Growth', price: 799, features: [] },
      });

      const res = await request(app).get('/api/v1/attendance');
      expect(res.status).toBe(402);
      expect(res.body.error.code).toBe('SUBSCRIPTION_REQUIRED');
      expect(res.body.error.status).toBe('EXPIRED');
    });

    it('allows access to billing endpoints even when subscription is EXPIRED', async () => {
      const now = new Date();
      const app = buildApp({
        id: 'sub-1',
        companyId: 'comp-tenant-a',
        status: 'EXPIRED',
        trialEndsAt: new Date(now.getTime() - 2 * 86_400_000),
        plan: { code: 'GROWTH', name: 'Growth', price: 799, features: [] },
      });

      // Billing endpoint is exempt
      const res = await request(app).get('/api/v1/subscription/status');
      expect(res.status).toBe(200);
      expect(res.body.billing).toBe(true);
    });

    it('allows Super Admin to bypass subscription block', async () => {
      const now = new Date();
      const app = buildApp({
        id: 'sub-1',
        companyId: 'comp-tenant-a',
        status: 'EXPIRED',
        plan: { code: 'GROWTH', name: 'Growth', price: 799, features: [] },
      });

      const res = await request(app)
        .get('/api/v1/attendance')
        .set('x-test-role', 'SUPER_ADMIN');
      expect(res.status).toBe(200);
    });
  });

  describe('5. Super Admin Overrides & Audit Trail', () => {
    it('allows Super Admin to manually override subscription without forging payments', async () => {
      const upsertSubMock = vi.fn().mockResolvedValue({ id: 'sub-1', status: 'ACTIVE' });
      const updateCompMock = vi.fn().mockResolvedValue({});
      const auditMock = vi.fn().mockResolvedValue({});

      const mockPrisma = {
        subscriptionPlan: {
          upsert: vi.fn().mockResolvedValue({}),
          findUnique: vi.fn().mockResolvedValue({ id: 'plan-biz', code: 'BUSINESS', name: 'Business' }),
        },
        companySubscription: {
          findUnique: vi.fn().mockResolvedValue({ id: 'sub-1', status: 'EXPIRED' }),
          upsert: upsertSubMock,
        },
        company: {
          update: updateCompMock,
        },
        subscriptionAuditLog: {
          create: auditMock,
        },
      };

      const result = await superAdminOverrideSubscription(mockPrisma as any, 'comp-tenant-b', {
        status: 'ACTIVE',
        planCode: 'BUSINESS',
        reason: 'Granted pilot access for 60 days.',
        adminUserId: 'admin-super-1',
        extendDays: 60,
      });

      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('ACTIVE');
      expect(upsertSubMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { companyId: 'comp-tenant-b' },
          create: expect.objectContaining({ status: 'ACTIVE' }),
        })
      );
      expect(updateCompMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'comp-tenant-b' },
          data: { plan: 'BUSINESS' },
        })
      );
      expect(auditMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            companyId: 'comp-tenant-b',
            action: 'SUPER_ADMIN_MANUAL_OVERRIDE',
            newStatus: 'ACTIVE',
            changedById: 'admin-super-1',
          }),
        })
      );
    });
  });

  describe('6. Webhook HTTP Endpoint & Verification', () => {
    it('responds 400 when x-razorpay-signature is invalid', async () => {
      const app = express();
      app.use(express.json({ verify: (req: any, _res, buf) => { req.rawBody = buf; } }));

      // Mock webhook secret
      vi.spyOn(razorpayService as any, 'webhookSecret', 'get').mockReturnValue('real_secret_123');

      const mockPrisma = {
        razorpayWebhookEvent: {
          findUnique: vi.fn().mockResolvedValue(null),
        },
      };

      app.use('/api', createRazorpayWebhookRouter(mockPrisma as any));

      const res = await request(app)
        .post('/api/webhooks/razorpay')
        .set('x-razorpay-signature', 'forged_signature_xyz')
        .send({ event: 'payment.failed' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Invalid Razorpay webhook signature');
    });

    it('responds 200 when webhook signature is valid', async () => {
      const secret = 'valid_secret_777';
      vi.spyOn(razorpayService as any, 'webhookSecret', 'get').mockReturnValue(secret);

      const payload = {
        id: 'evt_valid_999',
        event: 'subscription.completed',
        payload: {
          subscription: {
            entity: { id: 'sub_999', notes: { companyId: 'comp-999' } },
          },
        },
      };
      const rawBody = JSON.stringify(payload);
      const signature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

      const mockPrisma = {
        razorpayWebhookEvent: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({}),
          update: vi.fn().mockResolvedValue({}),
        },
        companySubscription: {
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          findUnique: vi.fn().mockResolvedValue(null),
        },
      };

      const app = express();
      app.use(express.json({ verify: (req: any, _res, buf) => { req.rawBody = buf; } }));
      app.use('/api', createRazorpayWebhookRouter(mockPrisma as any));

      const res = await request(app)
        .post('/api/webhooks/razorpay')
        .set('x-razorpay-signature', signature)
        .send(payload);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
    });

    // Real Razorpay webhooks carry no id in the body; the id arrives in x-razorpay-event-id.
    // Production rejected every webhook with "missing eventId" until this was handled.
    const razorpayShapedEvent = (event: string) => ({
      entity: 'event',
      account_id: 'acc_test_1',
      event,
      contains: ['order'],
      payload: { order: { entity: { id: 'order_real_1', status: 'paid' } } },
      created_at: 1765000000,
    });
    const webhookApp = (mockPrisma: unknown) => {
      const app = express();
      app.use(express.json({ verify: (req: any, _res, buf) => { req.rawBody = buf; } }));
      app.use('/api', createRazorpayWebhookRouter(mockPrisma as any));
      return app;
    };

    it('processes a Razorpay-shaped webhook using the x-razorpay-event-id header as the event id', async () => {
      const [raw, sig] = signedWebhook(razorpayShapedEvent('order.paid'));
      const create = vi.fn().mockResolvedValue({});
      const update = vi.fn().mockResolvedValue({});
      const findUnique = vi.fn().mockResolvedValue(null);

      const res = await request(webhookApp({ razorpayWebhookEvent: { findUnique, create, update } }))
        .post('/api/webhooks/razorpay')
        .set('content-type', 'application/json')
        .set('x-razorpay-signature', sig)
        .set('x-razorpay-event-id', 'evt_header_1')
        .send(raw);

      expect(res.status).toBe(200);
      expect(res.body.result).toEqual({ status: 'PROCESSED', eventType: 'order.paid' });
      expect(findUnique).toHaveBeenCalledWith({ where: { eventId: 'evt_header_1' } });
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ eventId: 'evt_header_1' }) }));
    });

    it('deduplicates a retried Razorpay webhook by its header event id', async () => {
      const [raw, sig] = signedWebhook(razorpayShapedEvent('subscription.charged'));
      const create = vi.fn();
      const findUnique = vi.fn().mockResolvedValue({ id: 'rec_1', status: 'PROCESSED' });

      const res = await request(webhookApp({ razorpayWebhookEvent: { findUnique, create } }))
        .post('/api/webhooks/razorpay')
        .set('content-type', 'application/json')
        .set('x-razorpay-signature', sig)
        .set('x-razorpay-event-id', 'evt_header_retry')
        .send(raw);

      expect(res.status).toBe(200);
      expect(res.body.result.status).toBe('ALREADY_PROCESSED');
      expect(findUnique).toHaveBeenCalledWith({ where: { eventId: 'evt_header_retry' } });
      expect(create).not.toHaveBeenCalled();
    });

    it('falls back to a stable hash of the signed body when no event id is present anywhere', async () => {
      const [raw, sig] = signedWebhook(razorpayShapedEvent('order.paid'));
      const ids: string[] = [];
      for (let i = 0; i < 2; i += 1) {
        const create = vi.fn().mockResolvedValue({});
        const mockPrisma = { razorpayWebhookEvent: { findUnique: vi.fn().mockResolvedValue(null), create, update: vi.fn().mockResolvedValue({}) } };
        const res = await processRazorpayWebhook(mockPrisma as any, raw, sig);
        expect(res.status).toBe('PROCESSED');
        ids.push(create.mock.calls[0][0].data.eventId);
      }
      expect(ids[0]).toMatch(/^body_sha256:[0-9a-f]{64}$/);
      expect(ids[1]).toBe(ids[0]);
    });
  });

  describe('7. Subscription Routes & Public Plans Endpoint', () => {
    it('serves subscription plans without requiring an Authorization header', async () => {
      const mockPrisma = {
        subscriptionPlan: {
          upsert: vi.fn().mockResolvedValue({}),
          findMany: vi.fn().mockResolvedValue([
            { id: 'p1', code: 'STARTER', name: 'Starter', price: 299, currency: 'INR', billingCycle: 'MONTHLY', features: ['Core HRMS'], isActive: true },
            { id: 'p2', code: 'GROWTH', name: 'Growth', price: 799, currency: 'INR', billingCycle: 'MONTHLY', features: ['Core HRMS'], isActive: true },
            { id: 'p3', code: 'BUSINESS', name: 'Business', price: 1199, currency: 'INR', billingCycle: 'MONTHLY', features: ['Core HRMS'], isActive: true },
          ]),
        },
      };

      const dummyAuth = vi.fn((req, _res, next) => next());
      const app = express();
      app.use('/api/v1', createSubscriptionRouter(mockPrisma as any, dummyAuth));

      const res = await request(app).get('/api/v1/subscription/plans');
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(3);
      expect(res.body.data[0].price).toBe(299);
      expect(res.body.data[1].price).toBe(799);
      expect(res.body.data[2].price).toBe(1199);
    });
  });

  describe('8. Registration & 14-Day Trial Autopay Lifecycle', () => {
    it('initializes trial subscription matching company registered plan (e.g. STARTER), not default GROWTH', async () => {
      const createSubMock = vi.fn().mockImplementation((args) => Promise.resolve({
        id: 'sub_trial_starter',
        companyId: args.data.companyId,
        planId: args.data.planId,
        status: args.data.status,
        trialEndsAt: args.data.trialEndsAt,
        plan: { code: 'STARTER', name: 'Starter', price: 299, description: 'Starter plan', features: [] },
      }));

      const mockPrisma = {
        subscriptionPlan: {
          upsert: vi.fn().mockResolvedValue({}),
          findUnique: vi.fn().mockImplementation((args) => {
            if (args.where.code === 'STARTER') {
              return Promise.resolve({ id: 'plan_starter_id', code: 'STARTER', name: 'Starter', price: 299, features: [] });
            }
            return Promise.resolve(null);
          }),
        },
        company: {
          findUnique: vi.fn().mockResolvedValue({ id: 'comp_starter_1', plan: 'STARTER' }),
        },
        companySubscription: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: createSubMock,
        },
        subscriptionAuditLog: {
          create: vi.fn().mockResolvedValue({}),
        },
      };

      const status = await getCompanySubscription(mockPrisma as any, 'comp_starter_1');
      expect(status.status).toBe('TRIAL');
      expect(status.plan.code).toBe('STARTER');
      expect(status.plan.monthlyPrice).toBe(299);
      expect(createSubMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            planId: 'plan_starter_id',
            status: 'TRIAL',
          }),
        })
      );
    });

    it('creates the autopay subscription starting at the existing trial end, without touching the live subscription', async () => {
      const trialEndsAt = futureDate(9);
      const { subscriptionsCreate } = mockRazorpay({ recurring: true, subscriptionId: 'sub_rzp_autopay_1' });
      const { prisma, checkoutCreate, subUpsert, subUpdate } = checkoutPrisma(PLANS.STARTER, {
        status: 'TRIAL',
        trialEndsAt,
      });

      const checkout = await initializeSubscriptionCheckout(prisma as any, 'comp_1', 'STARTER', { withTrial: true });

      expect(checkout.isTrialAutopay).toBe(true);
      expect(checkout.subscriptionId).toBe('sub_rzp_autopay_1');
      expect(checkout.trialEndsAt).toBe(trialEndsAt.toISOString());
      expect(checkout.trialDays).toBe(9);
      expect(subscriptionsCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          start_at: Math.floor(trialEndsAt.getTime() / 1000),
          notes: expect.objectContaining({
            companyId: 'comp_1',
            planCode: 'STARTER',
            isTrialAutopay: 'true',
            trialEndsAt: trialEndsAt.toISOString(),
          }),
        })
      );
      expect(checkoutCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          companyId: 'comp_1',
          planId: PLANS.STARTER.id,
          razorpaySubscriptionId: 'sub_rzp_autopay_1',
          razorpayOrderId: null,
          isTrialAutopay: true,
          trialEndsAt,
          amount: 299,
        }),
      });
      expect(subUpsert).not.toHaveBeenCalled();
      expect(subUpdate).not.toHaveBeenCalled();
    });

    it('verifies the mandate signature and keeps the trial until the recorded trial end', async () => {
      withKeySecret();
      const trialEndsAt = futureDate(9);
      const checkout = pendingCheckout({
        razorpaySubscriptionId: 'sub_rzp_autopay_1',
        razorpayOrderId: null,
        isTrialAutopay: true,
        trialEndsAt,
      });
      const m = verifyPrisma(checkout, { status: 'TRIAL' });

      const res = await verifyAndActivateSubscription(m.prisma as any, 'comp_1', {
        razorpay_payment_id: 'pay_auth_mandate_1',
        razorpay_subscription_id: 'sub_rzp_autopay_1',
        razorpay_signature: subSig('pay_auth_mandate_1', 'sub_rzp_autopay_1'),
      });

      expect(res.success).toBe(true);
      expect(res.status).toBe('TRIAL');
      expect(m.claim).toHaveBeenCalledWith({
        where: { id: 'chk_1', status: 'PENDING' },
        data: expect.objectContaining({ status: 'COMPLETED', razorpayPaymentId: 'pay_auth_mandate_1' }),
      });
      const upsertArgs = m.subUpsert.mock.calls[0][0];
      expect(upsertArgs.update).toMatchObject({
        status: 'TRIAL',
        planId: PLANS.STARTER.id,
        trialEndsAt,
        currentPeriodEnd: trialEndsAt,
        razorpaySubscriptionId: 'sub_rzp_autopay_1',
      });
      expect(m.paymentUpsert).toHaveBeenCalledWith(
        expect.objectContaining({ create: expect.objectContaining({ amount: 0, status: 'SUCCESS' }) })
      );
      expect(m.companyUpdate).toHaveBeenCalledWith({ where: { id: 'comp_1' }, data: { plan: 'STARTER' } });
      expect(m.auditCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'TRIAL_AUTOPAY_ACTIVATED', newStatus: 'TRIAL', previousStatus: 'TRIAL' }),
        })
      );
    });

    it('processes subscription.authenticated webhook when customer completes UPI Autopay mandate', async () => {
      const updateSubMock = vi.fn().mockResolvedValue({});
      const createAuditMock = vi.fn().mockResolvedValue({});

      const mockPrisma = {
        razorpayWebhookEvent: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({}),
          update: vi.fn().mockResolvedValue({}),
        },
        companySubscription: {
          updateMany: updateSubMock,
        },
        subscriptionAuditLog: {
          create: createAuditMock,
        },
      };

      const [raw, sig] = signedWebhook({
        id: 'evt_auth_1',
        event: 'subscription.authenticated',
        payload: {
          subscription: {
            entity: {
              id: 'sub_rzp_autopay_1',
              start_at: 1794745059,
              notes: { companyId: 'comp_auth_1', isTrialAutopay: 'true' },
            },
          },
        },
      });

      const res = await processRazorpayWebhook(mockPrisma as any, raw, sig);

      expect(res.status).toBe('PROCESSED');
      expect(updateSubMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { companyId: 'comp_auth_1', status: { not: 'ACTIVE' } },
          data: expect.objectContaining({ status: 'TRIAL', trialEndsAt: new Date(1794745059 * 1000) }),
        })
      );
      expect(createAuditMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'WEBHOOK_MANDATE_AUTHENTICATED',
            newStatus: 'TRIAL',
          }),
        })
      );
    });

    describe('subscription.authenticated for a Pay now subscription', () => {
      const authPrisma = () => {
        const updateMany = vi.fn().mockResolvedValue({ count: 1 });
        const auditCreate = vi.fn().mockResolvedValue({});
        const prisma = {
          razorpayWebhookEvent: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockResolvedValue({}),
            update: vi.fn().mockResolvedValue({}),
          },
          companySubscription: { updateMany },
          subscriptionAuditLog: { create: auditCreate },
        };
        return { prisma, updateMany, auditCreate };
      };
      const authEvent = (id: string, entity: Record<string, unknown>) =>
        signedWebhook({ id, event: 'subscription.authenticated', payload: { subscription: { entity } } });

      it('leaves status and period alone when the subscription is not a trial', async () => {
        const m = authPrisma();
        // Arrives after verify (and possibly after charged) already made the workspace ACTIVE.
        const [raw, sig] = authEvent('evt_paynow_auth', {
          id: 'sub_paynow_1',
          start_at: Math.floor(Date.now() / 1000),
          notes: { companyId: 'comp_paynow', isTrialAutopay: 'false' },
        });

        const res = await processRazorpayWebhook(m.prisma as any, raw, sig);

        expect(res.status).toBe('PROCESSED');
        expect(m.updateMany).not.toHaveBeenCalled();
        expect(m.auditCreate).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ action: 'WEBHOOK_MANDATE_AUTHENTICATED', newStatus: 'UNCHANGED' }),
          })
        );
      });

      it('treats a subscription without the trial flag as a trial only when billing starts in the future', async () => {
        const past = authPrisma();
        const [rawPast, sigPast] = authEvent('evt_legacy_now', {
          id: 'sub_legacy_now',
          start_at: Math.floor(Date.now() / 1000) - 60,
          notes: { companyId: 'comp_legacy' },
        });
        await processRazorpayWebhook(past.prisma as any, rawPast, sigPast);
        expect(past.updateMany).not.toHaveBeenCalled();

        const future = authPrisma();
        const startAt = Math.floor(futureDate(10).getTime() / 1000);
        const [rawFuture, sigFuture] = authEvent('evt_legacy_future', {
          id: 'sub_legacy_future',
          start_at: startAt,
          notes: { companyId: 'comp_legacy' },
        });
        await processRazorpayWebhook(future.prisma as any, rawFuture, sigFuture);
        expect(future.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { companyId: 'comp_legacy', status: { not: 'ACTIVE' } },
            data: expect.objectContaining({ status: 'TRIAL', trialEndsAt: new Date(startAt * 1000) }),
          })
        );
      });
    });
  });

  describe('9. Yearly Subscription Plans & 365-Day Activation', () => {
    it('verifies payment and activates STARTER_YEARLY with 365-day expiry and ₹3,199 price', async () => {
      withKeySecret();
      const m = verifyPrisma(
        pendingCheckout({ razorpayOrderId: 'order_yearly_456', plan: PLANS.STARTER_YEARLY, planId: PLANS.STARTER_YEARLY.id, amount: 3199 })
      );

      const res = await verifyAndActivateSubscription(m.prisma as any, 'comp_1', {
        razorpay_payment_id: 'pay_yearly_123',
        razorpay_order_id: 'order_yearly_456',
        razorpay_signature: orderSig('order_yearly_456', 'pay_yearly_123'),
      });

      expect(res.success).toBe(true);
      expect(res.status).toBe('ACTIVE');

      const upsertArgs = m.subUpsert.mock.calls[0][0];
      expect(upsertArgs.create).toMatchObject({ status: 'ACTIVE', planId: PLANS.STARTER_YEARLY.id });
      const daysDiff = ((upsertArgs.create.currentPeriodEnd as Date).getTime() - Date.now()) / 86_400_000;
      expect(daysDiff).toBeGreaterThanOrEqual(364);
      expect(daysDiff).toBeLessThanOrEqual(366);

      expect(m.paymentUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { razorpayPaymentId: 'pay_yearly_123' },
          create: expect.objectContaining({ amount: 3199, status: 'SUCCESS' }),
        })
      );
      expect(m.companyUpdate).toHaveBeenCalledWith({ where: { id: 'comp_1' }, data: { plan: 'STARTER' } });
    });

    it('maps GROWTH_YEARLY and BUSINESS_YEARLY to their correct base PlanTiers upon activation', async () => {
      withKeySecret();
      for (const [plan, tier] of [
        [PLANS.GROWTH_YEARLY, 'GROWTH'],
        [PLANS.BUSINESS_YEARLY, 'BUSINESS'],
      ] as const) {
        const orderId = `order_${plan.code}`;
        const paymentId = `pay_${plan.code}`;
        const m = verifyPrisma(pendingCheckout({ razorpayOrderId: orderId, plan, planId: plan.id, amount: plan.price }));
        await verifyAndActivateSubscription(m.prisma as any, 'comp_1', {
          razorpay_payment_id: paymentId,
          razorpay_order_id: orderId,
          razorpay_signature: orderSig(orderId, paymentId),
        });
        expect(m.companyUpdate).toHaveBeenCalledWith({ where: { id: 'comp_1' }, data: { plan: tier } });
      }
    });
  });

  describe('10. Billing integrity: payment bypass regressions', () => {
    describe('checkout', () => {
      it('does not change the live plan when a checkout is started and abandoned', async () => {
        mockRazorpay({ recurring: false, orderId: 'order_business_1' });
        const { prisma, checkoutCreate, subUpsert, subUpdate } = checkoutPrisma(PLANS.BUSINESS, {
          status: 'ACTIVE',
          planId: PLANS.STARTER.id,
        });

        const checkout = await initializeSubscriptionCheckout(prisma as any, 'comp_1', 'BUSINESS');

        expect(checkout.orderId).toBe('order_business_1');
        expect(subUpsert).not.toHaveBeenCalled();
        expect(subUpdate).not.toHaveBeenCalled();
        expect(checkoutCreate).toHaveBeenCalledWith({
          data: expect.objectContaining({
            planId: PLANS.BUSINESS.id,
            razorpayOrderId: 'order_business_1',
            isTrialAutopay: false,
            trialEndsAt: null,
            amount: 1199,
          }),
        });
      });

      it('ignores a client-supplied trialDays and keeps the existing trial end', async () => {
        const trialEndsAt = futureDate(3);
        const { subscriptionsCreate } = mockRazorpay({ recurring: true });
        const { prisma, checkoutCreate } = checkoutPrisma(PLANS.STARTER, { status: 'TRIAL', trialEndsAt });
        const app = routerApp(prisma);

        const res = await request(app)
          .post('/api/v1/subscription/checkout')
          .send({ planCode: 'STARTER', withTrial: true, trialDays: 36500 });

        expect(res.status).toBe(200);
        expect(subscriptionsCreate).toHaveBeenCalledWith(
          expect.objectContaining({ start_at: Math.floor(trialEndsAt.getTime() / 1000) })
        );
        expect(checkoutCreate.mock.calls[0][0].data.trialEndsAt).toEqual(trialEndsAt);
        expect(res.body.data.trialEndsAt).toBe(trialEndsAt.toISOString());
      });

      it.each([
        ['an expired trial', { status: 'EXPIRED', trialEndsAt: futureDate(-1) }],
        ['a trial past its end date', { status: 'TRIAL', trialEndsAt: futureDate(-1) }],
        ['a paying company', { status: 'ACTIVE', trialEndsAt: null }],
      ])('refuses a trial checkout for %s', async (_label, current) => {
        const { subscriptionsCreate } = mockRazorpay({ recurring: true });
        const { prisma, checkoutCreate } = checkoutPrisma(PLANS.STARTER, current);

        await expect(
          initializeSubscriptionCheckout(prisma as any, 'comp_1', 'STARTER', { withTrial: true })
        ).rejects.toMatchObject({ status: 409, code: 'TRIAL_NOT_AVAILABLE' });
        expect(subscriptionsCreate).not.toHaveBeenCalled();
        expect(checkoutCreate).not.toHaveBeenCalled();
      });

      it('gives a company with no subscription exactly TRIAL_PERIOD_DAYS', async () => {
        mockRazorpay({ recurring: true });
        const { prisma, checkoutCreate } = checkoutPrisma(PLANS.STARTER, null);

        await initializeSubscriptionCheckout(prisma as any, 'comp_1', 'STARTER', { withTrial: true });

        const trialEndsAt = checkoutCreate.mock.calls[0][0].data.trialEndsAt as Date;
        const days = (trialEndsAt.getTime() - Date.now()) / 86_400_000;
        expect(days).toBeGreaterThan(TRIAL_PERIOD_DAYS - 0.01);
        expect(days).toBeLessThanOrEqual(TRIAL_PERIOD_DAYS);
      });

      it('fails closed when Razorpay is not configured', async () => {
        vi.spyOn(razorpayService, 'getClient').mockReturnValue(null);
        vi.spyOn(razorpayService, 'getKeyId').mockReturnValue('');
        const { prisma, checkoutCreate } = checkoutPrisma(PLANS.STARTER, null);

        await expect(
          initializeSubscriptionCheckout(prisma as any, 'comp_1', 'STARTER')
        ).rejects.toMatchObject({ status: 503, code: 'BILLING_NOT_CONFIGURED' });
        expect(checkoutCreate).not.toHaveBeenCalled();
      });

      it('fails instead of returning an unusable checkout when Razorpay creates nothing', async () => {
        const { subscriptionsCreate, ordersCreate } = mockRazorpay({ recurring: true });
        subscriptionsCreate.mockRejectedValue(new Error('plan not found'));
        ordersCreate.mockRejectedValue(new Error('gateway down'));
        const { prisma, checkoutCreate } = checkoutPrisma(PLANS.STARTER, { status: 'ACTIVE' });

        await expect(
          initializeSubscriptionCheckout(prisma as any, 'comp_1', 'STARTER')
        ).rejects.toMatchObject({ code: 'CHECKOUT_UNAVAILABLE' });
        expect(checkoutCreate).not.toHaveBeenCalled();
      });
    });

    describe('verify', () => {
      it('rejects the old hard-coded test signature even with no Razorpay secret configured', async () => {
        vi.spyOn(razorpayService as any, 'keySecret', 'get').mockReturnValue('');
        const m = verifyPrisma(pendingCheckout({ razorpayOrderId: 'order_1' }));

        await expect(
          verifyAndActivateSubscription(m.prisma as any, 'comp_1', {
            razorpay_payment_id: 'pay_1',
            razorpay_order_id: 'order_1',
            razorpay_signature: 'test_mock_valid_signature',
          })
        ).rejects.toMatchObject({ code: 'VERIFICATION_FAILED' });
        expect(m.transaction).not.toHaveBeenCalled();
      });

      it('activates the plan recorded at checkout, ignoring a plan named by the client', async () => {
        withKeySecret();
        const m = verifyPrisma(pendingCheckout({ razorpayOrderId: 'order_starter_1' }));
        const app = routerApp(m.prisma);

        const res = await request(app)
          .post('/api/v1/subscription/verify')
          .send({
            razorpay_payment_id: 'pay_starter_1',
            razorpay_order_id: 'order_starter_1',
            razorpay_signature: orderSig('order_starter_1', 'pay_starter_1'),
            planCode: 'BUSINESS',
            isTrialAutopay: true,
            trialDays: 36500,
          });

        expect(res.status).toBe(200);
        expect(res.body.data.status).toBe('ACTIVE');
        expect(m.subUpsert.mock.calls[0][0].update).toMatchObject({ planId: PLANS.STARTER.id, status: 'ACTIVE' });
        expect(m.companyUpdate).toHaveBeenCalledWith({ where: { id: 'comp_1' }, data: { plan: 'STARTER' } });
        expect(m.paymentUpsert.mock.calls[0][0].create.amount).toBe(299);
      });

      it('returns 403 for a valid payment on a checkout issued to another company', async () => {
        withKeySecret();
        const m = verifyPrisma(pendingCheckout({ companyId: 'comp_other', razorpayOrderId: 'order_other' }));
        const app = routerApp(m.prisma);

        const res = await request(app)
          .post('/api/v1/subscription/verify')
          .send({
            razorpay_payment_id: 'pay_other',
            razorpay_order_id: 'order_other',
            razorpay_signature: orderSig('order_other', 'pay_other'),
          });

        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('CHECKOUT_MISMATCH');
        expect(m.transaction).not.toHaveBeenCalled();
      });

      it('rejects a validly signed payment for an order this server never issued', async () => {
        withKeySecret();
        const m = verifyPrisma(null);

        await expect(
          verifyAndActivateSubscription(m.prisma as any, 'comp_1', {
            razorpay_payment_id: 'pay_x',
            razorpay_order_id: 'order_foreign',
            razorpay_signature: orderSig('order_foreign', 'pay_x'),
          })
        ).rejects.toMatchObject({ status: 403, code: 'CHECKOUT_MISMATCH' });
        expect(m.transaction).not.toHaveBeenCalled();
      });

      it('treats a retry of an already-applied payment as a no-op (cannot extend the period)', async () => {
        withKeySecret();
        const m = verifyPrisma(
          pendingCheckout({ razorpayOrderId: 'order_1', status: 'COMPLETED', razorpayPaymentId: 'pay_1' }),
          { status: 'ACTIVE' }
        );

        const res = await verifyAndActivateSubscription(m.prisma as any, 'comp_1', {
          razorpay_payment_id: 'pay_1',
          razorpay_order_id: 'order_1',
          razorpay_signature: orderSig('order_1', 'pay_1'),
        });

        expect(res).toMatchObject({ success: true, status: 'ACTIVE' });
        expect(res.message).toContain('already verified');
        expect(m.transaction).not.toHaveBeenCalled();
      });

      it('refuses to complete an already-completed checkout with a different payment', async () => {
        withKeySecret();
        const m = verifyPrisma(
          pendingCheckout({ razorpayOrderId: 'order_1', status: 'COMPLETED', razorpayPaymentId: 'pay_1' })
        );

        await expect(
          verifyAndActivateSubscription(m.prisma as any, 'comp_1', {
            razorpay_payment_id: 'pay_2',
            razorpay_order_id: 'order_1',
            razorpay_signature: orderSig('order_1', 'pay_2'),
          })
        ).rejects.toMatchObject({ status: 409, code: 'CHECKOUT_ALREADY_COMPLETED' });
        expect(m.transaction).not.toHaveBeenCalled();
      });

      it('lets only one of two concurrent verifies of the same checkout activate', async () => {
        withKeySecret();
        const m = verifyPrisma(pendingCheckout({ razorpayOrderId: 'order_1' }));
        m.claim.mockResolvedValue({ count: 0 }); // another request claimed it first

        await expect(
          verifyAndActivateSubscription(m.prisma as any, 'comp_1', {
            razorpay_payment_id: 'pay_1',
            razorpay_order_id: 'order_1',
            razorpay_signature: orderSig('order_1', 'pay_1'),
          })
        ).rejects.toMatchObject({ status: 409, code: 'CHECKOUT_ALREADY_COMPLETED' });
        expect(m.subUpsert).not.toHaveBeenCalled();
        expect(m.paymentUpsert).not.toHaveBeenCalled();
      });

      it('rejects a trial mandate verified after the recorded trial end', async () => {
        withKeySecret();
        const m = verifyPrisma(
          pendingCheckout({
            razorpaySubscriptionId: 'sub_late',
            razorpayOrderId: null,
            isTrialAutopay: true,
            trialEndsAt: futureDate(-1),
          })
        );

        await expect(
          verifyAndActivateSubscription(m.prisma as any, 'comp_1', {
            razorpay_payment_id: 'pay_late',
            razorpay_subscription_id: 'sub_late',
            razorpay_signature: subSig('pay_late', 'sub_late'),
          })
        ).rejects.toMatchObject({ status: 410, code: 'CHECKOUT_EXPIRED' });
        expect(m.transaction).not.toHaveBeenCalled();
      });
    });

    describe('webhook', () => {
      it('rejects every webhook when no webhook secret is configured', async () => {
        vi.spyOn(razorpayService, 'getWebhookSecret').mockReturnValue('');
        const createEvent = vi.fn();
        const mockPrisma = { razorpayWebhookEvent: { findUnique: vi.fn(), create: createEvent } };
        const raw = JSON.stringify({
          id: 'evt_forged',
          event: 'subscription.activated',
          payload: { subscription: { entity: { id: 'sub_x', notes: { companyId: 'comp_victim' } } } },
        });

        await expect(processRazorpayWebhook(mockPrisma as any, raw, 'anything')).rejects.toThrow('not configured');
        expect(createEvent).not.toHaveBeenCalled();
      });

      it('webhook route answers 503 without a secret even when NODE_ENV is not production', async () => {
        vi.stubEnv('NODE_ENV', 'development');
        vi.stubEnv('RAZORPAY_WEBHOOK_SECRET', '');
        vi.spyOn(razorpayService, 'getWebhookSecret').mockReturnValue('');
        const app = express();
        app.use(express.json({ verify: (req: any, _res, buf) => { req.rawBody = buf; } }));
        app.use('/api', createRazorpayWebhookRouter({} as any));

        const res = await request(app)
          .post('/api/webhooks/razorpay')
          .set('x-razorpay-signature', 'forged')
          .send({ id: 'evt_1', event: 'subscription.activated' });

        expect(res.status).toBe(503);
      });

      it('applies the plan recorded in signed subscription notes on activation', async () => {
        const updateMany = vi.fn().mockResolvedValue({ count: 1 });
        const companyUpdate = vi.fn().mockResolvedValue({});
        const mockPrisma = {
          razorpayWebhookEvent: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockResolvedValue({}),
            update: vi.fn().mockResolvedValue({}),
          },
          subscriptionPlan: {
            findUnique: vi.fn().mockResolvedValue({ id: 'plan_growth_id', code: 'GROWTH' }),
          },
          companySubscription: { updateMany },
          company: { update: companyUpdate },
          subscriptionAuditLog: { create: vi.fn().mockResolvedValue({}) },
        };
        const [raw, sig] = signedWebhook({
          id: 'evt_plan_1',
          event: 'subscription.activated',
          payload: {
            subscription: {
              entity: { id: 'sub_growth_1', notes: { companyId: 'comp_1', planCode: 'GROWTH' } },
            },
          },
        });

        const res = await processRazorpayWebhook(mockPrisma as any, raw, sig);

        expect(res.status).toBe('PROCESSED');
        expect(updateMany).toHaveBeenCalledWith({
          where: { companyId: 'comp_1' },
          data: { planId: 'plan_growth_id', razorpaySubscriptionId: 'sub_growth_1' },
        });
        expect(companyUpdate).toHaveBeenCalledWith({ where: { id: 'comp_1' }, data: { plan: 'GROWTH' } });
      });
    });
  });

  describe('11. Cancellation stops Razorpay billing', () => {
    const cancelPrisma = (sub: Record<string, unknown> | null) => {
      const update = vi.fn().mockResolvedValue({});
      const audit = vi.fn().mockResolvedValue({});
      return {
        prisma: {
          companySubscription: { findUnique: vi.fn().mockResolvedValue(sub), update },
          subscriptionAuditLog: { create: audit },
        },
        update,
        audit,
      };
    };
    const mockRazorpaySubscriptions = (remoteStatus: string) => {
      const fetch = vi.fn().mockResolvedValue({ id: 'sub_rzp_live', status: remoteStatus });
      const cancel = vi.fn().mockResolvedValue({ id: 'sub_rzp_live', status: 'cancelled' });
      vi.spyOn(razorpayService, 'getClient').mockReturnValue({ subscriptions: { fetch, cancel } } as any);
      return { fetch, cancel };
    };

    it('cancels an active subscription at Razorpay immediately before recording the cancellation', async () => {
      const { cancel } = mockRazorpaySubscriptions('active');
      const m = cancelPrisma({ id: 'sub_db_1', status: 'ACTIVE', razorpaySubscriptionId: 'sub_rzp_live' });

      const res = await request(routerApp(m.prisma)).post('/api/v1/subscription/cancel').send({});

      expect(res.status).toBe(200);
      // A cycle-end cancel was not visible on the live Razorpay subscription, so the
      // renewal could still be charged; cancelling now guarantees no further charge.
      expect(cancel).toHaveBeenCalledWith('sub_rzp_live', false);
      expect(cancel).not.toHaveBeenCalledWith('sub_rzp_live', true);
      expect(m.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ cancelAtPeriodEnd: true }) })
      );
    });

    it('keeps access until the end of the paid period after Razorpay reports the cancellation', async () => {
      const now = Date.now();
      const sub = {
        id: 'sub_db_1',
        companyId: 'comp_1',
        status: 'CANCELLED',
        cancelAtPeriodEnd: true,
        razorpaySubscriptionId: 'sub_rzp_live',
        currentPeriodStart: new Date(now - 5 * 86_400_000),
        currentPeriodEnd: new Date(now + 25 * 86_400_000),
        trialEndsAt: null,
        plan: { code: 'STARTER', name: 'Starter', price: 299, features: [] },
      };
      const prisma = {
        subscriptionPlan: { upsert: vi.fn().mockResolvedValue({}) },
        companySubscription: { findUnique: vi.fn().mockResolvedValue(sub), update: vi.fn() },
      };

      const overview = await getCompanySubscription(prisma as any, 'comp_1');

      expect(overview.isActive).toBe(true);
      expect(overview.status).toBe('CANCELLED');
    });

    describe('renewal timing matches Razorpay', () => {
      const statusPrisma = (sub: Record<string, unknown>) => {
        const update = vi.fn().mockResolvedValue({});
        return {
          prisma: {
            subscriptionPlan: { upsert: vi.fn().mockResolvedValue({}) },
            companySubscription: { findUnique: vi.fn().mockResolvedValue(sub), update },
          },
          update,
        };
      };
      const activeSub = (periodEndOffsetMs: number, extra: Record<string, unknown> = {}) => ({
        id: 'sub_db_1',
        companyId: 'comp_1',
        status: 'ACTIVE',
        cancelAtPeriodEnd: false,
        razorpaySubscriptionId: 'sub_rzp_live',
        currentPeriodStart: new Date(Date.now() - 30 * 86_400_000),
        currentPeriodEnd: new Date(Date.now() + periodEndOffsetMs),
        trialEndsAt: null,
        gracePeriodEndsAt: null,
        plan: { code: 'STARTER', name: 'Starter', price: 299, features: [] },
        ...extra,
      });

      it('stays ACTIVE while an autopay renewal is being charged just after the period end', async () => {
        const m = statusPrisma(activeSub(-3 * 3_600_000));

        const overview = await getCompanySubscription(m.prisma as any, 'comp_1');

        expect(overview.status).toBe('ACTIVE');
        expect(overview.isActive).toBe(true);
        expect(m.update).not.toHaveBeenCalled();
      });

      it('moves to PAST_DUE with a grace period once the renewal window has passed without a charge', async () => {
        const m = statusPrisma(activeSub(-(RENEWAL_SETTLEMENT_MS + 3_600_000)));

        const overview = await getCompanySubscription(m.prisma as any, 'comp_1');

        expect(overview.status).toBe('PAST_DUE');
        expect(m.update).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ status: 'PAST_DUE' }) })
        );
      });

      it('does not apply the renewal window to a plan without Razorpay autopay', async () => {
        const m = statusPrisma(activeSub(-3 * 3_600_000, { razorpaySubscriptionId: null }));

        const overview = await getCompanySubscription(m.prisma as any, 'comp_1');

        expect(overview.status).toBe('PAST_DUE');
      });

      it('verify keeps the later Razorpay period end the webhooks already recorded', async () => {
        withKeySecret();
        const razorpayEnd = futureDate(31);
        const razorpayStart = new Date(Date.now() - 10_000);
        const checkout = pendingCheckout({ razorpaySubscriptionId: 'sub_rzp_paynow', razorpayOrderId: null });
        const m = verifyPrisma(checkout, {
          id: 'sub_db_1',
          status: 'ACTIVE',
          razorpaySubscriptionId: 'sub_rzp_paynow',
          currentPeriodStart: razorpayStart,
          currentPeriodEnd: razorpayEnd,
        });

        await verifyAndActivateSubscription(m.prisma as any, 'comp_1', {
          razorpay_payment_id: 'pay_paynow_1',
          razorpay_subscription_id: 'sub_rzp_paynow',
          razorpay_signature: subSig('pay_paynow_1', 'sub_rzp_paynow'),
        });

        expect(m.subUpsert).toHaveBeenCalledWith(
          expect.objectContaining({
            update: expect.objectContaining({ currentPeriodStart: razorpayStart, currentPeriodEnd: razorpayEnd }),
          })
        );
      });

      it('verify uses now + 30 days when no Razorpay period was recorded yet', async () => {
        withKeySecret();
        const checkout = pendingCheckout({ razorpaySubscriptionId: 'sub_rzp_paynow', razorpayOrderId: null });
        const m = verifyPrisma(checkout, { id: 'sub_db_1', status: 'PENDING', razorpaySubscriptionId: null, currentPeriodEnd: null });

        await verifyAndActivateSubscription(m.prisma as any, 'comp_1', {
          razorpay_payment_id: 'pay_paynow_2',
          razorpay_subscription_id: 'sub_rzp_paynow',
          razorpay_signature: subSig('pay_paynow_2', 'sub_rzp_paynow'),
        });

        const end: Date = m.subUpsert.mock.calls[0][0].update.currentPeriodEnd;
        expect(Math.abs(end.getTime() - (Date.now() + 30 * 86_400_000))).toBeLessThan(60_000);
      });
    });

    it.each(['authenticated', 'created', 'halted', 'pending'])(
      'cancels a %s Razorpay subscription immediately so no charge follows',
      async (remoteStatus) => {
        const { cancel } = mockRazorpaySubscriptions(remoteStatus);
        const m = cancelPrisma({ id: 'sub_db_1', status: 'TRIAL', razorpaySubscriptionId: 'sub_rzp_live' });

        const res = await request(routerApp(m.prisma)).post('/api/v1/subscription/cancel').send({});

        expect(res.status).toBe(200);
        expect(cancel).toHaveBeenCalledWith('sub_rzp_live', false);
      }
    );

    it('records the cancellation without calling cancel when Razorpay already cancelled it', async () => {
      const { cancel } = mockRazorpaySubscriptions('cancelled');
      const m = cancelPrisma({ id: 'sub_db_1', status: 'ACTIVE', razorpaySubscriptionId: 'sub_rzp_live' });

      const res = await request(routerApp(m.prisma)).post('/api/v1/subscription/cancel').send({});

      expect(res.status).toBe(200);
      expect(cancel).not.toHaveBeenCalled();
      expect(m.update).toHaveBeenCalled();
    });

    it('does not record a cancellation if Razorpay refuses, so autopay is never left running silently', async () => {
      const { cancel } = mockRazorpaySubscriptions('active');
      cancel.mockRejectedValue({ error: { description: 'gateway timeout' } });
      const m = cancelPrisma({ id: 'sub_db_1', status: 'ACTIVE', razorpaySubscriptionId: 'sub_rzp_live' });

      const res = await request(routerApp(m.prisma)).post('/api/v1/subscription/cancel').send({});

      expect(res.status).toBe(502);
      expect(res.body.error.code).toBe('RAZORPAY_CANCEL_FAILED');
      expect(m.update).not.toHaveBeenCalled();
      expect(m.audit).not.toHaveBeenCalled();
    });

    it('cancels a one-time-payment plan locally when there is no Razorpay subscription', async () => {
      const getClient = vi.spyOn(razorpayService, 'getClient');
      const m = cancelPrisma({ id: 'sub_db_1', status: 'ACTIVE', razorpaySubscriptionId: null });

      const res = await request(routerApp(m.prisma)).post('/api/v1/subscription/cancel').send({});

      expect(res.status).toBe(200);
      expect(getClient).not.toHaveBeenCalled();
      expect(m.update).toHaveBeenCalled();
    });

    it('refuses to resume a subscription whose Razorpay mandate was cancelled', async () => {
      const m = cancelPrisma({
        id: 'sub_db_1',
        status: 'ACTIVE',
        cancelAtPeriodEnd: true,
        razorpaySubscriptionId: 'sub_rzp_live',
      });

      const res = await request(routerApp(m.prisma)).post('/api/v1/subscription/resume').send({});

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('MANDATE_CANCELLED');
      expect(m.update).not.toHaveBeenCalled();
    });
  });
});
