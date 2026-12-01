import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { clamp } from "./layout.ts";
import { around, parseLayer, sentenceKey, useMap } from "./store.ts";
import type { Lead, MapSource, Message, Point } from "./types.ts";
import "./map.css";

const nameOf = (s: MapSource) => s.label ?? shorten(s.title);
const pct = (v: number) => `${v * 100}%`;
const short = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

/**
 * Source map prototype, for the ideation stage. Left: the papers. Middle: a map
 * you can go into, in three layers (all papers, one paper's key sentences, one
 * sentence's research), with your own ideas placed anywhere. Right: ask the AI.
 */
export function MapApp() {
  const [draft, setDraft] = useState("");

  useEffect(() => {
    const before = document.title;
    document.title = "Source map";
    return () => {
      document.title = before;
    };
  }, []);

  return (
    <div className="sm">
      <Library />
      <MapPanel onAsk={setDraft} />
      <Chat draft={draft} setDraft={setDraft} />
    </div>
  );
}

/* ---------------- left: papers ---------------- */

function Library() {
  const sources = useMap((s) => s.sources);
  const selected = useMap((s) => s.selected);
  const layer = useMap((s) => s.layer);
  const analyzing = useMap((s) => s.analyzing);
  const error = useMap((s) => s.error);
  const notes = useMap((s) => s.notes);
  const { addPaper, addLink, remove, select, goTo, loadExample, clear } = useMap.getState();
  const [link, setLink] = useState("");
  const [reading, setReading] = useState("");
  const isExample = sources.some((s) => s.example);
  const inside = parseLayer(layer).paperId;

  const onPdf = async (file: File) => {
    setReading(`Reading ${file.name}…`);
    try {
      const { readPdf } = await import("../canvas/pdf.ts");
      const { title, sections } = await readPdf(file, { keepReferences: true });
      addPaper(title, sections.map((s) => `${s.heading}\n\n${s.text}`).join("\n\n"));
      setReading("");
    } catch {
      setReading(`${file.name} could not be read as a PDF.`);
    }
  };

  const onLink = () => {
    const url = link.trim();
    if (!url) return;
    addLink(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    setLink("");
  };

  return (
    <aside className="sm-side" aria-label="Papers">
      <div className="sm-brand">Source map</div>
      <div className="sm-label sm-row">
        <span>Papers</span>
        <span className="sm-count">{sources.length}</span>
      </div>
      <ul className="sm-sources">
        {sources.map((s) => (
          <li key={s.id} className={s.id === selected || s.id === inside ? "is-selected" : ""}>
            <button
              type="button"
              className="sm-source"
              onClick={() => {
                goTo("");
                select(s.id);
              }}
            >
              <span className="sm-source-text">
                <span className="sm-source-title">{nameOf(s)}</span>
                <span className="sm-source-kind">
                  {s.example ? "Example · no text" : s.kind === "paper" ? "PDF" : "Link"}
                </span>
              </span>
            </button>
            <button type="button" className="sm-remove" aria-label={`Remove ${nameOf(s)}`} onClick={() => remove(s.id)}>
              ×
            </button>
          </li>
        ))}
        {sources.length === 0 ? <li className="sm-empty">Add a paper or a link below.</li> : null}
      </ul>

      <div className="sm-add">
        <label className="sm-btn">
          + Paper (PDF)
          <input
            type="file"
            accept="application/pdf"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onPdf(file);
              e.target.value = "";
            }}
          />
        </label>
        <form
          className="sm-link"
          onSubmit={(e) => {
            e.preventDefault();
            onLink();
          }}
        >
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a link" aria-label="Link to a paper" />
          <button type="submit" className="sm-btn" disabled={!link.trim()}>
            + Link
          </button>
        </form>
        {reading ? <p className="sm-note">{reading}</p> : null}
        {analyzing ? <p className="sm-note">Analyzing how your papers relate…</p> : null}
        {error ? (
          <p className="sm-note sm-error" role="alert">
            {error}
          </p>
        ) : null}
        {notes.map((n) => (
          <p key={n} className="sm-note">
            {n}
          </p>
        ))}
      </div>

      <div className="sm-foot">
        {isExample ? null : (
          <button type="button" className="sm-text-btn" onClick={loadExample}>
            Load the example
          </button>
        )}
        <button type="button" className="sm-text-btn" onClick={clear}>
          Start empty
        </button>
      </div>
    </aside>
  );
}

