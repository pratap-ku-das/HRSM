import { describe, expect, it } from 'vitest';
import { billingActionFor } from './billingActions';

describe('billingActionFor', () => {
  it('lets a trial customer with an autopay mandate cancel it (previously only "Setup UPI Autopay" was shown)', () => {
    expect(billingActionFor({ status: 'TRIAL', cancelAtPeriodEnd: false, razorpaySubscriptionId: 'sub_1' })).toBe('cancel-trial-autopay');
  });

  it('offers autopay setup to a trial customer without a mandate', () => {
    expect(billingActionFor({ status: 'TRIAL', cancelAtPeriodEnd: false, razorpaySubscriptionId: null })).toBe('setup-autopay');
  });

  it('offers renewal cancellation to an active paid customer', () => {
    expect(billingActionFor({ status: 'ACTIVE', cancelAtPeriodEnd: false, razorpaySubscriptionId: 'sub_1' })).toBe('cancel-renewal');
  });

  it('does not offer resume once the Razorpay mandate is cancelled (the server refuses it)', () => {
    expect(billingActionFor({ status: 'TRIAL', cancelAtPeriodEnd: true, razorpaySubscriptionId: 'sub_1' })).toBe('mandate-cancelled');
    expect(billingActionFor({ status: 'ACTIVE', cancelAtPeriodEnd: true, razorpaySubscriptionId: 'sub_1' })).toBe('mandate-cancelled');
  });

  it('offers resume when a cancellation is scheduled without a Razorpay mandate', () => {
    expect(billingActionFor({ status: 'ACTIVE', cancelAtPeriodEnd: true, razorpaySubscriptionId: null })).toBe('resume');
  });

  it('offers nothing for expired or halted subscriptions', () => {
    expect(billingActionFor({ status: 'EXPIRED', cancelAtPeriodEnd: false, razorpaySubscriptionId: 'sub_1' })).toBe('none');
    expect(billingActionFor({ status: 'HALTED', cancelAtPeriodEnd: false, razorpaySubscriptionId: 'sub_1' })).toBe('none');
  });
});
