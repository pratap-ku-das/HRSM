import { createHash } from 'node:crypto';
import type { PrismaClient, SubscriptionStatus, PaymentStatus } from '@prisma/client';
import { razorpayService, OFFICIAL_PLANS, type RazorpayPlanConfig } from './razorpayClient.js';

export const GRACE_PERIOD_DAYS = 7;
export const TRIAL_PERIOD_DAYS = 14;
/** How long after the period end an autopay renewal may take to be charged and reported. */
export const RENEWAL_SETTLEMENT_MS = 24 * 60 * 60 * 1000;

export function getPlanEmployeeLimit(planCode?: string | null): number | null {
  const upper = String(planCode || 'STARTER').toUpperCase();
  if (upper.startsWith('STARTER')) return 25;
  if (upper.startsWith('GROWTH')) return 100;
  if (upper.startsWith('BUSINESS') || upper.startsWith('ENTERPRISE')) return null;
  return 25;
}

export async function assertEmployeeSeatAvailable(
  prisma: PrismaClient,
  companyId: string
): Promise<void> {
  if (!(prisma as any)?.employee?.count || !(prisma as any)?.companySubscription?.findUnique) {
    return;
  }

  const [sub, company, activeCount] = await Promise.all([
    prisma.companySubscription.findUnique({
      where: { companyId },
      include: { plan: true },
    }),
    prisma.company?.findUnique
      ? prisma.company.findUnique({ where: { id: companyId }, select: { plan: true } })
      : Promise.resolve(null),
    prisma.employee.count({
      where: {
        companyId,
        status: { in: ['ACTIVE', 'ON_PROBATION', 'ON_LEAVE'] },
      },
    }),
  ]);

  const effectivePlanCode = sub?.plan?.code || company?.plan || 'STARTER';
  const limit = getPlanEmployeeLimit(effectivePlanCode);
  if (limit !== null && activeCount >= limit) {
    const planName = sub?.plan?.name || effectivePlanCode;
    throw Object.assign(
      new Error(
        `Your ${planName} plan supports up to ${limit} active employees (currently ${activeCount}). Upgrade your subscription on the Billing page to add more staff.`
      ),
      { status: 402, code: 'PLAN_EMPLOYEE_LIMIT_REACHED' }
    );
  }
}

export interface SubscriptionStatusOverview {
  status: SubscriptionStatus;
  plan: {
    code: string;
    name: string;
    monthlyPrice: number;
    yearlyPrice?: number;
    originalPrice?: number;
    discountPercent?: number;
    offerTag?: string;
    billingCycle?: string;
    description: string;
    features: string[];
  };
  isActive: boolean;
  isInGracePeriod: boolean;
  daysRemaining?: number;
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  trialEndsAt?: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt?: string | null;
  razorpaySubscriptionId?: string | null;
}

/**
 * Ensures the standard OrbitHR monthly and yearly subscription plans are present in the database.
 */
export async function ensureDefaultPlans(prisma: PrismaClient): Promise<void> {
  const plans = [
    {
      id: 'plan_starter_inr',
      code: 'STARTER',
      name: OFFICIAL_PLANS.STARTER.name,
      description: OFFICIAL_PLANS.STARTER.description,
      price: OFFICIAL_PLANS.STARTER.monthlyPrice,
      currency: 'INR',
      billingCycle: 'monthly',
      features: OFFICIAL_PLANS.STARTER.features,
      razorpayPlanId: razorpayService.getPlanIdForCode('STARTER'),
    },
    {
      id: 'plan_growth_inr',
      code: 'GROWTH',
      name: OFFICIAL_PLANS.GROWTH.name,
      description: OFFICIAL_PLANS.GROWTH.description,
      price: OFFICIAL_PLANS.GROWTH.monthlyPrice,
      currency: 'INR',
      billingCycle: 'monthly',
      features: OFFICIAL_PLANS.GROWTH.features,
      razorpayPlanId: razorpayService.getPlanIdForCode('GROWTH'),
    },
    {
      id: 'plan_business_inr',
      code: 'BUSINESS',
      name: OFFICIAL_PLANS.BUSINESS.name,
      description: OFFICIAL_PLANS.BUSINESS.description,
      price: OFFICIAL_PLANS.BUSINESS.monthlyPrice,
      currency: 'INR',
      billingCycle: 'monthly',
      features: OFFICIAL_PLANS.BUSINESS.features,
      razorpayPlanId: razorpayService.getPlanIdForCode('BUSINESS'),
    },
    {
      id: 'plan_starter_yearly_inr',
      code: 'STARTER_YEARLY',
      name: OFFICIAL_PLANS.STARTER_YEARLY.name,
      description: OFFICIAL_PLANS.STARTER_YEARLY.description,
      price: OFFICIAL_PLANS.STARTER_YEARLY.yearlyPrice ?? 3199,
      currency: 'INR',
      billingCycle: 'yearly',
      features: OFFICIAL_PLANS.STARTER_YEARLY.features,
      razorpayPlanId: razorpayService.getPlanIdForCode('STARTER_YEARLY'),
    },
    {
      id: 'plan_growth_yearly_inr',
      code: 'GROWTH_YEARLY',
      name: OFFICIAL_PLANS.GROWTH_YEARLY.name,
      description: OFFICIAL_PLANS.GROWTH_YEARLY.description,
      price: OFFICIAL_PLANS.GROWTH_YEARLY.yearlyPrice ?? 7999,
      currency: 'INR',
      billingCycle: 'yearly',
      features: OFFICIAL_PLANS.GROWTH_YEARLY.features,
      razorpayPlanId: razorpayService.getPlanIdForCode('GROWTH_YEARLY'),
    },
    {
      id: 'plan_business_yearly_inr',
      code: 'BUSINESS_YEARLY',
      name: OFFICIAL_PLANS.BUSINESS_YEARLY.name,
      description: OFFICIAL_PLANS.BUSINESS_YEARLY.description,
      price: OFFICIAL_PLANS.BUSINESS_YEARLY.yearlyPrice ?? 11999,
      currency: 'INR',
      billingCycle: 'yearly',
      features: OFFICIAL_PLANS.BUSINESS_YEARLY.features,
      razorpayPlanId: razorpayService.getPlanIdForCode('BUSINESS_YEARLY'),
    },
  ];

  for (const p of plans) {
    await prisma.subscriptionPlan.upsert({
      where: { code: p.code },
      create: {
        id: p.id,
        code: p.code,
        name: p.name,
        description: p.description,
        price: p.price,
        currency: p.currency,
        billingCycle: p.billingCycle,
        features: p.features,
        razorpayPlanId: p.razorpayPlanId,
        isActive: true,
      },
      update: {
        name: p.name,
        description: p.description,
        price: p.price,
        billingCycle: p.billingCycle,
        features: p.features,
        razorpayPlanId: p.razorpayPlanId || undefined,
        isActive: true,
      },
    });
  }
}

