// brand.test.ts - src/config/brand.ts: legal URLs point at the published docs/web pages,
// and missing company details are reported (they must be filled in before release; the
// list printed here is the to-do for the owner).
import { existsSync } from 'fs';
import { join } from 'path';
import { BRAND, COMPANY, LEGAL_URLS, missingBrandFields } from '../src/config/brand';

describe('brand config', () => {
  it('links to legal pages that exist in docs/web', () => {
    for (const url of Object.values(LEGAL_URLS)) {
      expect(url.startsWith(`${BRAND.legalBaseUrl}/`)).toBe(true);
      const file = url.slice(BRAND.legalBaseUrl.length + 1);
      expect(existsSync(join(__dirname, '..', 'docs', 'web', file))).toBe(true);
    }
  });

  it('uses https for the legal pages (Google Play requirement)', () => {
    expect(BRAND.legalBaseUrl.startsWith('https://')).toBe(true);
  });

  it('reports every required field that is still empty', () => {
    const empty = { name: null, address: null, country: null, representative: null, register: null, vatId: null };
    expect(missingBrandFields(empty, { ...BRAND, supportEmail: null, privacyEmail: null })).toEqual([
      'company.name',
      'company.address',
      'company.country',
      'company.representative',
      'supportEmail',
      'privacyEmail',
    ]);
    const full = { ...empty, name: 'Owl Apps', address: ['Street 1', '12345 City'], country: 'Germany', representative: 'A. Owner' };
    expect(missingBrandFields(full, { ...BRAND, supportEmail: 'help@example.com', privacyEmail: 'privacy@example.com' })).toEqual([]);
    expect(missingBrandFields({ ...full, address: [] }, { ...BRAND, supportEmail: 'a@b.c', privacyEmail: 'a@b.c' })).toEqual(['company.address']);
  });

  it('lists what the owner still has to fill in', () => {
    // Not a failure: release readiness is tracked in PROGRESS.md. Printed for visibility.
    const missing = missingBrandFields(COMPANY, BRAND);
    if (missing.length > 0) console.info(`brand.ts still needs: ${missing.join(', ')}`);
    expect(Array.isArray(missing)).toBe(true);
  });
});
