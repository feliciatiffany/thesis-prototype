import { create } from "zustand";
import type { AnalyzeResponse } from "../../server/analyze.ts";
import type { AskResponse } from "../../server/ask.ts";
import type { ClaimsResponse, ResearchResponse } from "../../server/ideas.ts";
import type { ReadResponse, Recommendation, RecommendResponse } from "../../server/trail.ts";
import { layout } from "./layout.ts";
import { SEED_CLAIMS, SEED_POSITIONS, SEED_RELATIONS, SEED_SOURCES } from "./seed.ts";
import type { Idea, Lead, MapSource, Message, Point, Relation } from "./types.ts";

const STORAGE_KEY = "doubt.map.v3";

/**
 * Layers, from the outside in:
 *   ""             all papers
 *   "<paperId>"    inside a paper: its key sentences
 *   "<paperId>#2"  inside one sentence: research on it
 * A sentence's layer key is also its node id on the paper's layer.
 */
export const sentenceKey = (paperId: string, i: number) => `${paperId}#${i}`;
export const parseLayer = (layer: string) => {
  const [paperId, i] = layer.split("#");
  return { paperId: paperId || null, sentence: i === undefined ? null : Number(i) };
};

type Saved = {
  sources: MapSource[];
  relations: Relation[];
  positions: Record<string, Point>;
  messages: Message[];
  ideas: Idea[];
  leads: Lead[];
  claims: Record<string, string[]>;
};

type MapState = Saved & {
  /** Current layer key. */
  layer: string;
  /** Where the last zoom came from, for the transition. */
  zoom: { dir: "in" | "out"; at: Point } | null;
  selected: string | null;
  analyzing: boolean;
  asking: boolean;
  /** Running AI jobs by key ("related:<id>", "claims:<id>", "research:<layer>"): "" while running, else the error. */
  busy: Record<string, string>;
  error: string;
  notes: string[];
  /** Recommendation URLs being added ("") or the error for each. */
  adding: Record<string, string>;
  addPaper(title: string, text: string): void;
  addLink(url: string, title?: string, text?: string): void;
  select(id: string | null): void;
  move(id: string, p: Point): void;
  enter(nodeId: string): void;
  goTo(layer: string): void;
  addIdea(text: string, at: Point, near?: string): void;
  editIdea(id: string, text: string): void;
  remove(id: string): void;
  keepLead(id: string): Promise<void>;
  findRelated(id: string): Promise<void>;
  loadClaims(paperId: string): Promise<void>;
  research(layer: string): Promise<void>;
  analyze(): Promise<void>;
  ask(question: string): Promise<void>;
  addRecommended(rec: Recommendation): Promise<void>;
  loadExample(): void;
  clear(): void;
};

const example = (): Saved => ({
  sources: SEED_SOURCES.map((s) => ({ ...s })),
  relations: SEED_RELATIONS.map((r) => ({ ...r })),
  positions: { ...SEED_POSITIONS },
  messages: [],
  ideas: [],
  leads: [],
  claims: { ...SEED_CLAIMS },
});

const empty = (): Saved => ({ sources: [], relations: [], positions: {}, messages: [], ideas: [], leads: [], claims: {} });

function load(): Saved {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw) as Saved;
      if (Array.isArray(data.sources)) return { ...empty(), ...data };
    }
  } catch {
    // Unreadable save: start from the example.
  }
  return example();
}

const uid = () => Math.random().toString(36).slice(2, 8);
const nameOf = (s: MapSource) => s.label ?? s.title;

async function post<T>(path: string, body: unknown, fallback: string): Promise<T | { error: string }> {
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok ? ((await res.json()) as T) : { error: fallback };
  } catch {
    return { error: "Could not reach the dev server." };
  }
}

/** Give every new paper a place, keeping the ones already placed. */
const placed = (sources: MapSource[], relations: Relation[], positions: Record<string, Point>) =>
  layout(
    sources.map((s) => s.id),
    relations,
    positions,
  );

