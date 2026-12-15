import { describe, expect, test } from "bun:test";
import { buildReport } from "../src/lib/report/builder";
import { mapDetectionsToFindings } from "../src/lib/report/builder";
import { createTranslator } from "../src/lib/i18n";
import { RULES } from "../src/lib/taxonomy";
import type { ChecklistAnswer } from "../src/lib/report/types";

const AT = "2026-12-14T09:00:00.000Z";

function pothole(x: number, y: number, w: number, h: number, score = 0.9) {
  return { classId: "pothole", score, bbox: [x, y, w, h] as [number, number, number, number] };
}

describe("deterministic assembly", () => {
  test("same input yields a byte-identical report", () => {
    const input = {
      detections: [
        pothole(0.1, 0.1, 0.4, 0.25),
        { classId: "litter_pile", score: 0.8, bbox: [0.6, 0.6, 0.1, 0.1] as const },
      ],
      answers: [
        {
          categoryId: "walkability" as const,
          questionId: "lighting",
          value: "poor",
        },
      ],
      location: { lat: 19.07609, lng: 72.877426, address: "Mumbai" },
      locale: "en" as const,
      generatedAt: AT,
    };
    const a = JSON.stringify(buildReport(input));
    const b = JSON.stringify(buildReport(input));
    expect(a).toBe(b);
  });

  test("only generatedAt differs when the clock differs", () => {
    const base = {
      detections: [pothole(0.1, 0.1, 0.1, 0.1)],
      answers: [],
      locale: "en" as const,
    };
    const a = buildReport({ ...base, generatedAt: AT });
    const b = buildReport({ ...base, generatedAt: "2026-12-14T10:00:00.000Z" });
    expect(a.generatedAt).not.toBe(b.generatedAt);
    expect(JSON.stringify({ ...a, generatedAt: undefined })).toBe(
      JSON.stringify({ ...b, generatedAt: undefined }),
    );
  });

  test("emits the legacy required fields", () => {
    const report = buildReport({ generatedAt: AT });
    expect(report.summary).toBeTruthy();
    expect(report.severity).toBe("low");
    expect(report.categories).toEqual([]);
    expect(report.issues).toEqual([]);
    expect(report.recommendations).toEqual([]);
    expect(report.evidence).toEqual({ detector: 0, checklist: 0 });
    expect(report.schemaVersion).toBe("1.0.0");
    expect(report.locale).toBe("en");
  });
});

describe("detector mapping", () => {
  test(`score below ${RULES.scoreThreshold} is ignored`, () => {
    const findings = mapDetectionsToFindings(
      [pothole(0.1, 0.1, 0.5, 0.5, 0.3499)],
      createTranslator("en"),
    );
    expect(findings).toHaveLength(0);
  });

  test("score at the threshold is accepted", () => {
    const findings = mapDetectionsToFindings(
      [pothole(0.1, 0.1, 0.5, 0.5, RULES.scoreThreshold)],
      createTranslator("en"),
    );
    expect(findings).toHaveLength(1);
  });

  test("unknown classes are ignored", () => {
    const findings = mapDetectionsToFindings(
      [{ classId: "traffic_cone", score: 0.99, bbox: [0, 0, 0.5, 0.5] }],
      createTranslator("en"),
    );
    expect(findings).toHaveLength(0);
  });

  test("small, medium and large boxes produce low, medium and high", () => {
    const severityFor = (w: number, h: number) =>
      buildReport({ detections: [pothole(0.1, 0.1, w, h)], generatedAt: AT }).issues[0].severity;
    expect(severityFor(0.1, 0.1)).toBe("low"); // 1%
    expect(severityFor(0.25, 0.2)).toBe("medium"); // 5%
    expect(severityFor(0.5, 0.2)).toBe("high"); // 10%
  });

  test("three boxes of one class escalate one level", () => {
    const report = buildReport({
      detections: [
        pothole(0.1, 0.1, 0.1, 0.1),
        pothole(0.3, 0.1, 0.1, 0.1),
        pothole(0.5, 0.1, 0.1, 0.1),
      ],
      generatedAt: AT,
    });
    expect(report.issues).toHaveLength(1);
    expect(report.issues[0].severity).toBe("medium");
  });

  test("classes sharing a subtype merge into one finding", () => {
    const report = buildReport({
      detections: [
        { classId: "crack", score: 0.8, bbox: [0.1, 0.1, 0.1, 0.1] },
        { classId: "alligator_crack", score: 0.8, bbox: [0.6, 0.6, 0.1, 0.1] },
      ],
      generatedAt: AT,
    });
    expect(report.issues).toHaveLength(1);
    const finding = report.findings?.[0];
    expect(finding?.subtype).toBe("cracking");
    expect(finding?.evidence).toHaveLength(2);
  });
});

