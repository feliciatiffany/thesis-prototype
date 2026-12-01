import { useState } from "react";
import { RestartButton } from "../components/RestartButton.tsx";
import { TRUST_ITEMS } from "../config.ts";
import { useStudy } from "../store/useStudy.ts";

/**
 * Quick ratings after the decision: trust in the assistant, and in the marks
 * when the condition shows them. The workload sliders are left out of the quick
 * test and saved as blank.
 */
const QUICK_ITEMS = TRUST_ITEMS.filter((item) => item.id === "trust_ai" || item.id === "trust_markers");

export function QuestionnaireScreen() {
  const condition = useStudy((state) => state.scenarioConditions[state.scenarioIndex] ?? "A");
  const submitQuestionnaire = useStudy((state) => state.submitQuestionnaire);
  const [trust, setTrust] = useState<Record<string, number | null>>({ trust_ai: null, trust_markers: null });
  const items = QUICK_ITEMS.filter(
    (item) => !("conditions" in item) || item.conditions.includes(condition as "B" | "C" | "D"),
  );
  const ready = items.every((item) => trust[item.id] != null);

  return (
    <main className="screen">
      <div className="screen-card">
        <h1 className="text-xl font-medium">{items.length > 1 ? "Two quick questions" : "One quick question"}</h1>
        <p className="mt-1 text-sm text-stone-600">1 is not at all, 7 is completely.</p>
        <form
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!ready) return;
            submitQuestionnaire({
              mental: null,
              performance: null,
              effort: null,
              frustration: null,
              trust_ai: trust.trust_ai ?? 1,
              trust_markers: condition === "A" ? null : (trust.trust_markers ?? null),
              would_use: null,
            });
          }}
        >
          {items.map((item) => (
            <fieldset key={item.id}>
              <legend className="text-sm">{item.label}</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5, 6, 7].map((score) => (
                  <label key={score} className="flex items-center gap-1 text-sm">
                    <input
                      type="radio"
                      name={item.id}
                      checked={trust[item.id] === score}
                      onChange={() => setTrust((current) => ({ ...current, [item.id]: score }))}
                    />
                    {score}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={!ready} className="primary">
              Finish
            </button>
            <RestartButton />
          </div>
        </form>
      </div>
    </main>
  );
}