/**
 * Gets or initializes the company's active subscription.
 */
export async function getCompanySubscription(
  prisma: PrismaClient,
  companyId: string
): Promise<SubscriptionStatusOverview> {
  await ensureDefaultPlans(prisma);

  let sub = await prisma.companySubscription.findUnique({
    where: { companyId },
    include: { plan: true },
  });

  const now = new Date();

  // If no subscription record exists yet for company, create an initial trial subscription matching company's selected plan
  if (!sub) {
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { plan: true },
    });
    const targetCode = company?.plan ? String(company.plan).toUpperCase() : 'STARTER';

    let plan = await prisma.subscriptionPlan.findUnique({
      where: { code: targetCode },
    });
    if (!plan) {
      plan = (await prisma.subscriptionPlan.findFirst({
        where: { isActive: true },
        orderBy: { price: 'asc' },
      }))!;
    }

    const trialEndsAt = new Date(now.getTime() + TRIAL_PERIOD_DAYS * 86_400_000);
    sub = await prisma.companySubscription.create({
      data: {
        companyId,
        planId: plan.id,
        status: 'TRIAL',
        currentPeriodStart: now,
        currentPeriodEnd: trialEndsAt,
        trialEndsAt,
      },
      include: { plan: true },
    });

    await prisma.subscriptionAuditLog.create({
      data: {
        companyId,
        subscriptionId: sub.id,
        action: 'TRIAL_STARTED',
        newStatus: 'TRIAL',
        reason: 'Default 14-day trial assigned upon workspace activation.',
      },
    });
  }

  // Derive status
  let effectiveStatus = sub.status;
  let isInGracePeriod = false;

  if (effectiveStatus === 'TRIAL') {
    if (sub.trialEndsAt && now > sub.trialEndsAt) {
      effectiveStatus = 'EXPIRED';
      if (sub.status !== 'EXPIRED') {
        await prisma.companySubscription.update({
          where: { id: sub.id },
          data: { status: 'EXPIRED' },
        });
      }
    }
  } else if (effectiveStatus === 'ACTIVE') {
    if (sub.currentPeriodEnd && now > sub.currentPeriodEnd) {
      const awaitingRenewalCharge =
        Boolean(sub.razorpaySubscriptionId) &&
        now.getTime() <= sub.currentPeriodEnd.getTime() + RENEWAL_SETTLEMENT_MS;
      if (sub.cancelAtPeriodEnd) {
        effectiveStatus = 'EXPIRED';
      } else if (awaitingRenewalCharge) {
        // Razorpay charges the renewal at the period end and the charged webhook follows
        // (UPI autopay can take hours). Stay ACTIVE meanwhile instead of showing a paying
        // customer "payment past due"; a failed charge arrives as subscription.pending.
      } else {
        // Entering grace period
        effectiveStatus = 'PAST_DUE';
        const graceEnd = new Date(sub.currentPeriodEnd.getTime() + GRACE_PERIOD_DAYS * 86_400_000);
        await prisma.companySubscription.update({
          where: { id: sub.id },
          data: {
            status: 'PAST_DUE',
            gracePeriodEndsAt: graceEnd,
          },
        });
      }
    }
  } else if (effectiveStatus === 'PAST_DUE' || effectiveStatus === 'HALTED') {
    if (sub.gracePeriodEndsAt && now <= sub.gracePeriodEndsAt) {
      isInGracePeriod = true;
    } else if (sub.gracePeriodEndsAt && now > sub.gracePeriodEndsAt) {
      effectiveStatus = 'EXPIRED';
    }
  }

  const active =
    effectiveStatus === 'ACTIVE' ||
    effectiveStatus === 'TRIAL' ||
    (effectiveStatus === 'CANCELLED' && sub.currentPeriodEnd && now <= sub.currentPeriodEnd) ||
    isInGracePeriod;

  // Days remaining
  let daysRemaining: number | undefined;
  const targetEnd = sub.trialEndsAt || sub.currentPeriodEnd;
  if (targetEnd && targetEnd > now) {
    daysRemaining = Math.max(0, Math.ceil((targetEnd.getTime() - now.getTime()) / 86_400_000));
  }

  const features = Array.isArray(sub.plan.features) ? (sub.plan.features as string[]) : [];
  const cfg = OFFICIAL_PLANS[sub.plan.code];

  return {
    status: effectiveStatus,
    plan: {
      code: sub.plan.code,
      name: sub.plan.name,
      monthlyPrice: cfg?.monthlyPrice ?? sub.plan.price,
      yearlyPrice: cfg?.yearlyPrice,
      originalPrice: cfg?.originalPrice,
      discountPercent: cfg?.discountPercent,
      offerTag: cfg?.offerTag,
      billingCycle: sub.plan.billingCycle || cfg?.billingCycle || 'monthly',
      description: sub.plan.description,
      features,
    },
    isActive: active,
    isInGracePeriod,
    daysRemaining,
    currentPeriodStart: sub.currentPeriodStart?.toISOString() || null,
    currentPeriodEnd: sub.currentPeriodEnd?.toISOString() || null,
    trialEndsAt: sub.trialEndsAt?.toISOString() || null,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    cancelledAt: sub.cancelledAt?.toISOString() || null,
    razorpaySubscriptionId: sub.razorpaySubscriptionId,
  };
}

