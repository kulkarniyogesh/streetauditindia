import { RULES } from "../taxonomy";
import type { Severity } from "../taxonomy";
import type { TaxonomyRules } from "../taxonomy";

const SEVERITY_ORDER: Record<Severity, number> = { low: 0, medium: 1, high: 2 };
const SEVERITY_BY_ORDER: Severity[] = ["low", "medium", "high"];

export function maxSeverity(a: Severity, b: Severity): Severity {
  return SEVERITY_ORDER[a] >= SEVERITY_ORDER[b] ? a : b;
}

export function maxSeverityOf(values: readonly Severity[]): Severity {
  return values.reduce<Severity>((acc, value) => maxSeverity(acc, value), "low");
}

export function escalateSeverity(severity: Severity, steps = 1): Severity {
  const next = Math.min(SEVERITY_ORDER.high, SEVERITY_ORDER[severity] + steps);
  return SEVERITY_BY_ORDER[next];
}

/** Higher means more severe; handy for descending sorts. */
export function severityRank(severity: Severity): number {
  return SEVERITY_ORDER[severity];
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Normalises a bbox to x, y, width, height inside [0,1]. */
export function normalizeBbox(
  bbox: readonly [number, number, number, number],
): [number, number, number, number] {
  const [rawX, rawY, rawW, rawH] = bbox;
  const x = clamp01(rawX);
  const y = clamp01(rawY);
  const w = Math.min(clamp01(rawW), 1 - x);
  const h = Math.min(clamp01(rawH), 1 - y);
  return [x, y, w, h];
}

export function bboxAreaShare(bbox: readonly [number, number, number, number]): number {
  const [, , w, h] = normalizeBbox(bbox);
  return clamp01(w * h);
}

/**
 * < 3% of the frame -> low, 3-8% -> medium, > 8% -> high.
 * Thresholds come from shared/taxonomy.json so product can tune them once.
 */
export function severityFromAreaShare(areaShare: number, rules: TaxonomyRules = RULES): Severity {
  const share = clamp01(areaShare);
  if (share < rules.areaShare.lowBelow) return "low";
  if (share <= rules.areaShare.mediumMax) return "medium";
  return "high";
}

/**
 * Severity for one detector class in one frame.
 *
 * When a bbox area is available it drives severity exactly as specified:
 * < 3% low, 3-8% medium, > 8% high. `baseSeverity` is the fallback for
 * detections that arrive without geometry. A class seen at least
 * `escalateAtCount` times in the frame escalates one level, capped at high.
 */
export function severityForDetection(
  input: { areaShare?: number; count: number; baseSeverity: Severity },
  rules: TaxonomyRules = RULES,
): Severity {
  const base =
    input.areaShare === undefined
      ? input.baseSeverity
      : severityFromAreaShare(input.areaShare, rules);
  if (input.count >= rules.escalateAtCount) {
    return escalateSeverity(base, rules.escalationSteps);
  }
  return base;
}