describe("checklist integration and recommendations", () => {
  const answers: ChecklistAnswer[] = [
    { categoryId: "footpath_obstruction", questionId: "obstruction_type", value: "vendor_cart" },
    { categoryId: "walkability", questionId: "footpath_present", value: "no" },
    { categoryId: "walkability", questionId: "kerb_ramp", value: "missing" },
    { categoryId: "walkability", questionId: "crossing", value: "unmarked" },
    { categoryId: "walkability", questionId: "lighting", value: "poor" },
    { categoryId: "cycling", questionId: "bike_lane", value: "none" },
    { categoryId: "signage", questionId: "signal_condition", value: "not_working" },
  ];

  test("recommendations are unique and capped at the rule limit", () => {
    const report = buildReport({ answers, generatedAt: AT });
    expect(report.recommendations.length).toBe(RULES.recommendationLimit);
    expect(new Set(report.recommendations).size).toBe(report.recommendations.length);
    expect(report.issues.length).toBeGreaterThan(RULES.recommendationLimit);
  });

  test("checklist findings feed the overview", () => {
    const report = buildReport({ answers, generatedAt: AT });
    expect(report.evidence?.checklist).toBe(7);
    expect(report.severity).toBe("high");
    expect(report.categoryIds).toContain("walkability");
    expect(report.findings?.[0]?.severity).toBe("high");
  });

  test("answers are echoed for storage", () => {
    const report = buildReport({ answers, generatedAt: AT });
    expect(report.checklist).toHaveLength(answers.length);
  });

  test("no findings produces the localized no-issues summary", () => {
    const t = createTranslator("en");
    const report = buildReport({ generatedAt: AT });
    expect(report.summary.startsWith(t.t("summary.noIssues"))).toBe(true);
  });

  test("location is appended to the summary", () => {
    const report = buildReport({
      location: { lat: 19.07609, lng: 72.877426, address: "Mumbai" },
      generatedAt: AT,
    });
    expect(report.summary).toContain("Mumbai");
  });
});

describe("localized assembly", () => {
  test("switching locale changes strings but not structure", () => {
    const input = {
      detections: [pothole(0.1, 0.1, 0.25, 0.2)],
      answers: [{ categoryId: "walkability" as const, questionId: "lighting", value: "none" }],
      generatedAt: AT,
    };
    const en = buildReport({ ...input, locale: "en" });
    const hi = buildReport({ ...input, locale: "hi" });
    const mr = buildReport({ ...input, locale: "mr" });
    expect(hi.issues).toHaveLength(en.issues.length);
    expect(mr.issues).toHaveLength(en.issues.length);
    expect(hi.summary).not.toBe(en.summary);
    expect(mr.summary).not.toBe(en.summary);
    expect(hi.issues[0].title).not.toBe(en.issues[0].title);
    expect(mr.issues[0].title).not.toBe(en.issues[0].title);
    expect(hi.locale).toBe("hi");
    expect(mr.locale).toBe("mr");
  });

  test("unknown locale strings fall back to English", () => {
    const report = buildReport({ locale: "en-IN", generatedAt: AT });
    expect(report.locale).toBe("en");
  });
});
