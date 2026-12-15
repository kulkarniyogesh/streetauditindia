import { describe, expect, test } from "bun:test";
import en from "../shared/strings/en.json";
import {
  CATEGORIES,
  CATEGORY_IDS,
  RULES,
  getChecklistCategories,
  getDetectorClass,
  validateTaxonomy,
} from "../src/lib/taxonomy";

describe("taxonomy contract", () => {
  test("validates with no problems", () => {
    expect(validateTaxonomy()).toEqual([]);
  });

  test("declares the seven product categories in order", () => {
    expect(CATEGORY_IDS).toEqual([
      "road_surface",
      "footpath_surface",
      "garbage",
      "footpath_obstruction",
      "walkability",
      "cycling",
      "signage",
    ]);
    expect(CATEGORIES.map((c) => c.id)).toEqual([...CATEGORY_IDS]);
  });

  test("detector-backed categories are the first three", () => {
    expect(CATEGORIES.filter((c) => c.backedBy === "detector").map((c) => c.id)).toEqual([
      "road_surface",
      "footpath_surface",
      "garbage",
    ]);
    expect(getChecklistCategories().map((c) => c.id)).toEqual([
      "footpath_obstruction",
      "walkability",
      "cycling",
      "signage",
    ]);
  });

  test("every detector class resolves to its subtype", () => {
    for (const category of CATEGORIES) {
      for (const detectorClass of category.detectorClasses) {
        const resolved = getDetectorClass(detectorClass.id);
        expect(resolved).toBeDefined();
        expect(resolved?.category.id).toBe(category.id);
        expect(resolved?.subtype.id).toBe(detectorClass.subtype);
      }
    }
  });

  test("severity rules match the agreed defaults", () => {
    expect(RULES.scoreThreshold).toBeCloseTo(0.35, 10);
    expect(RULES.areaShare).toEqual({ lowBelow: 0.03, mediumMax: 0.08 });
    expect(RULES.escalateAtCount).toBeGreaterThanOrEqual(3);
    expect(RULES.recommendationLimit).toBe(5);
  });

  test("every referenced string key exists in English", () => {
    const table = en as Record<string, string>;
    for (const category of CATEGORIES) {
      expect(table[category.labelKey]).toBeTruthy();
      for (const subtype of category.issueSubtypes) {
        expect(table[subtype.titleKey]).toBeTruthy();
        expect(table[subtype.descriptionKey]).toBeTruthy();
        expect(table[subtype.recommendationKey]).toBeTruthy();
      }
      for (const question of category.checklist) {
        expect(table[question.labelKey]).toBeTruthy();
        for (const option of question.options) {
          expect(table[option.labelKey]).toBeTruthy();
        }
      }
    }
  });

  test("every checklist finding points at a subtype in the same category", () => {
    for (const category of CATEGORIES) {
      const subtypes = new Set(category.issueSubtypes.map((s) => s.id));
      for (const question of category.checklist) {
        for (const option of question.options) {
          if (option.finding) expect(subtypes.has(option.finding.subtype)).toBe(true);
        }
      }
    }
  });
});
