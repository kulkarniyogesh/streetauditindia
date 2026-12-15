import { describe, expect, test } from "bun:test";
import { evaluateChecklist } from "../src/lib/checklist/evaluate";
import { createTranslator } from "../src/lib/i18n";
import type { ChecklistAnswer } from "../src/lib/report/types";

const en = createTranslator("en");

describe("checklist evaluation", () => {
  test("maps an option to its subtype and severity", () => {
    const findings = evaluateChecklist(
      [
        {
          categoryId: "footpath_obstruction",
          questionId: "obstruction_type",
          value: "vendor_cart",
        },
      ],
      en,
    );
    expect(findings).toHaveLength(1);
    expect(findings[0].categoryId).toBe("footpath_obstruction");
    expect(findings[0].subtype).toBe("vendor_encroachment");
    expect(findings[0].severity).toBe("medium");
    expect(findings[0].title).toBeTruthy();
    expect(findings[0].description).toBeTruthy();
    expect(findings[0].recommendationKey).toBe("rec.vendor_encroachment");
    expect(findings[0].evidence[0]).toEqual({
      source: "checklist",
      questionId: "obstruction_type",
      optionValue: "vendor_cart",
    });
  });

  test("high-severity options keep their severity", () => {
    const findings = evaluateChecklist(
      [
        {
          categoryId: "footpath_obstruction",
          questionId: "path_passability",
          value: "blocked",
        },
      ],
      en,
    );
    expect(findings[0].subtype).toBe("path_fully_blocked");
    expect(findings[0].severity).toBe("high");
  });

  test("the latest answer per question wins", () => {
    const answers: ChecklistAnswer[] = [
      {
        categoryId: "footpath_obstruction",
        questionId: "obstruction_type",
        value: "vendor_cart",
      },
      { categoryId: "footpath_obstruction", questionId: "obstruction_type", value: "none" },
    ];
    expect(evaluateChecklist(answers, en)).toHaveLength(0);
  });

  test("skip options create no finding", () => {
    const findings = evaluateChecklist(
      [
        { categoryId: "walkability", questionId: "crossing", value: "marked" },
        { categoryId: "walkability", questionId: "lighting", value: "adequate" },
      ],
      en,
    );
    expect(findings).toHaveLength(0);
  });

  test("unknown categories, questions and options are ignored", () => {
    const findings = evaluateChecklist(
      [
        { categoryId: "road_surface", questionId: "nope", value: "x" },
        { categoryId: "walkability", questionId: "nope", value: "x" },
        { categoryId: "walkability", questionId: "lighting", value: "nope" },
      ],
      en,
    );
    expect(findings).toHaveLength(0);
  });

  test("findings are localized", () => {
    const answer: ChecklistAnswer = {
      categoryId: "walkability",
      questionId: "lighting",
      value: "none",
    };
    const english = evaluateChecklist([answer], en);
    const hindi = evaluateChecklist([answer], createTranslator("hi"));
    const marathi = evaluateChecklist([answer], createTranslator("mr"));
    expect(hindi[0].title).not.toBe(english[0].title);
    expect(marathi[0].title).not.toBe(english[0].title);
    expect(hindi[0].severity).toBe(english[0].severity);
  });
});
