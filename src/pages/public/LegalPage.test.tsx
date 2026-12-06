import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LegalPage } from './LegalPage';
import { LEGAL, LEGAL_PAGES, legalPageForPath } from '../../config/legal';

const text = (slug: (typeof LEGAL_PAGES)[number]['slug']) =>
  renderToStaticMarkup(<LegalPage slug={slug} />)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/ ([,.])/g, '$1');

describe('public legal pages', () => {
  it('maps each policy URL to its page, tolerating a trailing slash, and nothing else', () => {
    expect(legalPageForPath('/terms')?.slug).toBe('terms');
    expect(legalPageForPath('/privacy/')?.slug).toBe('privacy');
    expect(legalPageForPath('/refund-policy')?.slug).toBe('refund-policy');
    expect(legalPageForPath('/shipping-policy')?.slug).toBe('shipping-policy');
    expect(legalPageForPath('/contact')?.slug).toBe('contact');
    expect(legalPageForPath('/')).toBeNull();
    expect(legalPageForPath('/activate')).toBeNull();
    expect(legalPageForPath('/terms-of-war')).toBeNull();
  });

  it.each(LEGAL_PAGES.map((p) => p.slug))('renders %s with its title, contact details and links to every policy', (slug) => {
    const html = renderToStaticMarkup(<LegalPage slug={slug} />);
    const body = text(slug);

    expect(body).toContain(LEGAL_PAGES.find((p) => p.slug === slug)!.title);
    expect(body).toContain(LEGAL.supportEmail);
    expect(body).toContain(LEGAL.businessName);
    for (const page of LEGAL_PAGES) expect(html).toContain(`href="${page.path}"`);
    expect(body).not.toMatch(/undefined|null|\[object Object\]/);
  });

  it('names the Grievance Officer on the privacy policy and contact page', () => {
    expect(text('privacy')).toContain(`${LEGAL.grievanceOfficer.name}, Grievance Officer`);
    expect(text('contact')).toContain(`${LEGAL.grievanceOfficer.name}, Grievance Officer`);
  });

  it('states the data location and GST status that billing actually applies', () => {
    expect(text('privacy')).toContain(LEGAL.dataRegion);
    // Checkout charges exactly the listed price; the terms must not promise added or included GST.
    expect(LEGAL.gstRegistered).toBe(false);
    expect(text('terms')).toContain('is not registered under GST, so no GST is charged');
  });

  it('describes the no-partial-refund policy with a refund route for erroneous charges', () => {
    const refunds = text('refund-policy');
    expect(refunds).toContain('not refundable, in full or in part');
    expect(refunds).toContain('Duplicate or erroneous charges');
    expect(refunds).toContain(`within ${LEGAL.erroneousChargeRefundWorkingDays} working days`);
  });
});
