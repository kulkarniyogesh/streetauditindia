import {
  CATEGORIES,
  RULES,
  TAXONOMY,
  categoryOrder,
  getCategory,
  getDetectorClass,
  getSubtype,
} from "../taxonomy";
import type { CategoryId, Severity } from "../taxonomy";
import {
  bboxAreaShare,
  maxSeverity,
  maxSeverityOf,
  normalizeBbox,
  severityForDetection,
  severityRank,
} from "./severity";
import type {
  ChecklistAnswer,
  DetectorDetection,
  Evidence,
  Finding,
  Report,
  ReportLocation,
} from "./types";
import { createTranslator, resolveLocale, type Locale } from "../i18n";
import { evaluateChecklist } from "../checklist/evaluate";

export interface BuildReportInput {
  /** Raw detector output. Empty/absent until the on-device model is wired. */
  detections?: readonly DetectorDetection[];
  answers?: readonly ChecklistAnswer[];
  location?: ReportLocation | null;
  locale?: Locale | string | null;
  /** Injectable for deterministic tests; defaults to now. */
  generatedAt?: string;
}

interface ClassGroup {
  classId: string;
  detections: { areaShare: number; score: number; bbox: [number, number, number, number] }[];
}

function groupDetections(detections: readonly DetectorDetection[]): ClassGroup[] {
  const groups = new Map<string, ClassGroup>();
  for (const detection of detections) {
    if (!Number.isFinite(detection.score) || detection.score < RULES.scoreThreshold) {
      continue;
    }
    if (!getDetectorClass(detection.classId)) continue;
    const bbox = normalizeBbox(detection.bbox);
    const areaShare = bboxAreaShare(bbox);
    const group = groups.get(detection.classId) ?? {
      classId: detection.classId,
      detections: [],
    };
    group.detections.push({ areaShare, score: detection.score, bbox });
    groups.set(detection.classId, group);
  }
  return [...groups.values()];
}

/**
 * Detector output -> findings. One finding per issue subtype; classes that
 * share a subtype (crack + alligator cracking) merge here.
 */
export function mapDetectionsToFindings(
  detections: readonly DetectorDetection[],
  t: ReturnType<typeof createTranslator>,
): Finding[] {
  const findings = new Map<string, Finding>();

  for (const group of groupDetections(detections)) {
    const mapped = getDetectorClass(group.classId);
    if (!mapped) continue;
    const { category, detectorClass, subtype } = mapped;

    const best = group.detections.reduce((acc, item) =>
      item.areaShare > acc.areaShare ? item : acc,
    );
    const bestScore = Math.max(...group.detections.map((d) => d.score));
    const severity = severityForDetection({
      areaShare: best.areaShare,
      count: group.detections.length,
      baseSeverity: detectorClass.baseSeverity,
    });

    const evidence: Evidence = {
      source: "detector",
      classId: detectorClass.id,
      confidence: Number(bestScore.toFixed(4)),
      bbox: best.bbox,
      areaShare: Number(best.areaShare.toFixed(6)),
      count: group.detections.length,
    };

    const key = `${category.id}:${subtype.id}`;
    const existing = findings.get(key);
    if (existing) {
      existing.severity = maxSeverity(existing.severity, severity);
      existing.evidence.push(evidence);
      continue;
    }

    findings.set(key, {
      categoryId: category.id,
      subtype: subtype.id,
      severity,
      title: t.t(subtype.titleKey),
      description: t.t(subtype.descriptionKey),
      recommendationKey: subtype.recommendationKey,
      evidence: [evidence],
    });
  }

  return [...findings.values()];
}

/** Merges detector and checklist findings that describe the same subtype. */
export function mergeFindings(findings: readonly Finding[]): Finding[] {
  const merged = new Map<string, Finding>();
  for (const finding of findings) {
    const key = `${finding.categoryId}:${finding.subtype}`;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, { ...finding, evidence: finding.evidence.map((e) => ({ ...e })) });
      continue;
    }
    existing.severity = maxSeverity(existing.severity, finding.severity);
    existing.evidence.push(...finding.evidence.map((e) => ({ ...e })));
  }
  return [...merged.values()];
}