/* ---------------- middle: the map, in layers ---------------- */

type NodeKind = "paper" | "sentence" | "idea" | "lead" | "center";
type GNode = { id: string; kind: NodeKind; text: string; at: Point; lead?: Lead; canEnter?: boolean; meta?: string };
type GLine = { key: string; from: Point; to: Point; label?: string; dashed?: boolean; arrow?: boolean; dim?: boolean; ask?: string };

const STANCES = ["supports", "extends", "challenges"];
/** Where the sentence sits on its own layer, above its research. */
const TOP = { x: 0.5, y: 0.14 };

const parentOf = (layer: string) => (layer.includes("#") ? parseLayer(layer).paperId! : "");

/** Everything drawn on the current layer. */
function useLayer() {
  const s = useMap();
  const { layer, positions, selected } = s;
  const { paperId, sentence } = parseLayer(layer);
  const paper = s.sources.find((x) => x.id === paperId);
  const nodes: GNode[] = [];
  const lines: GLine[] = [];
  const at = (id: string, fallback: Point = { x: 0.5, y: 0.5 }) => positions[id] ?? fallback;
  const CENTER = { x: 0.5, y: 0.5 };

  if (layer === "") {
    for (const p of s.sources) if (positions[p.id]) nodes.push({ id: p.id, kind: "paper", text: nameOf(p), at: positions[p.id], canEnter: true });
    for (const r of s.relations) {
      if (!positions[r.from] || !positions[r.to]) continue;
      const a = positions[r.from];
      const b = positions[r.to];
      const from = s.sources.find((x) => x.id === r.from)!;
      const to = s.sources.find((x) => x.id === r.to)!;
      lines.push({
        key: `${r.from}-${r.to}-${r.label}`,
        from: a,
        to: { x: a.x + (b.x - a.x) * 0.82, y: a.y + (b.y - a.y) * 0.82 },
        label: r.label,
        arrow: true,
        dim: !!selected && r.from !== selected && r.to !== selected,
        ask: `How is ${nameOf(from)} related to ${nameOf(to)}?`,
      });
    }
  } else if (paper && sentence === null) {
    nodes.push({ id: paper.id, kind: "center", text: paper.title, at: CENTER });
    const list = s.claims[paper.id] ?? [];
    const ids = list.map((_, i) => sentenceKey(paper.id, i)).filter((_, i) => list[i]);
    // Start between the axes, so no card sits beside the wide center card.
    const ring = around(CENTER, ids, 0.4, Math.PI / Math.max(ids.length, 1));
    for (const id of ids) {
      const text = list[parseLayer(id).sentence!];
      const found = s.leads.filter((l) => l.layer === id);
      const kept = found.filter((l) => l.kept).length;
      const meta = found.length ? `${found.length} sources found${kept ? ` · ${kept} kept` : ""}` : undefined;
      nodes.push({ id, kind: "sentence", text, at: at(id, ring[id]), canEnter: true, meta });
      lines.push({ key: `c-${id}`, from: CENTER, to: at(id, ring[id]) });
    }
  } else if (paper && sentence !== null) {
    nodes.push({ id: layer, kind: "center", text: s.claims[paper.id]?.[sentence] ?? "", at: TOP });
  }

  // Suggestions and your ideas can sit on any layer.
  const inSentence = sentence !== null;
  const column: Record<string, number> = {};
  for (const l of s.leads.filter((x) => x.layer === layer)) {
    // Inside a sentence: one column per stance under it, so it reads at a glance.
    const col = STANCES.indexOf(l.label);
    const row = (column[l.label] = (column[l.label] ?? -1) + 1);
    const p = at(l.id, inSentence ? { x: 0.17 + 0.33 * Math.max(col, 0), y: 0.5 + row * 0.18 } : undefined);
    nodes.push({ id: l.id, kind: "lead", text: l.title, at: p, lead: l });
    const near = inSentence ? TOP : positions[l.near];
    if (near) lines.push({ key: `l-${l.id}`, from: near, to: p, label: inSentence && row > 0 ? undefined : l.label, dashed: !l.kept });
  }
  for (const i of s.ideas.filter((x) => x.layer === layer)) {
    const p = at(i.id);
    nodes.push({ id: i.id, kind: "idea", text: i.text, at: p });
    const near = i.near ? nodes.find((n) => n.id === i.near) : undefined;
    if (near) lines.push({ key: `i-${i.id}`, from: near.at, to: p });
  }
  return { nodes, lines, paper, sentence };
}

