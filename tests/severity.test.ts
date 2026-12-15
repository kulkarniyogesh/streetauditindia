import { describe, expect, test } from "bun:test";
import {
  bboxAreaShare,
  clamp01,
  escalateSeverity,
  maxSeverityOf,
  normalizeBbox,
  severityForDetection,
  severityFromAreaShare,
} from "../src/lib/report/severity";
import { RULES } from "../src/lib/taxonomy";

describe("severityFromAreaShare", () => {
  test("below 3% of the frame is low", () => {
    expect(severityFromAreaShare(0)).toBe("low");
    expect(severityFromAreaShare(0.0299)).toBe("low");
  });

  test("3% to 8% inclusive is medium", () => {
    expect(severityFromAreaShare(0.03)).toBe("medium");
    expect(severityFromAreaShare(0.05)).toBe("medium");
    expect(severityFromAreaShare(0.08)).toBe("medium");
  });

  test("above 8% is high", () => {
    expect(severityFromAreaShare(0.0801)).toBe("high");
    expect(severityFromAreaShare(1)).toBe("high");
  });

  test("clamps out-of-range and non-finite values", () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(Number.NaN)).toBe(0);
  });
});

describe("severityForDetection", () => {
  test("area share wins over base severity", () => {
    expect(severityForDetection({ areaShare: 0.01, count: 1, baseSeverity: "medium" })).toBe("low");
  });

  test("base severity is only used when geometry is missing", () => {
    expect(severityForDetection({ count: 1, baseSeverity: "high" })).toBe("high");
    expect(severityForDetection({ count: 1, baseSeverity: "low" })).toBe("low");
  });

  test("three boxes of one class escalate one level", () => {
    expect(
      severityForDetection({
        areaShare: 0.01,
        count: RULES.escalateAtCount,
        baseSeverity: "low",
      }),
    ).toBe("medium");
  });

  test("escalation is capped at high", () => {
    expect(severityForDetection({ areaShare: 0.5, count: 10, baseSeverity: "high" })).toBe("high");
  });

  test("two boxes do not escalate", () => {
    expect(
      severityForDetection({
        areaShare: 0.01,
        count: RULES.escalateAtCount - 1,
        baseSeverity: "low",
      }),
    ).toBe("low");
  });
});

describe("bbox helpers", () => {
  test("normalizeBbox clamps to the frame", () => {
    expect(normalizeBbox([-0.2, -0.1, 2, 2])).toEqual([0, 0, 1, 1]);
  });

  test("bboxAreaShare multiplies width and height", () => {
    expect(bboxAreaShare([0, 0, 0.5, 0.2])).toBeCloseTo(0.1, 10);
  });
});

describe("severity ordering", () => {
  test("maxSeverityOf picks the highest", () => {
    expect(maxSeverityOf(["low", "high", "medium"])).toBe("high");
    expect(maxSeverityOf([])).toBe("low");
  });

  test("escalateSeverity never exceeds high", () => {
    expect(escalateSeverity("medium")).toBe("high");
    expect(escalateSeverity("high", 3)).toBe("high");
  });
});
