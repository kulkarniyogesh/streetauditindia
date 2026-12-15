import rawTaxonomy from "../../shared/taxonomy.json";

export type Severity = "low" | "medium" | "high";
export type Backing = "detector" | "checklist";
export type CategoryId =
  | "road_surface"
  | "footpath_surface"
  | "garbage"
  | "footpath_obstruction"
  | "walkability"
  | "cycling"
  | "signage";

export const CATEGORY_IDS: readonly CategoryId[] = [
  "road_surface",
  "footpath_surface",
  "garbage",
  "footpath_obstruction",
  "walkability",
  "cycling",
  "signage",
];

export interface DetectorClassDef {
  id: string;
  subtype: string;
  baseSeverity: Severity;
}

export interface IssueSubtypeDef {
  id: string;
  titleKey: string;
  descriptionKey: string;
  recommendationKey: string;
  baseSeverity: Severity;
}

export interface ChecklistOptionFinding {
  subtype: string;
  severity: Severity;
}

export interface ChecklistOptionDef {
  value: string;
  labelKey: string;
  finding?: ChecklistOptionFinding;
}

export interface ChecklistQuestionDef {
  id: string;
  labelKey: string;
  options: ChecklistOptionDef[];
}

export interface CategoryDef {
  id: CategoryId;
  backedBy: Backing;
  labelKey: string;
  baseSeverity: Severity;
  detectorClasses: DetectorClassDef[];
  issueSubtypes: IssueSubtypeDef[];
  checklist: ChecklistQuestionDef[];
}

export interface TaxonomyRules {
  scoreThreshold: number;
  areaShare: { lowBelow: number; mediumMax: number };
  escalateAtCount: number;
  escalationSteps: number;
  recommendationLimit: number;
}

export interface Taxonomy {
  schemaVersion: string;
  rules: TaxonomyRules;
  categories: CategoryDef[];
}

/**
 * Single source of truth for categories, detector classes, checklist questions
 * and severity thresholds. Parsed by the web app now and by the Android port
 * later, so the JSON -- not this file -- is authoritative.
 */
export const TAXONOMY = rawTaxonomy as unknown as Taxonomy;
export const CATEGORIES = TAXONOMY.categories;
export const RULES = TAXONOMY.rules;

const categoryIndex = new Map<string, CategoryDef>(CATEGORIES.map((c) => [c.id, c]));
const subtypeIndex = new Map<string, IssueSubtypeDef>();
const detectorClassIndex = new Map<
  string,
  { category: CategoryDef; detectorClass: DetectorClassDef; subtype: IssueSubtypeDef }
>();

for (const category of CATEGORIES) {
  for (const subtype of category.issueSubtypes) {
    subtypeIndex.set(`${category.id}:${subtype.id}`, subtype);
  }
  for (const detectorClass of category.detectorClasses) {
    const subtype = subtypeIndex.get(`${category.id}:${detectorClass.subtype}`);
    if (subtype) {
      detectorClassIndex.set(detectorClass.id, { category, detectorClass, subtype });
    }
  }
}

export function getCategory(id: string): CategoryDef | undefined {
  return categoryIndex.get(id);
}

export function getSubtype(categoryId: string, subtypeId: string): IssueSubtypeDef | undefined {
  return subtypeIndex.get(`${categoryId}:${subtypeId}`);
}

export function getSubtypeByCategory(categoryId: string): IssueSubtypeDef[] {
  return getCategory(categoryId)?.issueSubtypes ?? [];
}

export function getDetectorClass(classId: string) {
  return detectorClassIndex.get(classId);
}

export function getDetectorClasses() {
  return [...detectorClassIndex.keys()];
}

export function getChecklistCategories(): CategoryDef[] {
  return CATEGORIES.filter((c) => c.checklist.length > 0);
}

export function categoryOrder(id: string): number {
  const index = CATEGORY_IDS.indexOf(id as CategoryId);
  return index === -1 ? CATEGORY_IDS.length : index;
}

/**
 * Structural validation for the JSON contract. Tests call this directly; the
 * module also asserts it at load so a malformed taxonomy fails fast rather
 * than producing half-empty reports.
 */
