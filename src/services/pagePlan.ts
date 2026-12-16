// pagePlan.ts - The "Arrange pages" plan: which pages of a document go into the new PDF,
// in which order and turned by how much. Pure functions (no I/O) so the screen stays
// simple and the rules are unit tested. pdfTools.arrangePages turns a plan into a PDF.

export type Rotation = 0 | 90 | 180 | 270;

/** One page of the new PDF: `source` is the zero-based page of the original document. */
export type PlanItem = { source: number; rotation: Rotation };

/** Every page in its original order, not turned. */
export function initialPlan(pageCount: number): PlanItem[] {
  return Array.from({ length: Math.max(0, pageCount) }, (_, source) => ({ source, rotation: 0 }));
}

/** Moves the item at `index` by `delta` places; out-of-range moves change nothing. */
export function movePlanItem(plan: PlanItem[], index: number, delta: number): PlanItem[] {
  const to = index + delta;
  if (index < 0 || index >= plan.length || to < 0 || to >= plan.length) return plan;
  const next = [...plan];
  const [item] = next.splice(index, 1);
  next.splice(to, 0, item);
  return next;
}

/** Turns the item at `index` a quarter turn clockwise. */
export function rotatePlanItem(plan: PlanItem[], index: number): PlanItem[] {
  return plan.map((item, i) => (i === index ? { ...item, rotation: (((item.rotation + 90) % 360) as Rotation) } : item));
}

/** Leaves the item at `index` out of the new PDF. */
export function removePlanItem(plan: PlanItem[], index: number): PlanItem[] {
  return plan.filter((_, i) => i !== index);
}

/** True when the plan would make an exact copy (nothing moved, turned or removed). */
export function isUnchanged(plan: PlanItem[], pageCount: number): boolean {
  return plan.length === pageCount && plan.every((item, i) => item.source === i && item.rotation === 0);
}
