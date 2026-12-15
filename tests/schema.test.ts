import { describe, expect, test } from "bun:test";
import schema from "../shared/schema/report.schema.json";
import { buildReport } from "../src/lib/report/builder";
import { createMockDetections } from "../src/lib/detector/adapter";

const AT = "2026-12-14T09:00:00.000Z";

describe("report schema", () => {
  test("declares the legacy fields as required and the additive ones as optional", () => {
    expect(schema.required).toEqual([
      "summary",
      "severity",
      "categories",
      "issues",
      "recommendations",
    ]);
    for (const optional of [
      "evidence",
      "checklist",
      "locale",
      "schemaVersion",
      "generatedAt",
      "categoryIds",
      "findings",
    ]) {
      expect(schema.properties).toHaveProperty(optional);
      expect(schema.required).not.toContain(optional);
    }
  });

  test("a generated report only uses declared properties", () => {
    const report = buildReport({
      detections: createMockDetections(),
      answers: [{ categoryId: "walkability", questionId: "lighting", value: "poor" }],
      locale: "en",
      generatedAt: AT,
    });
    for (const key of Object.keys(report)) {
      expect(schema.properties).toHaveProperty(key);
    }
    expect(schema.required.every((key) => key in report)).toBe(true);
  });

  test("severity values stay inside the schema enum", () => {
    const report = buildReport({ detections: createMockDetections(), generatedAt: AT });
    expect(schema.$defs.severity.enum).toContain(report.severity);
    for (const issue of report.issues) {
      expect(schema.$defs.severity.enum).toContain(issue.severity);
    }
  });
});
