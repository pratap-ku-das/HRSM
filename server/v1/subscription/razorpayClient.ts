import crypto from 'node:crypto';
import Razorpay from 'razorpay';

export type SubscriptionPlanCode =
  | 'STARTER'
  | 'GROWTH'
  | 'BUSINESS'
  | 'STARTER_YEARLY'
  | 'GROWTH_YEARLY'
  | 'BUSINESS_YEARLY';

export interface RazorpayPlanConfig {
  code: SubscriptionPlanCode | string;
  name: string;
  monthlyPrice: number; // in INR (effective monthly price)
  yearlyPrice?: number; // total annual price in INR
  originalPrice?: number; // pre-discount price in INR
  discountPercent?: number; // discount percentage e.g. 20
  offerTag?: string; // e.g. "Limited Time 20% Launch Offer"
  billingCycle: 'monthly' | 'yearly';
  razorpayPlanId?: string;
  description: string;
  features: string[];
}

export const OFFICIAL_PLANS: Record<string, RazorpayPlanConfig> = {
  STARTER: {
    code: 'STARTER',
    name: 'Starter',
    monthlyPrice: 299,
    billingCycle: 'monthly',
    razorpayPlanId: 'plan_TuuMdHpeaiEYC5',
    description: 'Ideal for early-stage companies streamlining core people operations.',
    features: [
      'Up to 25 employees',
      'Employee Directory & Profile Management',
      'Attendance & Leave Tracking',
      'Indian Statutory Payroll (EPF, ESI, TDS)',
      'Employee Self-Service Mobile & Web',
      'Standard Support'
    ]
  },
  GROWTH: {
    code: 'GROWTH',
    name: 'Growth',
    monthlyPrice: 799,
    billingCycle: 'monthly',
    razorpayPlanId: 'plan_TuuMdUMEYueayb',
    description: 'Complete workforce administration, automation, and compliance for expanding teams.',
    features: [
      'Up to 100 employees',
      'Everything in Starter',
      'Face-Auth Attendance & Geofencing',
      'Multi-Stage Approval Workflows',
      'Expense Reimbursements & Claims',
      'Recruitment & Applicant Tracking (ATS)',
      'Priority Email & Chat Support'
    ]
  },
  BUSINESS: {
    code: 'BUSINESS',
    name: 'Business',
    monthlyPrice: 1199,
    billingCycle: 'monthly',
    razorpayPlanId: 'plan_TuuMdgt8dsZOyu',
    description: 'Advanced governance, audit trails, and multi-branch management for enterprises.',
    features: [
      'Unlimited employees',
      'Everything in Growth',
      'SOC-2 Compliant System & Audit Trails',
      'Multi-Location Branches & Cost Centers',
      'Performance Review & OKR Cycles',
      'Statutory Compliance Reminders & Automation',
      'Dedicated Account Manager & 24/7 SLA'
    ]
  },
  STARTER_YEARLY: {
    code: 'STARTER_YEARLY',
    name: 'Starter Annual',
    monthlyPrice: 266, // ~₹3,199 / 12
    yearlyPrice: 3199,
    originalPrice: 3999,
    discountPercent: 20,
    offerTag: 'Limited Time 20% Launch Offer',
    billingCycle: 'yearly',
    razorpayPlanId: 'plan_U8MZuQvBsfnoHT',
    description: 'Annual workforce management with limited-time 20% launch discount (Save ₹800).',
    features: [
      'Up to 25 employees',
      'Everything in Starter Monthly',
      '365 Days Guaranteed Access',
      'Limited Time 20% Discount (₹3,999 -> ₹3,199/yr)',
      'Employee Directory & Profile Management',
      'Attendance & Leave Tracking',
      'Indian Statutory Payroll (EPF, ESI, TDS)',
      'Employee Self-Service Mobile & Web',
      'Standard Support'
    ]
  },
  GROWTH_YEARLY: {
    code: 'GROWTH_YEARLY',
    name: 'Growth Annual',
    monthlyPrice: 666, // ~₹7,999 / 12
    yearlyPrice: 7999,
    originalPrice: 9999,
    discountPercent: 20,
    offerTag: 'Limited Time 20% Launch Offer',
    billingCycle: 'yearly',
    razorpayPlanId: 'plan_U8MZutvs9Z6sNN',
    description: 'Complete annual workforce administration with limited-time 20% launch discount (Save ₹2,000).',
    features: [
      'Up to 100 employees',
      'Everything in Growth Monthly',
      '365 Days Guaranteed Access',
      'Limited Time 20% Discount (₹9,999 -> ₹7,999/yr)',
      'Face-Auth Attendance & Geofencing',
      'Multi-Stage Approval Workflows',
      'Expense Reimbursements & Claims',
      'Recruitment & Applicant Tracking (ATS)',
      'Priority Email & Chat Support'
    ]
  },
  BUSINESS_YEARLY: {
    code: 'BUSINESS_YEARLY',
    name: 'Business Annual',
    monthlyPrice: 999, // ~₹11,999 / 12
    yearlyPrice: 11999,
    originalPrice: 14999,
    discountPercent: 20,
    offerTag: 'Limited Time 20% Launch Offer',
    billingCycle: 'yearly',
    razorpayPlanId: 'plan_U8Ma3bZXVieMnw',
    description: 'Enterprise governance and multi-branch scale with limited-time 20% launch discount (Save ₹3,000).',
    features: [
      'Unlimited employees',
      'Everything in Business Monthly',
      '365 Days Guaranteed Access',
      'Limited Time 20% Discount (₹14,999 -> ₹11,999/yr)',
      'SOC-2 Compliant System & Audit Trails',
      'Multi-Location Branches & Cost Centers',
      'Performance Review & OKR Cycles',
      'Statutory Compliance Reminders & Automation',
      'Dedicated Account Manager & 24/7 SLA'
    ]
  }
};