type BillingError = Error & { status: number; code: string };

function billingError(message: string, status: number, code: string): BillingError {
  return Object.assign(new Error(message), { status, code });
}

/** Maps a plan code (including yearly variants) to the Company.plan tier. */
export function planTierForCode(code: string): 'STARTER' | 'GROWTH' | 'BUSINESS' | 'ENTERPRISE' {
  const upper = code.toUpperCase();
  if (upper.startsWith('BUSINESS')) return 'BUSINESS';
  if (upper.startsWith('GROWTH')) return 'GROWTH';
  if (upper.startsWith('ENTERPRISE')) return 'ENTERPRISE';
  return 'STARTER';
}

/**
 * Initializes a checkout subscription request.
 *
 * Creates a recurring subscription (or a one-off order) in Razorpay and records a
 * server-side SubscriptionCheckout holding the plan, amount, trial end and owning
 * company. Activation later trusts only that record. Nothing on the live
 * CompanySubscription changes here, so starting and abandoning a checkout grants
 * nothing.
 *
 * The trial window is decided here, not by the client: a company in an unexpired
 * trial keeps its existing trial end, a company with no subscription yet gets
 * TRIAL_PERIOD_DAYS, and any other company cannot start a trial checkout.
 */
export async function initializeSubscriptionCheckout(
  prisma: PrismaClient,
  companyId: string,
  planCode: string,
  options?: {
    withTrial?: boolean;
  }
): Promise<{
  subscriptionId?: string;
  orderId?: string;
  keyId: string;
  amount: number;
  currency: string;
  planCode: string;
  planName: string;
  billingCycle?: string;
  companyName: string;
  companyEmail: string;
  isTrialAutopay?: boolean;
  trialDays?: number;
  trialEndsAt?: string;
}> {
  await ensureDefaultPlans(prisma);

  const upperCode = planCode.toUpperCase();
  const plan = await prisma.subscriptionPlan.findUnique({
    where: { code: upperCode },
  });

  if (!plan || !plan.isActive) {
    throw new Error(`Invalid or inactive subscription plan: ${planCode}`);
  }

  const company = await prisma.company.findUnique({
    where: { id: companyId },
  });

  if (!company) {
    throw new Error('Company workspace not found');
  }

  const keyId = razorpayService.getKeyId();
  const rzp = razorpayService.getClient();
  if (!rzp || !keyId) {
    throw billingError(
      'Online billing is not configured on this server. Please contact support.',
      503,
      'BILLING_NOT_CONFIGURED'
    );
  }

  const withTrial = Boolean(options?.withTrial);
  const now = new Date();
  let trialEndsAt: Date | null = null;
  if (withTrial) {
    const current = await prisma.companySubscription.findUnique({ where: { companyId } });
    if (!current) {
      trialEndsAt = new Date(now.getTime() + TRIAL_PERIOD_DAYS * 86_400_000);
    } else if (current.status === 'TRIAL' && current.trialEndsAt && current.trialEndsAt > now) {
      trialEndsAt = current.trialEndsAt;
    } else {
      throw billingError(
        'The free trial is no longer available for this workspace. Choose "Pay now" to subscribe.',
        409,
        'TRIAL_NOT_AVAILABLE'
      );
    }
  }

  const isYearly = plan.billingCycle === 'yearly' || upperCode.endsWith('_YEARLY');
  let razorpaySubscriptionId: string | undefined;
  let orderId: string | undefined;

  const configuredPlanId = razorpayService.getPlanIdForCode(upperCode) || plan.razorpayPlanId;
  if (configuredPlanId && !configuredPlanId.includes('/')) {
    try {
      const subPayload: any = {
        plan_id: configuredPlanId,
        total_count: isYearly ? 5 : 60, // 5 years of yearly or monthly renewals
        quantity: 1,
        customer_notify: 1,
        // Notes are written by this server and echoed back in signed webhooks.
        notes: {
          companyId: company.id,
          companySlug: company.slug,
          planCode: plan.code,
          billingCycle: plan.billingCycle,
          isTrialAutopay: withTrial ? 'true' : 'false',
          ...(trialEndsAt && { trialEndsAt: trialEndsAt.toISOString() }),
        },
      };
      if (trialEndsAt) {
        // Recurring billing begins automatically when the trial ends.
        subPayload.start_at = Math.floor(trialEndsAt.getTime() / 1000);
      }
      const rzpSub: any = await rzp.subscriptions.create(subPayload);
      razorpaySubscriptionId = rzpSub.id;
    } catch (err: any) {
      console.warn('[RAZORPAY_SUB_CREATE_FALLBACK] Could not create recurring subscription via plan_id:', err?.message);
    }
  }

  // A trial needs a recurring mandate; only immediate payments may fall back to an order.
  if (!razorpaySubscriptionId && !withTrial) {
    try {
      const order: any = await rzp.orders.create({
        amount: plan.price * 100, // in paise
        currency: 'INR',
        receipt: `rcpt_sub_${company.slug.slice(0, 10)}_${Date.now().toString(36)}`,
        notes: {
          companyId: company.id,
          planCode: plan.code,
          billingCycle: plan.billingCycle,
          type: 'SUBSCRIPTION_AUTHORIZATION',
          isTrialAutopay: 'false',
        },
      });
      orderId = order.id;
    } catch (orderErr: any) {
      console.error('[RAZORPAY_ORDER_CREATE_ERROR]', orderErr?.message);
    }
  }

  if (!razorpaySubscriptionId && !orderId) {
    throw billingError(
      'Could not start the Razorpay checkout. Please try again in a moment.',
      502,
      'CHECKOUT_UNAVAILABLE'
    );
  }

  await prisma.subscriptionCheckout.create({
    data: {
      companyId,
      planId: plan.id,
      razorpaySubscriptionId: razorpaySubscriptionId ?? null,
      razorpayOrderId: orderId ?? null,
      isTrialAutopay: withTrial,
      trialEndsAt,
      amount: plan.price,
    },
  });

  return {
    subscriptionId: razorpaySubscriptionId,
    orderId,
    keyId,
    amount: plan.price * 100,
    currency: 'INR',
    planCode: plan.code,
    planName: plan.name,
    billingCycle: plan.billingCycle,
    companyName: company.name,
    companyEmail: company.email,
    isTrialAutopay: withTrial,
    trialDays: trialEndsAt
      ? Math.max(1, Math.ceil((trialEndsAt.getTime() - now.getTime()) / 86_400_000))
      : undefined,
    trialEndsAt: trialEndsAt?.toISOString(),
  };
}

