/**
 * Business facts shown on the public legal pages (/terms, /privacy, /refund-policy,
 * /shipping-policy, /contact). Keep these accurate: Razorpay, customers and regulators
 * rely on them. Change a fact here, not in the page text.
 */
export const LEGAL = {
  productName: 'OrbitHR',
  businessName: 'BalajiOne Enterprises',
  websiteUrl: 'https://hr.balajione.dev',
  city: 'Bhubaneswar',
  state: 'Odisha',
  country: 'India',
  supportEmail: 'support@balajione.dev',
  contactEmail: 'contact@balajione.dev',
  phoneDisplay: '+91 9348532113',
  phoneHref: 'tel:+919348532113',

  /** Published under the DPDP Act, 2023 and the IT (SPDI) Rules, 2011. */
  grievanceOfficer: {
    name: 'Pratap Kumar Das',
    email: 'support@balajione.dev',
  },

  /** Not GST-registered: listed prices are the full amount charged; no GST is added. */
  gstRegistered: false,

  /** Where customer workspace data is stored. */
  dataRegion: 'Amazon Web Services (AWS), Stockholm region (eu-north-1), Sweden',

  trialDays: 14,
  /** Days of continued access after a failed renewal (matches GRACE_PERIOD_DAYS on the server). */
  gracePeriodDays: 7,
  /** Working days to refund a duplicate or erroneous charge. */
  erroneousChargeRefundWorkingDays: 7,
  /** Days to complete a verified workspace data deletion request. */
  deletionRequestDays: 30,
  /** Days to resolve a grievance after receipt. */
  grievanceResolutionDays: 30,
  /** Days of notice before a price change applies to an existing subscription. */
  priceChangeNoticeDays: 30,

  courtsCity: 'Bhubaneswar, Odisha',
  effectiveDate: '6 December 2026',
} as const;

export const LEGAL_PAGES = [
  { slug: 'terms', path: '/terms', title: 'Terms & Conditions' },
  { slug: 'privacy', path: '/privacy', title: 'Privacy Policy' },
  { slug: 'refund-policy', path: '/refund-policy', title: 'Cancellation & Refund Policy' },
  { slug: 'shipping-policy', path: '/shipping-policy', title: 'Shipping & Delivery Policy' },
  { slug: 'contact', path: '/contact', title: 'Contact Us' },
] as const;

export type LegalSlug = (typeof LEGAL_PAGES)[number]['slug'];

/** Returns the legal page for a URL path, tolerating a trailing slash. */
export function legalPageForPath(pathname: string) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return LEGAL_PAGES.find((page) => page.path === normalized) ?? null;
}