function MapPanel({ onAsk }: { onAsk: (q: string) => void }) {
  const layer = useMap((s) => s.layer);
  const zoom = useMap((s) => s.zoom);
  const sources = useMap((s) => s.sources);
  const claims = useMap((s) => s.claims);
  const selected = useMap((s) => s.selected);
  const leads = useMap((s) => s.leads);
  const { goTo, select, enter, remove } = useMap.getState();
  const { paperId, sentence } = parseLayer(layer);
  const paper = sources.find((s) => s.id === paperId);
  const source = layer === "" ? sources.find((s) => s.id === selected) : undefined;
  const lead = leads.find((l) => l.id === selected);
  const isExample = sources.some((s) => s.example);

  // Keys: Esc steps back out, Enter goes in, Delete removes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable]")) return;
      const st = useMap.getState();
      if (e.key === "Escape") {
        if (st.selected) select(null);
        else if (st.layer !== "") goTo(parentOf(st.layer));
      } else if (e.key === "Enter" && st.selected) {
        enter(st.selected);
      } else if ((e.key === "Delete" || e.key === "Backspace") && st.selected && st.selected !== st.layer) {
        e.preventDefault();
        remove(st.selected);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, select, enter, remove]);

  const hint =
    layer === ""
      ? "Double-click a paper to go inside it."
      : sentence === null
        ? "Double-click a sentence to research it. Esc goes back out."
        : "Keep the suggestions worth following. Esc goes back to the paper.";

  return (
    <main className="sm-main" aria-label="Map">
      <header className="sm-head">
        <nav className="sm-crumbs" aria-label="Where you are">
          <button type="button" className={layer === "" ? "is-here" : ""} onClick={() => goTo("")}>
            All papers
          </button>
          {paper ? (
            <>
              <span aria-hidden="true">/</span>
              <button type="button" className={sentence === null ? "is-here" : ""} onClick={() => goTo(paper.id)}>
                {nameOf(paper)}
              </button>
            </>
          ) : null}
          {paper && sentence !== null ? (
            <>
              <span aria-hidden="true">/</span>
              <span className="is-here">“{short(claims[paper.id]?.[sentence] ?? "", 48)}”</span>
            </>
          ) : null}
        </nav>
        {layer !== "" ? (
          <button type="button" className="sm-text-btn" onClick={() => goTo(parentOf(layer))}>
            ↑ Out
          </button>
        ) : null}
      </header>
      <div className={`sm-board${source || lead ? " has-card" : ""}`}>
        <Graph
          key={layer}
          onAsk={onAsk}
          className={zoom ? `is-zoom-${zoom.dir}` : ""}
          origin={zoom ? `${pct(zoom.at.x)} ${pct(zoom.at.y)}` : "50% 50%"}
        />
        {source ? <Detail source={source} /> : null}
        {lead ? <LeadDetail lead={lead} /> : null}
        <p className="sm-foot-note">
          {isExample && layer === "" ? <span>Example: summaries and links written by hand, not read from the papers.</span> : null}
          {isExample && layer !== "" ? <span>Example: sentences written by hand, not copied from the paper.</span> : null}
          <span>{hint}</span>
          {leads.some((l) => l.layer === layer && !l.kept) ? (
            <span className="sm-key">
              <i className="sm-key-dash" /> suggested, not kept yet
            </span>
          ) : null}
        </p>
      </div>
    </main>
  );
}