/**
 * Verifies a Razorpay checkout signature and activates the subscription.
 *
 * The signature proves Razorpay authorized `razorpay_payment_id` for the given
 * subscription or order. That id must resolve to a SubscriptionCheckout this server
 * issued to the caller's company; plan, amount and trial end come from that record.
 * Each checkout completes once and is bound to its payment, so replaying a verified
 * payment is a no-op and cannot extend, transfer or upgrade a subscription.
 */
export async function verifyAndActivateSubscription(
  prisma: PrismaClient,
  companyId: string,
  params: {
    razorpay_payment_id: string;
    razorpay_subscription_id?: string;
    razorpay_order_id?: string;
    razorpay_signature: string;
  }
): Promise<{ success: boolean; status: SubscriptionStatus; message: string }> {
  const { razorpay_payment_id, razorpay_signature } = params;
  // A subscription checkout is identified by its subscription id; an order id is used
  // only when no subscription id is supplied.
  const razorpay_subscription_id = params.razorpay_subscription_id || undefined;
  const razorpay_order_id = razorpay_subscription_id ? undefined : params.razorpay_order_id || undefined;

  if (!razorpay_payment_id || !razorpay_signature) {
    throw new Error('Payment ID and cryptographic signature are required.');
  }
  if (!razorpay_subscription_id && !razorpay_order_id) {
    throw billingError(
      'A razorpay_subscription_id or razorpay_order_id is required.',
      400,
      'INVALID_PAYMENT_DATA'
    );
  }

  const isValid = razorpay_subscription_id
    ? razorpayService.verifySubscriptionPaymentSignature(razorpay_payment_id, razorpay_subscription_id, razorpay_signature)
    : razorpayService.verifyOrderPaymentSignature(razorpay_order_id!, razorpay_payment_id, razorpay_signature);

  if (!isValid) {
    await prisma.paymentHistory.create({
      data: {
        companyId,
        razorpayPaymentId: razorpay_payment_id,
        razorpayOrderId: razorpay_order_id || null,
        amount: 0,
        currency: 'INR',
        status: 'FAILED',
        errorMessage: 'Invalid cryptographic signature during checkout verification.',
      },
    }).catch(() => undefined);

    throw billingError('Payment signature verification failed. Subscription not activated.', 400, 'VERIFICATION_FAILED');
  }

  const checkout = await prisma.subscriptionCheckout.findUnique({
    where: razorpay_subscription_id
      ? { razorpaySubscriptionId: razorpay_subscription_id }
      : { razorpayOrderId: razorpay_order_id! },
    include: { plan: true },
  });

  if (!checkout || checkout.companyId !== companyId) {
    throw billingError(
      'This payment does not match a checkout started by your workspace.',
      403,
      'CHECKOUT_MISMATCH'
    );
  }

  if (checkout.status === 'COMPLETED') {
    if (checkout.razorpayPaymentId === razorpay_payment_id) {
      // Client retry of an already-applied payment: report state, change nothing.
      const current = await prisma.companySubscription.findUnique({ where: { companyId } });
      return {
        success: true,
        status: current?.status ?? (checkout.isTrialAutopay ? 'TRIAL' : 'ACTIVE'),
        message: 'This payment was already verified and applied.',
      };
    }
    throw billingError('This checkout has already been completed.', 409, 'CHECKOUT_ALREADY_COMPLETED');
  }

  const now = new Date();
  const plan = checkout.plan;
  const isTrial = checkout.isTrialAutopay;

  if (isTrial && (!checkout.trialEndsAt || checkout.trialEndsAt <= now)) {
    throw billingError(
      'This trial checkout has expired. Please start a new checkout.',
      410,
      'CHECKOUT_EXPIRED'
    );
  }

  const isYearly = plan.billingCycle === 'yearly' || plan.code.toUpperCase().endsWith('_YEARLY');
  const paidPeriodEnd = new Date(now.getTime() + (isYearly ? 365 : 30) * 86_400_000);
  const targetStatus: SubscriptionStatus = isTrial ? 'TRIAL' : 'ACTIVE';
  const periodEnd = isTrial ? checkout.trialEndsAt! : paidPeriodEnd;
  const amountPaid = isTrial ? 0 : checkout.amount;

  const result = await prisma.$transaction(async (tx) => {
    // Claim the checkout atomically. A concurrent verify of the same checkout blocks on
    // this row and then matches zero rows, so it cannot activate a second time.
    const claimed = await tx.subscriptionCheckout.updateMany({
      where: { id: checkout.id, status: 'PENDING' },
      data: { status: 'COMPLETED', razorpayPaymentId: razorpay_payment_id, completedAt: now },
    });
    if (claimed.count !== 1) {
      throw billingError('This checkout has already been completed.', 409, 'CHECKOUT_ALREADY_COMPLETED');
    }

    const previous = await tx.companySubscription.findUnique({ where: { companyId } });

    // The activated/charged webhooks may already have recorded Razorpay's own billing
    // period for this subscription (renewal on the calendar date, e.g. 6 Jan rather than
    // now + 30 days). Keep that later date instead of shortening it.
    const razorpayPeriodRecorded =
      !isTrial &&
      Boolean(razorpay_subscription_id) &&
      previous?.razorpaySubscriptionId === razorpay_subscription_id &&
      previous?.currentPeriodEnd instanceof Date &&
      previous.currentPeriodEnd > periodEnd;
    const effectivePeriodStart = razorpayPeriodRecorded && previous?.currentPeriodStart ? previous.currentPeriodStart : now;
    const effectivePeriodEnd = razorpayPeriodRecorded ? previous!.currentPeriodEnd! : periodEnd;

    const sub = await tx.companySubscription.upsert({
      where: { companyId },
      create: {
        companyId,
        planId: plan.id,
        razorpaySubscriptionId: razorpay_subscription_id || null,
        status: targetStatus,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        trialEndsAt: isTrial ? checkout.trialEndsAt : null,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        gracePeriodEndsAt: null,
      },
      update: {
        planId: plan.id,
        razorpaySubscriptionId: razorpay_subscription_id || undefined,
        status: targetStatus,
        currentPeriodStart: effectivePeriodStart,
        currentPeriodEnd: effectivePeriodEnd,
        trialEndsAt: isTrial ? checkout.trialEndsAt : undefined,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        gracePeriodEndsAt: null,
      },
    });

    // The signature binds this payment to the checkout's order/subscription, and the
    // checkout to this company, so the payment record cannot belong to another tenant.
    await tx.paymentHistory.upsert({
      where: { razorpayPaymentId: razorpay_payment_id },
      create: {
        companyId,
        subscriptionId: sub.id,
        razorpayPaymentId: razorpay_payment_id,
        razorpayOrderId: razorpay_order_id || null,
        amount: amountPaid,
        currency: 'INR',
        status: 'SUCCESS',
        paymentMethod: isTrial ? 'UPI_AUTOPAY_MANDATE' : null,
        paidAt: now,
      },
      update: {
        status: 'SUCCESS',
        paidAt: now,
        amount: amountPaid,
      },
    });

    await tx.company.update({
      where: { id: companyId },
      data: { plan: planTierForCode(plan.code) as any },
    });

    await tx.subscriptionAuditLog.create({
      data: {
        companyId,
        subscriptionId: sub.id,
        action: isTrial ? 'TRIAL_AUTOPAY_ACTIVATED' : 'PAYMENT_VERIFIED_ACTIVATION',
        previousStatus: previous?.status ?? 'PENDING',
        newStatus: targetStatus,
        reason: isTrial
          ? `Mandate authorization ${razorpay_payment_id} verified. ${plan.name} trial continues with UPI Autopay.`
          : `Payment ${razorpay_payment_id} verified. ${plan.name} plan activated.`,
        metadata: {
          checkoutId: checkout.id,
          paymentId: razorpay_payment_id,
          subscriptionId: razorpay_subscription_id,
          orderId: razorpay_order_id,
          amount: amountPaid,
          isTrialAutopay: isTrial,
          trialEndsAt: isTrial ? checkout.trialEndsAt!.toISOString() : null,
        },
      },
    });

    return sub;
  });

  const successMessage = isTrial
    ? `${plan.name} free trial is set up with UPI Autopay. Billing of ₹${plan.price}/${isYearly ? 'year' : 'month'} begins automatically on ${checkout.trialEndsAt!.toLocaleDateString('en-IN')}.`
    : `${plan.name} subscription successfully activated!`;

  return {
    success: true,
    status: result.status,
    message: successMessage,
  };
}

