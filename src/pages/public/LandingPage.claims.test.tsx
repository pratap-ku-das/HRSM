import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LandingPage } from './LandingPage';

// The public site must not present invented social proof or certifications. These were removed
// on 2026-12-06: made-up testimonials, a fake customer-logo strip, a "+2k" users badge, a 4.9★
// rating in the structured data, a Bengaluru office that does not exist, and "SOC-2" wording
// without a SOC 2 audit. Real customer quotes may come back later, but only with permission.
const noop = () => undefined;
const landingHtml = () =>
  renderToStaticMarkup(<LandingPage onNavigateToLogin={noop} onNavigateToRegister={noop} onNavigateToApp={noop} />);
const indexHtml = () => readFileSync(resolve(__dirname, '../../../index.html'), 'utf8');

describe('public site makes no invented claims', () => {
  it('shows no fabricated testimonials, customer logos or user counts', () => {
    const html = landingHtml();
    for (const invented of ['Meera Iyer', 'Arjun Malhotra', 'Kavya Reddy', 'Rohit Shah', 'finbox', 'PIXELCRAFT', 'northstar', 'WAVEFORM', 'kernl.', '+2k', 'Loved by growing teams', 'Illustrative customer feedback', '24/7 SLA', 'account manager']) {
      expect(html).not.toContain(invented);
    }
  });

  it('names only the real Bhubaneswar location', () => {
    const html = landingHtml();
    expect(html).toContain('Bhubaneswar');
    expect(html).not.toMatch(/Bengaluru|Bangalore/i);
  });

  it('does not claim SOC 2 or publish a rating in search-engine data', () => {
    expect(landingHtml()).not.toMatch(/SOC[- ]?2/i);
    const index = indexHtml();
    expect(index).not.toMatch(/SOC[- ]?2/i);
    expect(index).not.toMatch(/aggregateRating|ratingValue|reviewCount/);
  });
});
