import { getCategory, getSubtype } from "../taxonomy";
import type { ChecklistAnswer, Finding } from "../report/types";
import { maxSeverity } from "../report/severity";
import type { Translator } from "../i18n";

/**
 * Turns checklist answers into findings. Only the last answer per
 * (category, question) is used, so changing "vendor cart" to "nothing" clears
 * the earlier finding. Unknown categories/questions/options are ignored, which
 * keeps old stored submissions readable after a taxonomy edit.
 */
export function evaluateChecklist(answers: readonly ChecklistAnswer[], t: Translator): Finding[] {
  const latest = new Map<string, ChecklistAnswer>();
  for (const answer of answers) {
    latest.set(`${answer.categoryId}:${answer.questionId}`, answer);
  }

  const findings = new Map<string, Finding>();

  for (const answer of latest.values()) {
    const category = getCategory(answer.categoryId);
    if (!category) continue;
    const question = category.checklist.find((q) => q.id === answer.questionId);
    if (!question) continue;
    const option = question.options.find((o) => o.value === answer.value);
    if (!option?.finding) continue;

    const subtype = getSubtype(category.id, option.finding.subtype);
    if (!subtype) continue;

    const key = `${category.id}:${subtype.id}`;
    const evidence = {
      source: "checklist" as const,
      questionId: question.id,
      optionValue: option.value,
    };

    const existing = findings.get(key);
    if (existing) {
      existing.severity = maxSeverity(existing.severity, option.finding.severity);
      existing.evidence.push(evidence);
      continue;
    }

    findings.set(key, {
      categoryId: category.id,
      subtype: subtype.id,
      severity: option.finding.severity,
      title: t.t(subtype.titleKey),
      description: t.t(subtype.descriptionKey),
      recommendationKey: subtype.recommendationKey,
      evidence: [evidence],
    });
  }

  return [...findings.values()];
}