function Detail({ source }: { source: MapSource }) {
  const sources = useMap((s) => s.sources);
  const relations = useMap((s) => s.relations);
  const { select } = useMap.getState();
  const mine = relations.filter((r) => r.from === source.id || r.to === source.id);
  const label = (id: string) => {
    const s = sources.find((x) => x.id === id);
    return s ? nameOf(s) : id;
  };

  return (
    <div className="sm-card">
      <div className="sm-card-top">
        <span className="sm-label sm-flush">{source.kind === "paper" ? "Paper" : "Link"}</span>
        <button type="button" className="sm-text-btn" onClick={() => select(null)}>
          Close
        </button>
      </div>
      <h2 className="sm-card-title">
        {source.url ? (
          <a href={source.url} target="_blank" rel="noreferrer">
            {source.title}
          </a>
        ) : (
          source.title
        )}
      </h2>
      {source.summary ? <p>{source.summary}</p> : <p className="sm-muted">Not analyzed yet.</p>}

      {mine.length ? (
        <ul className="sm-rels">
          {mine.map((r) => (
            <li key={`${r.from}-${r.to}-${r.label}`}>
              <p className="sm-rel-head">
                {label(r.from)} <strong>{r.label}</strong> {label(r.to)}
              </p>
              <p>{r.why}</p>
              {r.quote ? (
                <blockquote className={r.quoteFound ? "" : "is-unchecked"}>
                  “{r.quote}”
                  <span className="sm-quote-check">
                    {r.quoteFound ? `Found word for word in ${label(r.from)}.` : "Not found in the paper text. Check it."}
                  </span>
                </blockquote>
              ) : null}
            </li>
          ))}
        </ul>
      ) : source.summary ? (
        <p className="sm-muted">No link to the other papers was found.</p>
      ) : null}
    </div>
  );
}

function LeadDetail({ lead }: { lead: Lead }) {
  const sources = useMap((s) => s.sources);
  const { select } = useMap.getState();
  const onMap = lead.sourceId ? sources.find((s) => s.id === lead.sourceId) : undefined;
  return (
    <div className="sm-card">
      <div className="sm-card-top">
        <span className="sm-label sm-flush">
          {lead.label} · {onMap ? "from your papers" : "from the web"}
          {lead.kept ? "" : " · suggested"}
        </span>
        <button type="button" className="sm-text-btn" onClick={() => select(null)}>
          Close
        </button>
      </div>
      <h2 className="sm-card-title">
        {lead.url ? (
          <a href={lead.url} target="_blank" rel="noreferrer">
            {lead.title}
          </a>
        ) : (
          lead.title
        )}
      </h2>
      <p>{lead.why}</p>
      {lead.quote ? (
        <blockquote className={lead.quoteFound ? "" : "is-unchecked"}>
          “{lead.quote}”
          <span className="sm-quote-check">
            {lead.quoteFound ? "Found word for word in the paper." : "Not found in the paper text. Check it."}
          </span>
        </blockquote>
      ) : null}
      {lead.url && !lead.quote ? <p className="sm-muted">Found by web search. Open the link to read it.</p> : null}
    </div>
  );
}

type Draft = { at: Point; near?: string; id?: string; text: string };

