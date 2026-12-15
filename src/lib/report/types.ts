import type { CategoryId, Severity } from "../taxonomy";
import type { Locale } from "../i18n";

export type { CategoryId, Severity };

export type EvidenceSource = "detector" | "checklist";

export interface Evidence {
  source: EvidenceSource;
  classId?: string;
  confidence?: number;
  /** Normalised x, y, width, height in [0,1]. */
  bbox?: [number, number, number, number];
  areaShare?: number;
  count?: number;
  questionId?: string;
  optionValue?: string;
}

export interface Finding {
  categoryId: CategoryId;
  subtype: string;
  severity: Severity;
  title: string;
  description: string;
  recommendationKey?: string;
  evidence: Evidence[];
}

export interface ChecklistAnswer {
  categoryId: CategoryId;
  questionId: string;
  value: string;
}

/** Output of the (future) on-device detector. Normalised coordinates. */
export interface DetectorDetection {
  classId: string;
  score: number;
  bbox: [number, number, number, number];
}

export interface ReportIssue {
  title: string;
  description: string;
  category: string;
  categoryId?: CategoryId;
  severity: Severity;
}

/**
 * The five original fields are required and keep `src/routes/index.tsx` and
 * `src/lib/social-sharing.ts` compiling unchanged. Everything after them is
 * additive metadata.
 */
export interface Report {
  summary: string;
  severity: Severity;
  categories: string[];
  issues: ReportIssue[];
  recommendations: string[];
  evidence?: { detector: number; checklist: number };
  checklist?: ChecklistAnswer[];
  locale?: Locale;
  schemaVersion?: string;
  generatedAt?: string;
  categoryIds?: CategoryId[];
  findings?: Finding[];
}

export interface ReportLocation {
  lat: number;
  lng: number;
  address?: string;
}
