import { Card } from "@/components/ui/card";
import { createTranslator, type Locale } from "@/lib/i18n";
import { getChecklistCategories } from "@/lib/taxonomy";
import type { ChecklistAnswer } from "@/lib/report/types";

interface ChecklistPanelProps {
  locale: Locale;
  answers: ChecklistAnswer[];
  onChange: (answers: ChecklistAnswer[]) => void;
}

/**
 * Renders the four checklist-backed categories directly from
 * shared/taxonomy.json. No model is involved; selecting an option creates a
 * finding through src/lib/checklist/evaluate.ts.
 */
export function ChecklistPanel({ locale, answers, onChange }: ChecklistPanelProps) {
  const t = createTranslator(locale);
  const categories = getChecklistCategories();

  const select = (categoryId: ChecklistAnswer["categoryId"], questionId: string, value: string) => {
    const current = answers.find(
      (answer) => answer.categoryId === categoryId && answer.questionId === questionId,
    );
    const next = answers.filter(
      (answer) => !(answer.categoryId === categoryId && answer.questionId === questionId),
    );
    // Tapping the selected option again clears it (skip).
    if (current?.value !== value) next.push({ categoryId, questionId, value });
    onChange(next);
  };

  return (
    <Card className="mt-4 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold">{t.t("checklist.heading")}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t.t("checklist.intro")}</p>
        </div>
      </div>

      <div className="mt-3 space-y-4">
        {categories.map((category) => (
          <section key={category.id}>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t.t(category.labelKey)}
            </h4>
            <div className="mt-2 space-y-3">
              {category.checklist.map((question) => {
                const selected = answers.find(
                  (answer) =>
                    answer.categoryId === category.id && answer.questionId === question.id,
                )?.value;
                return (
                  <div key={question.id}>
                    <div className="text-sm font-medium">{t.t(question.labelKey)}</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {question.options.map((option) => {
                        const isSelected = selected === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => select(category.id, question.id, option.value)}
                            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                              isSelected
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-input bg-background text-foreground/80 hover:bg-accent"
                            }`}
                          >
                            {t.t(option.labelKey)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </Card>
  );
}