function Graph({ onAsk, className, origin }: { onAsk: (q: string) => void; className: string; origin: string }) {
  const layer = useMap((s) => s.layer);
  const selected = useMap((s) => s.selected);
  const busy = useMap((s) => s.busy);
  const leads = useMap((s) => s.leads);
  const { select, move, enter, remove, addIdea, editIdea, keepLead, findRelated, loadClaims, research } = useMap.getState();
  const { nodes, lines, paper, sentence } = useLayer();
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; moved: boolean; x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const pointAt = (e: { clientX: number; clientY: number }): Point => {
    const box = area.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - box.left) / box.width, 0.04, 0.96), y: clamp((e.clientY - box.top) / box.height, 0.04, 0.96) };
  };

  const onDown = (n: GNode) => (e: ReactPointerEvent) => {
    if (n.kind === "center") return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id: n.id, moved: false, x: e.clientX, y: e.clientY };
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
    d.moved = true;
    move(d.id, pointAt(e));
  };
  const onUp = (n: GNode) => () => {
    if (drag.current && !drag.current.moved) select(n.id);
    drag.current = null;
  };

  const sel = nodes.find((n) => n.id === selected);
  const newIdea = () => {
    // Next to the selected node and linked to it, or in an open spot.
    const base = sel?.at ?? { x: 0.5, y: 0.5 };
    // In pixels: the open spot closest to the node, where a card fits without covering another.
    const box = area.current!.getBoundingClientRect();
    const spots: Point[] = [];
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) spots.push({ x: 0.1 + i * 0.1, y: 0.06 + j * 0.11 });
    const gap = (p: Point) =>
      Math.min(
        ...nodes.map((n) => Math.max(Math.abs(p.x - n.at.x) * box.width - 200, Math.abs(p.y - n.at.y) * box.height - 80)),
        400,
      );
    const score = (p: Point) => Math.min(gap(p), 20) - Math.hypot((p.x - base.x) * box.width, (p.y - base.y) * box.height) / 20;
    const at = spots.reduce((best, p) => (score(p) > score(best) ? p : best));
    setDraft({ at, near: sel?.id, text: "" });
  };
  const commit = () => {
    if (!draft) return;
    if (draft.id) {
      if (draft.text.trim()) editIdea(draft.id, draft.text.trim());
      else remove(draft.id);
    } else addIdea(draft.text, draft.at, draft.near);
    setDraft(null);
  };

  // What is running or went wrong on this layer.
  const relatedKey = sel?.kind === "paper" ? `related:${sel.id}` : "";
  const status =
    layer === ""
      ? Object.entries(busy).find(([k]) => k.startsWith("related:") || k.startsWith("keep:"))
      : sentence === null
        ? Object.entries(busy).find(([k]) => k === `claims:${paper?.id}`)
        : Object.entries(busy).find(([k]) => k === `research:${layer}`);
  const statusText = status
    ? status[1] ||
      (status[0].startsWith("related:")
        ? "Searching the web for related research…"
        : status[0].startsWith("keep:")
          ? "Reading the page to add it to your papers…"
          : status[0].startsWith("claims:")
            ? "Reading the paper for its key sentences…"
            : "Researching this sentence in your papers and on the web…")
    : "";
  const researching = busy[`research:${layer}`] === "";
  const hasResearch = leads.some((l) => l.layer === layer);

  return (
    <div
      className={`sm-graph ${className}`}
      style={{ transformOrigin: origin }}
      ref={area}
      onPointerMove={onMove}
      onPointerDown={(e) => {
        if (e.target === area.current || (e.target as Element).closest(".sm-edges")) select(null);
      }}
      onDoubleClick={(e) => {
        if (e.target === area.current) setDraft({ at: pointAt(e), text: "" });
      }}
    >
      <div className="sm-tools">
        <button type="button" className="sm-btn" onClick={newIdea}>
          + Idea{sel && sel.kind !== "center" ? ` on “${short(sel.text, 18)}”` : ""}
        </button>
        {statusText ? (
          <span className={`sm-status${status?.[1] ? " sm-error" : ""}`} role="status">
            {statusText}
          </span>
        ) : null}
      </div>

      <svg className="sm-edges" aria-hidden="true">
        <defs>
          <marker id="sm-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 L10 5 L0 10 z" fill="#111" />
          </marker>
        </defs>
        {lines.map((l) => (
          <line
            key={l.key}
            className={`${l.dim ? "is-dim" : ""}${l.dashed ? " is-loose" : ""}`}
            x1={pct(l.from.x)}
            y1={pct(l.from.y)}
            x2={pct(l.to.x)}
            y2={pct(l.to.y)}
            markerEnd={l.arrow ? "url(#sm-arrow)" : undefined}
          />
        ))}
      </svg>

      {lines
        .filter((l) => l.label)
        .map((l) => (
          <button
            key={`label-${l.key}`}
            type="button"
            className={`sm-edge-label${l.dim ? " is-dim" : ""}${l.ask ? "" : " is-static"}`}
            style={{ left: pct((l.from.x + l.to.x) / 2), top: pct((l.from.y + l.to.y) / 2) }}
            title={l.ask ? "Ask the AI about this link" : undefined}
            onClick={l.ask ? () => onAsk(l.ask!) : undefined}
            tabIndex={l.ask ? 0 : -1}
          >
            {l.label}
          </button>
        ))}

      {nodes.map((n) => (
        <div key={n.id} className="sm-at" style={{ left: pct(n.at.x), top: pct(n.at.y) }}>
          <button
            type="button"
            className={[
              "sm-node",
              `is-${n.kind}`,
              n.lead && !n.lead.kept ? "is-suggested" : "",
              n.id === selected ? "is-selected" : "",
            ].join(" ")}
            onPointerDown={onDown(n)}
            onPointerUp={onUp(n)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (n.canEnter) enter(n.id);
              else if (n.kind === "idea") setDraft({ at: n.at, id: n.id, text: n.text });
              else if (n.lead?.sourceId) {
                // A finding from one of your papers: go to that paper.
                useMap.getState().goTo("");
                useMap.getState().enter(n.lead.sourceId);
              }
            }}
            aria-label={n.text}
            aria-pressed={n.id === selected}
          >
            {n.kind === "paper" || n.kind === "lead" ? short(n.text, 60) : n.text}
            {n.meta ? <span className="sm-node-meta">{n.meta}</span> : null}
          </button>

          {n.kind === "center" && sentence !== null ? (
            <div className="sm-center-actions">
              <button type="button" className="sm-btn sm-strong" disabled={researching} onClick={() => void research(layer)}>
                {researching ? "Researching…" : hasResearch ? "Research again" : "Research this sentence"}
              </button>
              {!hasResearch && !researching ? (
                <span className="sm-muted">Looks for support, challenges and extensions in your papers and on the web.</span>
              ) : null}
            </div>
          ) : null}

          {n.id === selected && n.kind !== "center" ? (
            <div className="sm-actions" role="toolbar" aria-label="Actions">
              {n.canEnter ? (
                <button type="button" onClick={() => enter(n.id)}>
                  {n.kind === "sentence" ? "Research ↘" : "Go inside ↘"}
                </button>
              ) : null}
              {n.kind === "paper" ? (
                <button type="button" disabled={busy[relatedKey] === ""} onClick={() => void findRelated(n.id)}>
                  Find related
                </button>
              ) : null}
              {n.lead && !n.lead.kept ? (
                <button type="button" onClick={() => void keepLead(n.id)}>
                  {n.lead.layer === "" ? "Keep as paper" : "Keep"}
                </button>
              ) : null}
              {n.kind === "idea" ? (
                <button type="button" onClick={() => setDraft({ at: n.at, id: n.id, text: n.text })}>
                  Edit
                </button>
              ) : null}
              <button type="button" onClick={() => remove(n.id)}>
                {n.lead && !n.lead.kept ? "Dismiss" : "Remove"}
              </button>
            </div>
          ) : null}
        </div>
      ))}

      {draft ? (
        <div className="sm-at" style={{ left: pct(draft.at.x), top: pct(draft.at.y) }}>
          <textarea
            className="sm-idea-input"
            autoFocus
            rows={3}
            value={draft.text}
            placeholder="Your idea. Enter to place it."
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") setDraft(null);
            }}
          />
        </div>
      ) : null}

      {layer === "" && nodes.length === 0 ? <p className="sm-graph-empty">Papers you add on the left show up here.</p> : null}
      {paper && sentence === null && !nodes.some((n) => n.kind === "sentence") && !busy[`claims:${paper.id}`] && busy[`claims:${paper.id}`] !== "" ? (
        <p className="sm-graph-empty sm-below">
          {paper.text ? (
            <button type="button" className="sm-btn" onClick={() => void loadClaims(paper.id)}>
              Find its key sentences
            </button>
          ) : (
            "This paper has no text to pick sentences from."
          )}
        </p>
      ) : null}
    </div>
  );
}