/** Drop ideas, leads and sentences that belong to papers no longer on the map. */
function prune(s: Saved): Saved {
  const papers = new Set(s.sources.map((x) => x.id));
  const layerOk = (layer: string) => layer === "" || papers.has(parseLayer(layer).paperId ?? "");
  const nodeOk = (id: string) =>
    papers.has(id) || s.ideas.some((i) => i.id === id) || s.leads.some((l) => l.id === id) || (id.includes("#") && layerOk(id));
  return {
    ...s,
    relations: s.relations.filter((r) => papers.has(r.from) && papers.has(r.to)),
    claims: Object.fromEntries(Object.entries(s.claims).filter(([id]) => papers.has(id))),
    leads: s.leads.filter((l) => layerOk(l.layer) && (l.layer !== "" || papers.has(l.near))),
    ideas: s.ideas
      .filter((i) => layerOk(i.layer))
      .map((i) => (i.near && !nodeOk(i.near) ? { ...i, near: undefined } : i)),
  };
}

const saved = (s: MapState): Saved => ({
  sources: s.sources,
  relations: s.relations,
  positions: s.positions,
  messages: s.messages,
  ideas: s.ideas,
  leads: s.leads,
  claims: s.claims,
});

// Papers are analyzed as soon as they are added. Adding several in a row runs one analysis.
let timer: number | undefined;
let again = false;

