import type { SubscriptionStatusOverview } from '../../types';

/**
 * Which subscription control the Billing page offers.
 *
 * - `cancel-renewal`: paid and active; cancelling stops renewal at the end of the paid period.
 * - `cancel-trial-autopay`: in trial with a Razorpay autopay mandate; cancelling revokes the
 *   mandate now so the first charge at the end of the trial never happens.
 * - `setup-autopay`: in trial without a mandate yet.
 * - `resume`: cancellation scheduled and no Razorpay mandate to restore, so it can be resumed.
 * - `mandate-cancelled`: cancellation scheduled and the Razorpay mandate has been cancelled; the
 *   server refuses a resume (a new checkout is needed), so no resume button is offered.
 * - `none`: nothing to offer (expired, halted, etc.).
 */
export type BillingAction =
  | 'cancel-renewal'
  | 'cancel-trial-autopay'
  | 'setup-autopay'
  | 'resume'
  | 'mandate-cancelled'
  | 'none';

type Overview = Pick<SubscriptionStatusOverview, 'status' | 'cancelAtPeriodEnd' | 'razorpaySubscriptionId'>;

export function billingActionFor(overview: Overview | null | undefined): BillingAction {
  const status = overview?.status || 'TRIAL';
  const hasMandate = Boolean(overview?.razorpaySubscriptionId);

  if (overview?.cancelAtPeriodEnd) return hasMandate ? 'mandate-cancelled' : 'resume';
  if (status === 'ACTIVE') return 'cancel-renewal';
  if (status === 'TRIAL') return hasMandate ? 'cancel-trial-autopay' : 'setup-autopay';
  return 'none';
}
