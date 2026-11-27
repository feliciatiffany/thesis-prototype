import type { AnalyzedRelation } from "../../server/analyze.ts";
import type { Recommendation } from "../../server/trail.ts";

export type MapSource = {
  id: string;
  kind: "paper" | "link";
  /** Full title, or the link address until it is analyzed. */
  title: string;
  url?: string;
  /** Text read from a PDF, or from a link once analyzed. */
  text?: string;
  /** Short node label, such as "Mueller 2014". */
  label?: string;
  summary?: string;
  /** Part of the starting example: written by hand, not read from the paper. */
  example?: boolean;
};

export type Relation = Omit<AnalyzedRelation, "quoteFound"> & { quoteFound?: boolean };

export type Message =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; quotes?: { cite: string; quote: string }[]; error?: boolean }
  | { role: "assistant"; text: string; recs: Recommendation[] };

export type Point = { x: number; y: number };

/** Your own thought, placed on a layer and optionally linked to a node there. */
export type Idea = { id: string; text: string; layer: string; near?: string };

/**
 * A suggested node: related research found for a paper (on the map) or for a
 * sentence (inside it). Drawn dashed until kept.
 */
export type Lead = {
  id: string;
  layer: string;
  near: string;
  /** Edge label: "related", or for a sentence "supports" / "challenges" / "extends". */
  label: string;
  title: string;
  why: string;
  url?: string;
  /** Set when the lead is a paper already on the map. */
  sourceId?: string;
  quote?: string;
  quoteFound?: boolean;
  kept: boolean;
};