export function validateTaxonomy(taxonomy: Taxonomy = TAXONOMY): string[] {
  const problems: string[] = [];

  if (!taxonomy || typeof taxonomy !== "object") {
    return ["taxonomy is not an object"];
  }
  if (taxonomy.categories.length !== CATEGORY_IDS.length) {
    problems.push(
      `expected ${CATEGORY_IDS.length} categories, found ${taxonomy.categories.length}`,
    );
  }

  const seenCategories = new Set<string>();
  for (const category of taxonomy.categories) {
    if (!CATEGORY_IDS.includes(category.id)) {
      problems.push(`unknown category id: ${category.id}`);
    }
    if (seenCategories.has(category.id)) {
      problems.push(`duplicate category id: ${category.id}`);
    }
    seenCategories.add(category.id);

    if (!category.labelKey) problems.push(`${category.id}: missing labelKey`);
    if (category.backedBy === "detector" && category.detectorClasses.length === 0) {
      problems.push(`${category.id}: detector-backed category has no detector classes`);
    }
    if (category.backedBy === "checklist" && category.checklist.length === 0) {
      problems.push(`${category.id}: checklist-backed category has no questions`);
    }

    const subtypes = new Set<string>();
    for (const subtype of category.issueSubtypes) {
      if (subtypes.has(subtype.id)) {
        problems.push(`${category.id}: duplicate subtype ${subtype.id}`);
      }
      subtypes.add(subtype.id);
      if (!subtype.titleKey || !subtype.descriptionKey || !subtype.recommendationKey) {
        problems.push(`${category.id}:${subtype.id}: incomplete string keys`);
      }
    }

    const seenClasses = new Set<string>();
    for (const detectorClass of category.detectorClasses) {
      if (seenClasses.has(detectorClass.id)) {
        problems.push(`${category.id}: duplicate detector class ${detectorClass.id}`);
      }
      seenClasses.add(detectorClass.id);
      if (!subtypes.has(detectorClass.subtype)) {
        problems.push(
          `${category.id}:${detectorClass.id}: unknown subtype ${detectorClass.subtype}`,
        );
      }
    }

    const seenQuestions = new Set<string>();
    for (const question of category.checklist) {
      if (seenQuestions.has(question.id)) {
        problems.push(`${category.id}: duplicate question ${question.id}`);
      }
      seenQuestions.add(question.id);
      if (!question.labelKey) problems.push(`${category.id}:${question.id}: missing labelKey`);
      if (question.options.length === 0) {
        problems.push(`${category.id}:${question.id}: no options`);
      }
      const seenValues = new Set<string>();
      for (const option of question.options) {
        if (seenValues.has(option.value)) {
          problems.push(`${category.id}:${question.id}: duplicate option ${option.value}`);
        }
        seenValues.add(option.value);
        if (option.finding && !subtypes.has(option.finding.subtype)) {
          problems.push(
            `${category.id}:${question.id}:${option.value}: unknown subtype ${option.finding.subtype}`,
          );
        }
      }
    }
  }

  for (const required of CATEGORY_IDS) {
    if (!seenCategories.has(required)) problems.push(`missing category: ${required}`);
  }

  const { scoreThreshold, areaShare, escalateAtCount, recommendationLimit } = taxonomy.rules;
  if (!(scoreThreshold > 0 && scoreThreshold < 1)) {
    problems.push("rules.scoreThreshold must be between 0 and 1");
  }
  if (!(areaShare.lowBelow > 0 && areaShare.lowBelow < areaShare.mediumMax)) {
    problems.push("rules.areaShare thresholds are inconsistent");
  }
  if (!(escalateAtCount >= 2)) problems.push("rules.escalateAtCount must be >= 2");
  if (!(recommendationLimit >= 1)) problems.push("rules.recommendationLimit must be >= 1");

  return problems;
}

const problems = validateTaxonomy();
if (problems.length > 0) {
  throw new Error(`Invalid taxonomy.json:\n- ${problems.join("\n- ")}`);
}
