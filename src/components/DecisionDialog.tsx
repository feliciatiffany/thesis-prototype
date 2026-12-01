import { useState } from "react";
import { RestartButton } from "./RestartButton.tsx";
import { scenarioById } from "../lib/data.ts";
import { useStudy } from "../store/useStudy.ts";
import type { BeliefValue } from "../types.ts";

const BELIEFS: BeliefValue[] = ["True", "False", "Not sure"];

/**
 * The quick decision: the choice, the one reason that mattered most, and
 * whether each key point is true. Kept short so a test takes a few minutes.
 */
export function DecisionDialog() {
  const order = useStudy((state) => state.scenarioOrder);
  const index = useStudy((state) => state.scenarioIndex);
  const closeDecision = useStudy((state) => state.closeDecision);
  const submitDecision = useStudy((state) => state.submitDecision);
  const scenario = scenarioById(order[index] ?? "");
  const [optionId, setOptionId] = useState("");
  const [reason, setReason] = useState("");
  const [beliefs, setBeliefs] = useState<Record<string, BeliefValue | "">>({});

  if (!scenario) return null;
  const keyClaims = scenario.claims.filter((claim) => claim.key_claim);
  const ready = optionId !== "" && reason !== "" && keyClaims.every((claim) => beliefs[claim.id]);

  return (
    <div className="fixed inset-0 z-30 overflow-y-auto bg-stone-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="decision-title"
        className="screen-card mx-auto my-4 max-w-[720px]"
      >
        <h2 id="decision-title" className="text-lg font-medium">
          {scenario.decision.prompt}
        </h2>

        <fieldset className="mt-4 flex flex-wrap gap-2">
          <legend className="sr-only">Your choice</legend>
          {scenario.decision.options.map((option) => (
            <label key={option.id} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2">
              <input
                type="radio"
                name="decision"
                value={option.id}
                checked={optionId === option.id}
                onChange={() => setOptionId(option.id)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </fieldset>

        <label className="mt-5 block">
          <span className="text-sm font-medium">What mattered most?</span>
          <select
            className="mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          >
            <option value="">Choose one</option>
            {scenario.claims.map((claim) => (
              <option key={claim.id} value={claim.id}>
                {claim.text}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="mt-5">
          <legend className="text-sm font-medium">True or false?</legend>
          <div className="mt-2 divide-y divide-stone-200 rounded-xl bg-white">
            {keyClaims.map((claim) => (
              <div key={claim.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">{claim.text}</span>
                <span className="flex gap-3" role="radiogroup" aria-label={claim.text}>
                  {BELIEFS.map((value) => (
                    <label key={value} className="flex items-center gap-1">
                      <input
                        type="radio"
                        name={`belief-${claim.id}`}
                        checked={beliefs[claim.id] === value}
                        onChange={() => setBeliefs((current) => ({ ...current, [claim.id]: value }))}
                      />
                      {value}
                    </label>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </fieldset>

        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-full bg-stone-900 px-4 py-2 text-sm text-white disabled:opacity-40"
            disabled={!ready}
            onClick={() =>
              submitDecision({
                optionId,
                reasonClaimIds: [reason],
                otherReason: "",
                beliefs: keyClaims.map((claim) => ({
                  claimId: claim.id,
                  belief: beliefs[claim.id] as BeliefValue,
                  confidence: null,
                })),
              })
            }
          >
            Submit
          </button>
          <button type="button" className="rounded-full border border-stone-400 px-4 py-2 text-sm" onClick={closeDecision}>
            Back to the chat
          </button>
          <RestartButton />
        </div>
      </div>
    </div>
  );
}