export class RazorpayService {
  private client: Razorpay | null = null;
  private keyId: string;
  private keySecret: string;
  private webhookSecret: string;

  constructor() {
    this.keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
    this.keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    this.webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();

    if (this.keyId && this.keySecret) {
      try {
        this.client = new Razorpay({
          key_id: this.keyId,
          key_secret: this.keySecret,
        });
      } catch (err: any) {
        console.error('[RAZORPAY_INIT_ERROR] Failed to initialize Razorpay client:', err?.message || err);
      }
    }
  }

  public isConfigured(): boolean {
    return Boolean(this.keyId && this.keySecret);
  }

  public getKeyId(): string {
    return this.keyId;
  }

  public getClient(): Razorpay | null {
    return this.client;
  }

  public getWebhookSecret(): string {
    return this.webhookSecret;
  }

  /**
   * Resolves the configured Razorpay Plan ID for a plan code.
   */
  public getPlanIdForCode(code: string): string | undefined {
    const upper = code.toUpperCase();
    const envVal =
      upper === 'STARTER'
        ? process.env.RAZORPAY_PLAN_STARTER?.trim()
        : upper === 'GROWTH'
        ? process.env.RAZORPAY_PLAN_GROWTH?.trim()
        : upper === 'BUSINESS'
        ? process.env.RAZORPAY_PLAN_BUSINESS?.trim()
        : upper === 'STARTER_YEARLY'
        ? process.env.RAZORPAY_PLAN_STARTER_YEARLY?.trim()
        : upper === 'GROWTH_YEARLY'
        ? process.env.RAZORPAY_PLAN_GROWTH_YEARLY?.trim()
        : upper === 'BUSINESS_YEARLY'
        ? process.env.RAZORPAY_PLAN_BUSINESS_YEARLY?.trim()
        : undefined;

    if (envVal && envVal.startsWith('plan_')) {
      return envVal;
    }
    return OFFICIAL_PLANS[upper]?.razorpayPlanId;
  }

  /**
   * Cryptographically verifies Razorpay Webhook signature using HMAC-SHA256 with the raw request body.
   */
  public verifyWebhookSignature(rawBody: string | Buffer, signature: string, secretOverride?: string): boolean {
    const secret = secretOverride || this.webhookSecret;
    if (!signature || !secret) {
      return false;
    }
    try {
      const payload = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(payload)
        .digest('hex');

      return crypto.timingSafeEqual(
        Buffer.from(signature, 'utf8'),
        Buffer.from(expectedSignature, 'utf8')
      );
    } catch (err) {
      return false;
    }
  }

  /**
   * Cryptographically verifies Razorpay Checkout Payment signature for Subscriptions.
   * Signature formula for subscriptions:
   * hmac_sha256(razorpay_payment_id + "|" + razorpay_subscription_id, secret)
   */
  public verifySubscriptionPaymentSignature(
    paymentId: string,
    subscriptionId: string,
    signature: string
  ): boolean {
    if (!paymentId || !subscriptionId || !signature || !this.keySecret) {
      return false;
    }
    try {
      const payload = `${paymentId}|${subscriptionId}`;
      const expectedSignature = crypto
        .createHmac('sha256', this.keySecret)
        .update(payload)
        .digest('hex');

      return crypto.timingSafeEqual(
        Buffer.from(signature, 'utf8'),
        Buffer.from(expectedSignature, 'utf8')
      );
    } catch {
      return false;
    }
  }

  /**
   * Cryptographically verifies Razorpay Order Payment signature.
   * Formula: hmac_sha256(razorpay_order_id + "|" + razorpay_payment_id, secret)
   */
  public verifyOrderPaymentSignature(
    orderId: string,
    paymentId: string,
    signature: string
  ): boolean {
    if (!orderId || !paymentId || !signature || !this.keySecret) {
      return false;
    }
    try {
      const payload = `${orderId}|${paymentId}`;
      const expectedSignature = crypto
        .createHmac('sha256', this.keySecret)
        .update(payload)
        .digest('hex');

      return crypto.timingSafeEqual(
        Buffer.from(signature, 'utf8'),
        Buffer.from(expectedSignature, 'utf8')
      );
    } catch {
      return false;
    }
  }
}

export const razorpayService = new RazorpayService();

