// plans.ts - The ONLY place that defines plan names, prices and limits. Screens, the
// usage counter and the billing layer read from here, so changing the offer means
// editing this file only.
//   Free:    every tool, up to FREE_DAILY_TASKS processing tasks per day, with ads
//   Owl Pro: unlimited tasks, no ads; paid monthly, yearly or once (lifetime) in the store
// A "task" is one processing action that produces a result (scan saved, PDF built, text
// read, translation, conversion ...). Browsing, viewing, searching and organising are free.

export type PlanId = 'free' | 'pro';

export const PRO_PLAN_NAME = 'Owl Pro';

/** Processing tasks per day on the free plan: about three scans, each saved and shared as PDF. */
export const FREE_DAILY_TASKS = 6;

/** How Owl Pro can be paid. The yearly plan is offered first. */
export type ProPeriod = 'year' | 'month' | 'lifetime';
export const PRO_PERIODS: readonly ProPeriod[] = ['year', 'month', 'lifetime'];

/** ISO 4217 code of the prices below (the store shows the user's own currency). */
export const PRO_CURRENCY = 'EUR';

/**
 * Store product id and our base price per plan. The product ids must exist in Play Console
 * with the same names and are copied into backend/pb_hooks/owl_lib.js (tested).
 * A free trial is NOT listed here: it is set up in the store and shown only if the store
 * offers it to this user.
 */
export const PRO_PLANS: Record<ProPeriod, { productId: string; amount: number }> = {
  year: { productId: 'owl_pro_yearly', amount: 29.99 },
  month: { productId: 'owl_pro_monthly', amount: 4.99 },
  lifetime: { productId: 'owl_pro_lifetime', amount: 59.99 },
};

/** Base price formatted for the given locale, e.g. "4,99 €" (de) or "€4.99" (en). */
export function formatProPrice(locale: string, period: ProPeriod = 'month'): string {
  const { amount } = PRO_PLANS[period];
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: PRO_CURRENCY }).format(amount);
  } catch {
    // Very old Intl data: fall back to a plain, still correct notation.
    return `${amount.toFixed(2)} ${PRO_CURRENCY}`;
  }
}