/* ---------------- right: chat ---------------- */

function Chat({ draft, setDraft }: { draft: string; setDraft: (q: string) => void }) {
  const messages = useMap((s) => s.messages);
  const asking = useMap((s) => s.asking);
  const inSentence = useMap((s) => s.layer.includes("#"));
  const { ask } = useMap.getState();
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, asking]);

  useEffect(() => {
    if (draft) input.current?.focus();
  }, [draft]);

  const send = () => {
    if (!draft.trim()) return;
    void ask(draft);
    setDraft("");
  };

  return (
    <aside className="sm-chat" aria-label="Ask AI">
      <header className="sm-head">
        <span className="sm-head-claim">Ask AI</span>
      </header>
      <div className="sm-messages" aria-live="polite">
        {messages.length === 0 ? (
          <p className="sm-muted">
            Ask how your papers relate, or how to combine them. Click a link on the map to ask about it. Inside a sentence, questions are about that sentence.
          </p>
        ) : null}
        {messages.map((m, i) => (
          <MessageView key={i} message={m} />
        ))}
        {asking ? <p className="sm-muted">Reading your papers…</p> : null}
        <div ref={end} />
      </div>
      <form
        className="sm-form"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          ref={input}
          value={draft}
          rows={2}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={inSentence ? "Ask about this sentence" : "Ask about your papers"}
          aria-label="Message"
        />
        <button type="submit" className="sm-btn" disabled={!draft.trim() || asking}>
          Send
        </button>
      </form>
    </aside>
  );
}