export const useMap = create<MapState>((set, get) => {
  const setBusy = (key: string, value: string | null) => {
    const { [key]: _old, ...rest } = get().busy;
    set({ busy: value === null ? rest : { ...rest, [key]: value } });
  };

  const add = (source: MapSource) => {
    // The first real paper replaces the example, which has no text.
    const keep = get().sources.filter((s) => !s.example);
    const sources = [...keep, source];
    const positions = Object.fromEntries(Object.entries(get().positions).filter(([id]) => !SEED_SOURCES.some((s) => s.id === id)));
    const next = prune({ ...saved(get()), sources });
    set({ ...next, positions: placed(sources, next.relations, positions), selected: source.id, layer: "" });
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void get().analyze(), 400);
  };

  return {
    ...load(),
    layer: "",
    zoom: null,
    selected: null,
    analyzing: false,
    asking: false,
    busy: {},
    error: "",
    notes: [],
    adding: {},

    addPaper: (title, text) => add({ id: `p-${uid()}`, kind: "paper", title, text }),
    addLink(url, title, text) {
      // The same link twice would show up as two papers; select the one already there.
      const same = get().sources.find((s) => s.url === url);
      if (same) set({ selected: same.id, layer: "" });
      else add({ id: `l-${uid()}`, kind: "link", title: title ?? url, url, text });
    },

    select: (selected) => set({ selected }),
    move: (id, p) => set({ positions: { ...get().positions, [id]: p } }),

    enter(nodeId) {
      const { layer, positions } = get();
      const at = positions[nodeId] ?? { x: 0.5, y: 0.5 };
      if (layer === "" && get().sources.some((s) => s.id === nodeId)) {
        set({ layer: nodeId, selected: null, zoom: { dir: "in", at } });
        const paper = get().sources.find((s) => s.id === nodeId)!;
        if (!get().claims[nodeId] && paper.text && get().busy[`claims:${nodeId}`] === undefined) void get().loadClaims(nodeId);
      } else if (parseLayer(layer).sentence === null && nodeId.startsWith(`${layer}#`)) {
        set({ layer: nodeId, selected: null, zoom: { dir: "in", at } });
      }
    },

    goTo(target) {
      const { layer, positions } = get();
      if (target === layer) return;
      // Coming out, zoom from the node we were inside, so it is clear where we came from.
      const child = target === "" ? parseLayer(layer).paperId! : layer;
      set({ layer: target, selected: child, zoom: { dir: "out", at: positions[child] ?? { x: 0.5, y: 0.5 } } });
    },

    addIdea(text, at, near) {
      const t = text.trim();
      if (!t) return;
      const id = `i-${uid()}`;
      set({
        ideas: [...get().ideas, { id, text: t, layer: get().layer, near }],
        positions: { ...get().positions, [id]: at },
        selected: id,
      });
    },
    editIdea: (id, text) => set({ ideas: get().ideas.map((i) => (i.id === id ? { ...i, text } : i)) }),

    remove(id) {
      const s = get();
      const { [id]: _gone, ...positions } = s.positions;
      const selected = s.selected === id ? null : s.selected;
      if (s.sources.some((x) => x.id === id)) {
        set({ ...prune({ ...saved(s), sources: s.sources.filter((x) => x.id !== id) }), positions, selected });
      } else if (id.includes("#")) {
        // A sentence: removed from its paper. Later sentences keep their keys.
        const { paperId, sentence } = parseLayer(id);
        const list = [...(s.claims[paperId!] ?? [])];
        list[sentence!] = "";
        set({
          claims: { ...s.claims, [paperId!]: list },
          leads: s.leads.filter((l) => l.layer !== id),
          ideas: s.ideas.filter((i) => i.layer !== id).map((i) => (i.near === id ? { ...i, near: undefined } : i)),
          positions,
          selected,
        });
      } else {
        set({
          ideas: s.ideas.filter((i) => i.id !== id).map((i) => (i.near === id ? { ...i, near: undefined } : i)),
          leads: s.leads.filter((l) => l.id !== id),
          positions,
          selected,
        });
      }
    },

    async keepLead(id) {
      const lead = get().leads.find((l) => l.id === id);
      if (!lead) return;
      if (lead.layer !== "" || !lead.url) {
        set({ leads: get().leads.map((l) => (l.id === id ? { ...l, kept: true } : l)) });
        return;
      }
      // On the map, keeping related research makes it one of your papers.
      setBusy(`keep:${id}`, "");
      const page = await post<ReadResponse>("/api/read", { url: lead.url }, "Adding needs the dev server.");
      if ("error" in page) {
        setBusy(`keep:${id}`, page.error);
        return;
      }
      setBusy(`keep:${id}`, null);
      const at = get().positions[id];
      set({ leads: get().leads.filter((l) => l.id !== id) });
      get().addLink(lead.url, lead.title, page.text);
      const added = get().sources.find((s) => s.url === lead.url);
      if (added && at) get().move(added.id, at);
    },

    async findRelated(id) {
      const source = get().sources.find((s) => s.id === id);
      const key = `related:${id}`;
      if (!source || get().busy[key] === "") return;
      setBusy(key, "");
      const result = await post<RecommendResponse>(
        "/api/recommend",
        {
          notes: `Find research related to this paper.\n${source.title}${source.summary ? `\n${source.summary}` : ""}`,
          library: get().sources.map((s) => s.title),
        },
        "Searching needs the dev server (npm run dev).",
      );
      if ("error" in result) {
        setBusy(key, result.error);
        return;
      }
      setBusy(key, null);
      const center = get().positions[id] ?? { x: 0.5, y: 0.5 };
      const fresh = result.papers.filter((p) => !get().sources.some((s) => s.url === p.url) && !get().leads.some((l) => l.url === p.url));
      const leads: Lead[] = fresh.map((p) => ({ id: `r-${uid()}`, layer: "", near: id, label: "related", title: p.title, why: p.why, url: p.url, kept: false }));
      set({
        leads: [...get().leads, ...leads],
        positions: { ...get().positions, ...around(center, leads.map((l) => l.id), 0.17) },
      });
    },

    async loadClaims(paperId) {
      const paper = get().sources.find((s) => s.id === paperId);
      const key = `claims:${paperId}`;
      if (!paper?.text) return;
      setBusy(key, "");
      const result = await post<ClaimsResponse>("/api/claims", { title: paper.title, text: paper.text }, "Reading needs the dev server (npm run dev).");
      if ("error" in result) setBusy(key, result.error);
      else {
        setBusy(key, null);
        set({ claims: { ...get().claims, [paperId]: result.claims } });
      }
    },

    async research(layer) {
      const { paperId, sentence } = parseLayer(layer);
      const paper = get().sources.find((s) => s.id === paperId);
      const text = paper && sentence !== null ? get().claims[paper.id]?.[sentence] : undefined;
      const key = `research:${layer}`;
      if (!paper || !text || get().busy[key] === "") return;
      setBusy(key, "");
      const docs = get()
        .sources.filter((s) => s.id !== paper.id && s.text?.trim())
        .map((s) => ({ id: s.id, title: nameOf(s), text: s.text! }));
      const result = await post<ResearchResponse>(
        "/api/research",
        { sentence: text, paper: paper.title, docs },
        "Research needs the dev server (npm run dev).",
      );
      if ("error" in result) {
        setBusy(key, result.error);
        return;
      }
      setBusy(key, null);
      const leads: Lead[] = result.findings.map((f) => ({
        id: `r-${uid()}`,
        layer,
        near: layer,
        label: f.stance,
        title: f.title,
        why: f.why,
        url: f.url,
        sourceId: f.sourceId,
        quote: f.quote,
        quoteFound: f.quoteFound,
        kept: false,
      }));
      // Placed in columns by stance when drawn (see MapApp); a lead you drag keeps its spot.
      const stale = new Set(get().leads.filter((l) => l.layer === layer && !l.kept).map((l) => l.id));
      const positions = Object.fromEntries(Object.entries(get().positions).filter(([id]) => !stale.has(id)));
      set({ leads: [...get().leads.filter((l) => l.layer !== layer || l.kept), ...leads], positions });
    },

    async analyze() {
      if (get().analyzing) {
        again = true;
        return;
      }
      const sources = get().sources.filter((s) => !s.example);
      if (sources.length === 0) return;
      set({ analyzing: true, error: "", notes: [] });
      const result = await post<AnalyzeResponse>(
        "/api/analyze",
        { sources: sources.map((s) => ({ id: s.id, title: s.title, url: s.url, text: s.text })) },
        "The analysis needs the dev server (npm run dev).",
      );
      if ("error" in result) {
        set({ analyzing: false, error: result.error });
      } else {
        const byId = new Map(result.sources.map((s) => [s.id, s]));
        const next = get().sources.map((s) => {
          const found = byId.get(s.id);
          return found
            ? { ...s, label: found.label, summary: found.summary, title: found.pageTitle ?? s.title, text: s.text ?? found.text }
            : s;
        });
        // Re-place only papers that were never placed; papers someone moved stay put.
        set({
          analyzing: false,
          sources: next,
          relations: result.relations,
          positions: placed(next, result.relations, get().positions),
          notes: result.notes,
        });
      }
      if (again) {
        again = false;
        void get().analyze();
      }
    },

    async ask(question) {
      const q = question.trim();
      if (!q || get().asking) return;
      const say = (m: Message) => set({ messages: [...get().messages, m] });
      say({ role: "user", text: q });
      const { sources, relations, layer, claims } = get();
      const docs = sources.filter((s) => s.text?.trim()).map((s) => ({ title: nameOf(s), text: s.text! }));
      if (docs.length === 0) {
        say({ role: "assistant", error: true, text: "Add a paper first. The example papers have no text to answer from." });
        return;
      }
      // The map itself goes along, so questions about how papers relate can use it.
      const byId = (id: string) => sources.find((s) => s.id === id);
      const map = relations
        .map((r) => `${nameOf(byId(r.from)!)} ${r.label} ${nameOf(byId(r.to)!)}: ${r.why}`)
        .join("\n");
      // Inside a sentence, the question is about that sentence.
      const { paperId, sentence } = parseLayer(layer);
      const quote = paperId && sentence !== null ? (claims[paperId]?.[sentence] ?? "") : "";
      set({ asking: true });
      const result = await post<AskResponse>(
        "/api/ask",
        { question: q, quote, context: map ? `How the papers relate, from the source map:\n${map}` : "", docs },
        "Answers need the dev server (npm run dev).",
      );
      set({ asking: false });
      if ("error" in result) {
        say({ role: "assistant", text: result.error, error: true });
        return;
      }
      const seen = new Set<string>();
      const quotes = result.citations.flatMap((c) => {
        if (seen.has(c.quote) || !docs[c.doc]) return [];
        seen.add(c.quote);
        return [{ cite: docs[c.doc].title, quote: c.quote }];
      });
      say({ role: "assistant", text: result.answer, quotes });
    },

    async addRecommended(rec) {
      set({ adding: { ...get().adding, [rec.url]: "" } });
      const page = await post<ReadResponse>("/api/read", { url: rec.url }, "Adding needs the dev server.");
      if ("error" in page) {
        set({ adding: { ...get().adding, [rec.url]: page.error } });
        return;
      }
      get().addLink(rec.url, rec.title, page.text);
      const { [rec.url]: _done, ...adding } = get().adding;
      set({ adding });
    },

    loadExample: () => set({ ...example(), layer: "", zoom: null, selected: null, error: "", notes: [], busy: {} }),
    clear: () => set({ ...empty(), layer: "", zoom: null, selected: null, error: "", notes: [], busy: {} }),
  };
});

/** Spread ids on a ring around a point, inside the graph. */
export function around(center: Point, ids: string[], r: number, turn = 0.3): Record<string, Point> {
  const out: Record<string, Point> = {};
  ids.forEach((id, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(ids.length, 1) + turn;
    out[id] = {
      x: Math.min(0.95, Math.max(0.05, center.x + r * Math.cos(a))),
      y: Math.min(0.95, Math.max(0.05, center.y + r * Math.sin(a))),
    };
  });
  return out;
}

useMap.subscribe((s) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved(s)));
  } catch {
    // Storage full (big PDFs). The page still works until it is closed.
  }
});