/**
 * Handles incoming verified Razorpay Webhook events.
 * Idempotently processes events, prevents duplicate activations or payments.
 */
export async function processRazorpayWebhook(
  prisma: PrismaClient,
  rawBody: string | Buffer,
  signature: string,
  headerEventId?: string
): Promise<{ status: string; eventType?: string }> {
  const webhookSecret = razorpayService.getWebhookSecret();

  // Signature verification is mandatory in every environment: an unsigned event could
  // otherwise activate any company's subscription. Do not gate this on NODE_ENV.
  if (!webhookSecret) {
    throw new Error('Razorpay webhook secret is not configured; refusing unsigned webhook.');
  }
  if (!razorpayService.verifyWebhookSignature(rawBody, signature, webhookSecret)) {
    throw new Error('Invalid Razorpay webhook signature');
  }

  const payloadString = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
  let event: any;
  try {
    event = JSON.parse(payloadString);
  } catch (err) {
    throw new Error('Malformed webhook JSON payload');
  }

  // Razorpay sends the unique event id in the x-razorpay-event-id header, not in the body.
  // Retries of an event reuse that id and the same body, so if the header is ever missing,
  // a hash of the signed body still deduplicates retries.
  const eventId =
    headerEventId ||
    event.event_id ||
    event.id ||
    `body_sha256:${createHash('sha256').update(payloadString).digest('hex')}`;
  const eventType = event.event;

  if (!eventId || !eventType) {
    throw new Error('Invalid event structure: missing eventId or eventType');
  }

  // Idempotency: Check if this event was already processed
  const existing = await prisma.razorpayWebhookEvent.findUnique({
    where: { eventId },
  });

  if (existing) {
    return { status: 'ALREADY_PROCESSED', eventType };
  }

  // Record incoming event
  await prisma.razorpayWebhookEvent.create({
    data: {
      eventId,
      eventType,
      payload: event,
      status: 'PROCESSING',
    },
  });

  try {
    const data = event.payload;
    const subEntity = data?.subscription?.entity;
    const paymentEntity = data?.payment?.entity;

    // Resolve company by razorpaySubscriptionId or notes
    let companyId: string | undefined =
      subEntity?.notes?.companyId || paymentEntity?.notes?.companyId;

    if (!companyId && subEntity?.id) {
      const found = await prisma.companySubscription.findUnique({
        where: { razorpaySubscriptionId: subEntity.id },
      });
      companyId = found?.companyId;
      if (!companyId) {
        const checkout = await prisma.subscriptionCheckout.findUnique({
          where: { razorpaySubscriptionId: subEntity.id },
        });
        companyId = checkout?.companyId;
      }
    }

    // The plan recorded in the subscription's notes (written by this server at checkout,
    // delivered here under Razorpay's signature) is applied when the subscription
    // authenticates, activates or charges, so a customer who pays and closes the browser
    // before the client-side verify call still receives the plan they paid for.
    const notedPlanCode = typeof subEntity?.notes?.planCode === 'string' ? subEntity.notes.planCode.toUpperCase() : null;
    const notedPlan = notedPlanCode
      ? await prisma.subscriptionPlan.findUnique({ where: { code: notedPlanCode } })
      : null;
    const applyNotedPlan = async (id: string) => {
      if (!notedPlan) return;
      await prisma.companySubscription.updateMany({
        where: { companyId: id },
        data: { planId: notedPlan.id, ...(subEntity?.id && { razorpaySubscriptionId: subEntity.id }) },
      });
      await prisma.company.update({
        where: { id },
        data: { plan: planTierForCode(notedPlan.code) as any },
      });
    };

    if (companyId) {
      const now = new Date();

      switch (eventType) {
        case 'subscription.authenticated': {
          // Only a trial-autopay subscription (billing starts at a future start_at) puts the
          // workspace in TRIAL. A "Pay now" subscription is charged straight away and is
          // made ACTIVE by the verify call and the activated/charged webhooks, which can
          // arrive before this one, so here it must not touch status or period.
          const startAt = typeof subEntity?.start_at === 'number' ? new Date(subEntity.start_at * 1000) : null;
          const trialFlag = subEntity?.notes?.isTrialAutopay;
          const isTrialMandate =
            trialFlag === 'true' || (trialFlag === undefined && startAt !== null && startAt > now);

          if (isTrialMandate) {
            const trialEnd = startAt ?? new Date(now.getTime() + TRIAL_PERIOD_DAYS * 86_400_000);
            // A paid (ACTIVE) subscription is never moved back to TRIAL by a late delivery.
            await prisma.companySubscription.updateMany({
              where: { companyId, status: { not: 'ACTIVE' } },
              data: {
                status: 'TRIAL',
                trialEndsAt: trialEnd,
                currentPeriodStart: now,
                currentPeriodEnd: trialEnd,
                cancelAtPeriodEnd: false,
                cancelledAt: null,
              },
            });
          }
          await applyNotedPlan(companyId);
          await prisma.subscriptionAuditLog.create({
            data: {
              companyId,
              action: 'WEBHOOK_MANDATE_AUTHENTICATED',
              newStatus: isTrialMandate ? 'TRIAL' : 'UNCHANGED',
              reason: isTrialMandate
                ? 'Razorpay subscription.authenticated: UPI/Card mandate authenticated for recurring billing after the trial.'
                : 'Razorpay subscription.authenticated: mandate authenticated for an immediate (Pay now) subscription; status is set by the payment.',
            },
          });
          break;
        }

        case 'subscription.activated': {
          await prisma.companySubscription.updateMany({
            where: { companyId },
            data: {
              status: 'ACTIVE',
              currentPeriodStart: subEntity?.current_start ? new Date(subEntity.current_start * 1000) : now,
              currentPeriodEnd: subEntity?.current_end ? new Date(subEntity.current_end * 1000) : new Date(now.getTime() + 30 * 86_400_000),
              cancelAtPeriodEnd: false,
              cancelledAt: null,
            },
          });
          await applyNotedPlan(companyId);
          await prisma.subscriptionAuditLog.create({
            data: {
              companyId,
              action: 'WEBHOOK_SUBSCRIPTION_ACTIVATED',
              newStatus: 'ACTIVE',
              reason: 'Razorpay subscription.activated webhook event processed.',
            },
          });
          break;
        }

        case 'subscription.charged': {
          const amount = paymentEntity?.amount ? Math.round(paymentEntity.amount / 100) : 0;
          const paymentId = paymentEntity?.id;
          const invoiceId = paymentEntity?.invoice_id;

          const companySub = await prisma.companySubscription.findUnique({
            where: { companyId },
          });

          if (companySub) {
            // Update period end
            const newPeriodEnd = subEntity?.current_end
              ? new Date(subEntity.current_end * 1000)
              : new Date(now.getTime() + 30 * 86_400_000);

            await prisma.companySubscription.update({
              where: { id: companySub.id },
              data: {
                status: 'ACTIVE',
                currentPeriodEnd: newPeriodEnd,
                gracePeriodEndsAt: null,
              },
            });
            await applyNotedPlan(companyId);

            // Idempotent payment recording
            if (paymentId) {
              await prisma.paymentHistory.upsert({
                where: { razorpayPaymentId: paymentId },
                create: {
                  companyId,
                  subscriptionId: companySub.id,
                  razorpayPaymentId: paymentId,
                  razorpayInvoiceId: invoiceId || null,
                  amount,
                  currency: paymentEntity?.currency || 'INR',
                  status: 'SUCCESS',
                  paymentMethod: paymentEntity?.method || null,
                  paidAt: now,
                },
                update: {
                  status: 'SUCCESS',
                  paidAt: now,
                },
              });
            }

            await prisma.subscriptionAuditLog.create({
              data: {
                companyId,
                subscriptionId: companySub.id,
                action: 'WEBHOOK_SUBSCRIPTION_CHARGED',
                newStatus: 'ACTIVE',
                reason: `Recurring subscription charged successfully. Payment: ${paymentId}`,
                metadata: { paymentId, amount },
              },
            });
          }
          break;
        }

        case 'subscription.pending': {
          await prisma.companySubscription.updateMany({
            where: { companyId },
            data: { status: 'PAST_DUE' },
          });
          break;
        }

        case 'subscription.halted': {
          const graceEnd = new Date(now.getTime() + GRACE_PERIOD_DAYS * 86_400_000);
          await prisma.companySubscription.updateMany({
            where: { companyId },
            data: {
              status: 'HALTED',
              gracePeriodEndsAt: graceEnd,
            },
          });
          await prisma.subscriptionAuditLog.create({
            data: {
              companyId,
              action: 'WEBHOOK_SUBSCRIPTION_HALTED',
              newStatus: 'HALTED',
              reason: 'Razorpay subscription halted due to repeated payment failures.',
            },
          });
          break;
        }

        case 'subscription.cancelled': {
          await prisma.companySubscription.updateMany({
            where: { companyId },
            data: {
              status: 'CANCELLED',
              cancelAtPeriodEnd: true,
              cancelledAt: now,
            },
          });
          await prisma.subscriptionAuditLog.create({
            data: {
              companyId,
              action: 'WEBHOOK_SUBSCRIPTION_CANCELLED',
              newStatus: 'CANCELLED',
              reason: 'Razorpay subscription.cancelled event received.',
            },
          });
          break;
        }

        case 'subscription.completed': {
          await prisma.companySubscription.updateMany({
            where: { companyId },
            data: { status: 'COMPLETED' },
          });
          break;
        }

        case 'payment.failed': {
          const paymentId = paymentEntity?.id;
          const errorMsg =
            paymentEntity?.error_description ||
            paymentEntity?.error_reason ||
            'Payment charge failed';

          if (paymentId) {
            await prisma.paymentHistory.upsert({
              where: { razorpayPaymentId: paymentId },
              create: {
                companyId,
                razorpayPaymentId: paymentId,
                amount: paymentEntity?.amount ? Math.round(paymentEntity.amount / 100) : 0,
                currency: paymentEntity?.currency || 'INR',
                status: 'FAILED',
                errorMessage: errorMsg,
              },
              update: {
                status: 'FAILED',
                errorMessage: errorMsg,
              },
            });
          }

          // Trigger grace period if active
          const sub = await prisma.companySubscription.findUnique({ where: { companyId } });
          if (sub && sub.status === 'ACTIVE') {
            const graceEnd = new Date(now.getTime() + GRACE_PERIOD_DAYS * 86_400_000);
            await prisma.companySubscription.update({
              where: { id: sub.id },
              data: {
                status: 'PAST_DUE',
                gracePeriodEndsAt: graceEnd,
              },
            });
          }

          await prisma.subscriptionAuditLog.create({
            data: {
              companyId,
              action: 'WEBHOOK_PAYMENT_FAILED',
              newStatus: 'PAST_DUE',
              reason: `Payment failed: ${errorMsg}`,
              metadata: { paymentId, error: errorMsg },
            },
          });
          break;
        }
      }
    }

    // Mark event successfully processed
    await prisma.razorpayWebhookEvent.update({
      where: { eventId },
      data: {
        status: 'PROCESSED',
        processedAt: new Date(),
      },
    });

    return { status: 'PROCESSED', eventType };
  } catch (processingErr: any) {
    await prisma.razorpayWebhookEvent.update({
      where: { eventId },
      data: {
        status: 'FAILED',
        error: processingErr?.message || String(processingErr),
      },
    });
    throw processingErr;
  }
}