function MessageView({ message }: { message: Message }) {
  const adding = useMap((s) => s.adding);
  const sources = useMap((s) => s.sources);
  const { addRecommended } = useMap.getState();

  if (message.role === "user") return <p className="sm-user">{message.text}</p>;
  if ("recs" in message) {
    return (
      <div className="sm-assistant">
        <p>{message.text}</p>
        <ul className="sm-recs">
          {message.recs.map((r) => {
            const added = sources.some((s) => s.url === r.url);
            const state = adding[r.url];
            return (
              <li key={r.url}>
                <a href={r.url} target="_blank" rel="noreferrer" className="sm-rec-title">
                  {r.title}
                </a>
                <span className="sm-rec-why">{r.why}</span>
                {added ? (
                  <span className="sm-muted">On your map</span>
                ) : (
                  <button type="button" className="sm-btn" disabled={state === ""} onClick={() => void addRecommended(r)}>
                    {state === "" ? "Adding…" : "+ Add to map"}
                  </button>
                )}
                {state ? <span className="sm-error">{state}</span> : null}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }
  return (
    <div className={`sm-assistant${message.error ? " is-error" : ""}`}>
      <p>{message.text}</p>
      {message.quotes?.length ? (
        message.quotes.map((q) => (
          <blockquote key={q.quote} className="sm-chat-quote">
            “{q.quote}”<span>{q.cite}</span>
          </blockquote>
        ))
      ) : message.error ? null : (
        <p className="sm-muted">No passage was quoted, so this answer is not backed by your papers.</p>
      )}
    </div>
  );
}

function shorten(title: string) {
  if (/^https?:\/\//.test(title)) {
    try {
      return new URL(title).hostname.replace(/^www\./, "");
    } catch {
      // Fall through to the plain cut.
    }
  }
  return title.length > 24 ? `${title.slice(0, 22)}…` : title;
}
