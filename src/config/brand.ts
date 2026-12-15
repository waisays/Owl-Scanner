// brand.ts - The ONLY place for the company behind Owl Scanner: name, legal (Impressum)
// details, contact emails and the public legal page URLs. The About screen, the settings
// and paywall footers, the register screen and the store listing (BRAND.md) read from here.
//
// NEEDS ME: the fields set to null below must be filled in by the owner before release.
// While a field is null the app does not invent anything: it hides that line and the About
// screen says that the company details are not complete yet. A jest test
// (__tests__/brand.test.ts) lists the missing fields.

export type CompanyInfo = {
  /** Legal name, e.g. "Example Apps GmbH" or the owner's full name for a sole trader. */
  name: string | null;
  /** Street, postcode and city (one line per array entry). */
  address: readonly string[] | null;
  country: string | null;
  /** Person legally responsible (managing director / owner). */
  representative: string | null;
  /** Commercial register court and number, if registered. */
  register: string | null;
  /** VAT identification number, if any. */
  vatId: string | null;
};

// NEEDS ME: fill in, then run `npm test` (brand test) and update docs/web placeholders.
export const COMPANY: CompanyInfo = {
  name: null,
  address: null,
  country: null,
  representative: null,
  register: null,
  vatId: null,
};

export const BRAND = {
  appName: 'Owl Scanner',
  /** Family name for future products ("<product> by <company>", see BRAND.md). */
  productLine: 'Owl',
  // NEEDS ME: mailboxes that someone reads (support and privacy requests).
  supportEmail: null as string | null,
  privacyEmail: null as string | null,
  /** Where docs/web is published (PocketBase pb_public, backend/SETUP.md step 11). */
  legalBaseUrl: 'https://owl.pdfsimpler.com',
} as const;

export const LEGAL_URLS = {
  privacy: `${BRAND.legalBaseUrl}/privacy.html`,
  terms: `${BRAND.legalBaseUrl}/terms.html`,
  deleteAccount: `${BRAND.legalBaseUrl}/delete-account.html`,
} as const;

/** Names of the brand fields that still need the owner's input. */
export function missingBrandFields(company: CompanyInfo = COMPANY, brand: typeof BRAND = BRAND): string[] {
  const missing: string[] = [];
  // register and vatId are optional by law for many small businesses, so not required here.
  for (const key of ['name', 'address', 'country', 'representative'] as const) {
    const value = company[key];
    if (value === null || (Array.isArray(value) ? value.length === 0 : String(value).trim() === '')) missing.push(`company.${key}`);
  }
  if (!brand.supportEmail) missing.push('supportEmail');
  if (!brand.privacyEmail) missing.push('privacyEmail');
  return missing;
}
