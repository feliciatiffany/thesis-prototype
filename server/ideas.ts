import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";

/**
 * Source map endpoints for going inside a paper, dev server only.
 * - claims: the few sentences that carry a paper's argument, copied from its text.
 * - research: for one of those sentences, what supports, challenges or extends it,
 *   from the other papers on the map and from a web search.
 */

export type ClaimsRequest = { title: string; text: string };
export type ClaimsResponse = { claims: string[] } | { error: string };

export type Stance = "supports" | "challenges" | "extends";
export type ResearchDoc = { id: string; title: string; text: string };
export type ResearchRequest = { sentence: string; paper: string; docs: ResearchDoc[] };
export type Finding = {
  stance: Stance;
  title: string;
  why: string;
  /** Web result. */
  url?: string;
  /** A paper already on the map. */
  sourceId?: string;
  quote?: string;
  quoteFound?: boolean;
};
export type ResearchResponse = { findings: Finding[] } | { error: string };

const MODEL = "claude-opus-5-5";
let client: Anthropic | null = null;
const NO_KEY = "No API key. Add ANTHROPIC_API_KEY to .env.local and restart npm run dev.";

function apiError(error: unknown): { error: string } {
  if (error instanceof Anthropic.AuthenticationError) return { error: "The API key was not accepted." };
  if (error instanceof Anthropic.RateLimitError) return { error: "Rate limited. Try again in a minute." };
  if (error instanceof Anthropic.APIError) return { error: `API error ${error.status}: ${error.message}` };
  return { error: "Could not reach the API." };
}

const norm = (s: string) =>
  s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
const contains = (text: string, quote: string) => norm(text).includes(norm(quote));

/* ---------------- claims ---------------- */

const CLAIMS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["claims"],
  properties: { claims: { type: "array", items: { type: "string" } } },
} as const;

export async function claims(body: ClaimsRequest): Promise<ClaimsResponse> {
  if (!process.env.ANTHROPIC_API_KEY) return { error: NO_KEY };
  if (!body.text?.trim()) return { error: "This paper has no text to read." };
  client ??= new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: "low", format: jsonSchemaOutputFormat(CLAIMS_SCHEMA) },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: `Pick the 4 to 6 sentences in this paper that carry its argument: the main claims, findings and conclusions a reader would want to question or build on. Copy each sentence word for word from the text. Keep each under 40 words; skip equations, tables and citations lists.`,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "document",
              title: body.title,
              source: { type: "text", media_type: "text/plain", data: body.text.slice(0, 400_000) },
            },
          ],
        },
      ],
    });
    if (response.stop_reason === "refusal") return { error: "The model declined to read this paper." };
    const found = (response.parsed_output?.claims ?? []).filter((c) => c.trim() && contains(body.text, c));
    return found.length ? { claims: found.slice(0, 6) } : { error: "No sentences could be matched to the paper text." };
  } catch (error) {
    return apiError(error);
  }
}

/* ---------------- research ---------------- */

const RESEARCH_SYSTEM = `Someone is exploring one sentence from a paper at the ideation stage, before writing anything. Find research that bears on that sentence.

1. Read the other papers on their map (given as documents, numbered). Note any passage that supports, challenges or extends the sentence.
2. Search the web for real, published research that tests the same claim, disagrees with it, or takes it further.

Then call report_findings once with up to 6 findings, mixing both kinds when you can:
- stance: "supports", "challenges" or "extends".
- title: a short name for the source, such as "Urry et al., 2021".
- why: one plain sentence on how it bears on the sentence.
- doc: the document number for a paper on the map, or -1 for a web result.
- url: for a web result, exactly as it appeared in the search results; empty for a document.
- quote: for a document, the passage copied word for word; empty for a web result.
Only report sources you actually read or found in search results.`;

const REPORT_TOOL: Anthropic.Beta.BetaTool = {
  name: "report_findings",
  description: "Give the final findings. Call once, at the end.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["findings"],
    properties: {
      findings: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["stance", "title", "why", "doc", "url", "quote"],
          properties: {
            stance: { type: "string", enum: ["supports", "challenges", "extends"] },
            title: { type: "string" },
            why: { type: "string" },
            doc: { type: "integer" },
            url: { type: "string" },
            quote: { type: "string" },
          },
        },
      },
    },
  },
};

type RawFinding = { stance: Stance; title: string; why: string; doc: number; url: string; quote: string };

export async function research(body: ResearchRequest): Promise<ResearchResponse> {
  if (!process.env.ANTHROPIC_API_KEY) return { error: NO_KEY };
  if (!body.sentence?.trim()) return { error: "There is no sentence to research." };
  client ??= new Anthropic();

  const docs = (body.docs ?? []).filter((d) => d.text?.trim());
  const content: Anthropic.Beta.BetaContentBlockParam[] = docs.map((d, i) => ({
    type: "document",
    title: `[${i}] ${d.title}`,
    source: { type: "text", media_type: "text/plain", data: d.text },
    ...(i === docs.length - 1 ? { cache_control: { type: "ephemeral" as const } } : {}),
  }));
  content.push({
    type: "text",
    text: `${docs.length ? `The map's papers are numbered 0 to ${docs.length - 1}.` : "No other papers on the map have text."}\n\nFrom ${body.paper}:\n“${body.sentence.trim()}”`,
  });

  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content }];
  const seen = new Set<string>();
  try {
    for (let round = 0; round < 4; round++) {
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        output_config: { effort: "medium" },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: RESEARCH_SYSTEM,
        // Basic search on purpose: its results come back readable, so every link can be checked.
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4 }, REPORT_TOOL],
        messages,
      });
      if (response.stop_reason === "refusal") return { error: "The model declined to research this." };
      for (const block of response.content) {
        if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
          for (const r of block.content) if (r.type === "web_search_result") seen.add(r.url);
        }
      }
      const pick = response.content.find((b) => b.type === "tool_use" && b.name === "report_findings");
      if (pick && pick.type === "tool_use") {
        const raw = (pick.input as { findings?: RawFinding[] }).findings ?? [];
        const findings: Finding[] = [];
        for (const f of raw) {
          const doc = docs[f.doc];
          if (doc) {
            findings.push({
              stance: f.stance,
              title: f.title || doc.title,
              why: f.why,
              sourceId: doc.id,
              quote: f.quote || undefined,
              quoteFound: !!f.quote && contains(doc.text, f.quote),
            });
          } else if (f.url && seen.has(f.url)) {
            // Only links that really came up in the search: none from memory.
            findings.push({ stance: f.stance, title: f.title, why: f.why, url: f.url });
          }
        }
        return findings.length ? { findings: findings.slice(0, 6) } : { error: "Nothing was found that bears on this sentence." };
      }
      if (response.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: response.content });
    }
    return { error: "The search did not finish. Try again." };
  } catch (error) {
    return apiError(error);
  }
}
