// plans.ts - The ONLY place that defines plan names, prices and limits. Screens, the
// usage counter and the billing layer read from here, so changing the offer means
// editing this file only.
//   Free:    every tool, up to FREE_DAILY_TASKS processing tasks per day, with ads
//   Owl Pro: unlimited tasks, no ads, billed monthly through the store
// A "task" is one processing action that produces a result (scan saved, PDF built, text
// read, translation, conversion ...). Browsing, viewing, searching and organising are free.

export type PlanId = 'free' | 'pro';

export const PRO_PLAN_NAME = 'Owl Pro';

/** Processing tasks per day on the free plan. */
export const FREE_DAILY_TASKS = 20;

export const PRO_PRICE = {
  amount: 4.99,
  /** ISO 4217 currency code. */
  currency: 'EUR',
  period: 'month',
} as const;

/** Store product id of the monthly subscription (Google Play Billing). */
export const PRO_PRODUCT_ID = 'owl_pro_monthly';

/** Price formatted for the given locale, e.g. "4,99 €" (de) or "€4.99" (en). */
export function formatProPrice(locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: PRO_PRICE.currency }).format(
      PRO_PRICE.amount,
    );
  } catch {
    // Very old Intl data: fall back to a plain, still correct notation.
    return `${PRO_PRICE.amount.toFixed(2)} ${PRO_PRICE.currency}`;
  }
}
