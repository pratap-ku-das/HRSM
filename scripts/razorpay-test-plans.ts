/**
 * Creates (or finds) Razorpay TEST-mode plans matching OFFICIAL_PLANS and prints the
 * RAZORPAY_PLAN_* lines to put in a local .env.
 *
 * Usage:  npx tsx scripts/razorpay-test-plans.ts
 *
 * Refuses to run with live keys: RAZORPAY_KEY_ID must start with rzp_test_. Running it
 * twice reuses the plans it created the first time (matched by name, amount and period).
 * Prints no secrets.
 */
import 'dotenv/config';
import Razorpay from 'razorpay';
import { OFFICIAL_PLANS } from '../server/v1/subscription/razorpayClient.js';

const ENV_NAME: Record<string, string> = {
  STARTER: 'RAZORPAY_PLAN_STARTER',
  GROWTH: 'RAZORPAY_PLAN_GROWTH',
  BUSINESS: 'RAZORPAY_PLAN_BUSINESS',
  STARTER_YEARLY: 'RAZORPAY_PLAN_STARTER_YEARLY',
  GROWTH_YEARLY: 'RAZORPAY_PLAN_GROWTH_YEARLY',
  BUSINESS_YEARLY: 'RAZORPAY_PLAN_BUSINESS_YEARLY',
};

const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
if (!keyId.startsWith('rzp_test_') || !keySecret) {
  console.error('REFUSED: RAZORPAY_KEY_ID must be a test key (rzp_test_...) with its secret. Nothing was created.');
  process.exit(1);
}

const rzp = new Razorpay({ key_id: keyId, key_secret: keySecret });

async function main() {
  const existing: any[] = [];
  for (let skip = 0; ; skip += 100) {
    const page: any = await rzp.plans.all({ count: 100, skip });
    existing.push(...(page.items || []));
    if (!page.items || page.items.length < 100) break;
  }

  const lines: string[] = [];
  for (const [code, envName] of Object.entries(ENV_NAME)) {
    const plan = OFFICIAL_PLANS[code];
    if (!plan) throw new Error(`OFFICIAL_PLANS has no ${code}`);
    const yearly = plan.billingCycle === 'yearly';
    const amount = Math.round((yearly ? plan.yearlyPrice! : plan.monthlyPrice) * 100);
    const period = yearly ? 'yearly' : 'monthly';
    const name = `OrbitHR ${plan.name} (${period}) [TEST]`;

    let found = existing.find(p => p.period === period && p.interval === 1 && p.item?.name === name && p.item?.amount === amount);
    if (!found) {
      found = await rzp.plans.create({
        period,
        interval: 1,
        item: { name, amount, currency: 'INR', description: plan.description },
        notes: { planCode: code, environment: 'test' },
      } as any);
      console.log(`created ${code.padEnd(16)} ${found.id}  ₹${amount / 100} ${period}`);
    } else {
      console.log(`reused  ${code.padEnd(16)} ${found.id}  ₹${amount / 100} ${period}`);
    }
    lines.push(`${envName}="${found.id}"`);
  }

  console.log('\nPut these in your local .env (replacing the live plan IDs):');
  console.log(lines.join('\n'));
}

main().catch(err => {
  console.error('FAILED:', err?.error?.description || err?.message || err);
  process.exit(1);
});