export function sortFindings(findings: readonly Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) =>
      severityRank(b.severity) - severityRank(a.severity) ||
      categoryOrder(a.categoryId) - categoryOrder(b.categoryId) ||
      a.subtype.localeCompare(b.subtype),
  );
}

function formatLocation(location: ReportLocation): string {
  if (location.address) return location.address;
  return `${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}`;
}

/**
 * Deterministic report assembly: detector findings + checklist findings ->
 * localized prose. There is no model in this path and no network call.
 */
export function buildReport(input: BuildReportInput = {}): Report {
  const rawLocale = input.locale;
  const locale: Locale =
    typeof rawLocale === "string" ? resolveLocale(rawLocale) : (rawLocale ?? "en");
  const t = createTranslator(locale);

  const detectorFindings = mapDetectionsToFindings(input.detections ?? [], t);
  const checklistFindings = evaluateChecklist(input.answers ?? [], t);
  const findings = sortFindings(mergeFindings([...detectorFindings, ...checklistFindings]));

  const presentCategories = new Set<CategoryId>(findings.map((f) => f.categoryId));
  const categoryIds = CATEGORIES.map((c) => c.id).filter((id) => presentCategories.has(id));

  const overall: Severity = findings.length
    ? maxSeverityOf(findings.map((f) => f.severity))
    : "low";

  const summaryParts: string[] = [];
  if (findings.length === 0) {
    summaryParts.push(t.t("summary.noIssues"));
  } else {
    summaryParts.push(
      t.t("summary.withIssues", {
        count: findings.length,
        categoryCount: categoryIds.length,
        topIssue: findings[0].title,
        severity: t.t(`severity.${findings[0].severity}`),
      }),
    );
  }
  if (input.location) {
    summaryParts.push(t.t("summary.location", { location: formatLocation(input.location) }));
  }

  const seenRecommendations = new Set<string>();
  const recommendations: string[] = [];
  for (const finding of findings) {
    if (!finding.recommendationKey || seenRecommendations.has(finding.recommendationKey)) {
      continue;
    }
    seenRecommendations.add(finding.recommendationKey);
    recommendations.push(t.t(finding.recommendationKey));
    if (recommendations.length >= RULES.recommendationLimit) break;
  }

  const categoryLabels = new Map<CategoryId, string>(
    categoryIds.map((id) => [id, t.t(getCategory(id)!.labelKey)]),
  );

  return {
    summary: summaryParts.join(" "),
    severity: overall,
    categories: categoryIds.map((id) => categoryLabels.get(id)!),
    issues: findings.map((finding) => ({
      title: finding.title,
      description: finding.description,
      category: categoryLabels.get(finding.categoryId)!,
      categoryId: finding.categoryId,
      severity: finding.severity,
    })),
    recommendations,
    evidence: {
      detector: detectorFindings.length,
      checklist: checklistFindings.length,
    },
    checklist: (input.answers ?? []).map((answer) => ({ ...answer })),
    locale,
    schemaVersion: TAXONOMY.schemaVersion,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    categoryIds,
    findings: findings.map((finding) => ({
      ...finding,
      evidence: finding.evidence.map((evidence) => ({ ...evidence })),
    })),
  };
}

/** Utility used by tests and the dev harness. */
export function recommendationCount(report: Report): number {
  return report.recommendations.length;
}

export function subtypeKeys() {
  return CATEGORIES.flatMap((category) =>
    category.issueSubtypes.map((subtype) => ({
      categoryId: category.id,
      subtypeId: subtype.id,
      recommendationKey: subtype.recommendationKey,
    })),
  );
}

export function subtypeFor(categoryId: string, subtypeId: string) {
  return getSubtype(categoryId, subtypeId);
}