/**
 * Super Admin manual override for subscription status or plan.
 * Does NOT generate fake payment records.
 */
export async function superAdminOverrideSubscription(
  prisma: PrismaClient,
  companyId: string,
  options: {
    status: SubscriptionStatus;
    planCode: string;
    reason: string;
    adminUserId: string;
    extendDays?: number;
  }
): Promise<{ success: boolean; newStatus: SubscriptionStatus }> {
  await ensureDefaultPlans(prisma);

  const plan = await prisma.subscriptionPlan.findUnique({
    where: { code: options.planCode.toUpperCase() },
  });

  if (!plan) {
    throw new Error(`Plan code ${options.planCode} is not recognized.`);
  }

  const now = new Date();
  const extendDays = options.extendDays || 30;
  const newPeriodEnd = new Date(now.getTime() + extendDays * 86_400_000);

  const current = await prisma.companySubscription.findUnique({ where: { companyId } });

  const updated = await prisma.companySubscription.upsert({
    where: { companyId },
    create: {
      companyId,
      planId: plan.id,
      status: options.status,
      currentPeriodStart: now,
      currentPeriodEnd: options.status === 'ACTIVE' ? newPeriodEnd : undefined,
      trialEndsAt: options.status === 'TRIAL' ? newPeriodEnd : undefined,
    },
    update: {
      planId: plan.id,
      status: options.status,
      currentPeriodEnd: options.status === 'ACTIVE' ? newPeriodEnd : undefined,
      trialEndsAt: options.status === 'TRIAL' ? newPeriodEnd : undefined,
    },
  });

  // Keep Company plan in sync
  await prisma.company.update({
    where: { id: companyId },
    data: { plan: planTierForCode(plan.code) as any },
  });

  // Record audit log
  await prisma.subscriptionAuditLog.create({
    data: {
      companyId,
      subscriptionId: updated.id,
      changedById: options.adminUserId,
      action: 'SUPER_ADMIN_MANUAL_OVERRIDE',
      previousStatus: current?.status,
      newStatus: options.status,
      reason: options.reason || 'Manual Super Admin administrative override.',
      metadata: {
        planCode: plan.code,
        extendDays,
      },
    },
  });

  return { success: true, newStatus: updated.status };
}

