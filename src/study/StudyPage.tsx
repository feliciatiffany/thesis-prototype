import { useCallback, useEffect, useState } from "react";
import {
  CORE_TASKS,
  DONT_SAY,
  EXTRA_TASKS,
  ORDERS,
  PROTOS,
  SCENARIO,
  SLOT_TOPICS,
  TOPICS,
  type ProtoId,
  type TopicId,
} from "./plan.ts";
import "./study.css";

type Status = { mode: "live" | "cache" | "offline"; hasKey: boolean; answers: number; boards: Record<string, string> };
type Slot = { n: number; topic: TopicId; proto: ProtoId | null };

const PIDS = Object.keys(ORDERS);
const day = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function slotsFor(pid: string): Slot[] {
  return [{ n: 1, topic: "T1", proto: null }, ...ORDERS[pid].map((proto, i) => ({ n: i + 2, topic: SLOT_TOPICS[i], proto }))];
}

/** Facilitator page for local user testing: run a session from the plan, and prepare the boards it uses. */
export function StudyPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [pid, setPid] = useState("U1");
  const [slot, setSlot] = useState(1);
  const [note, setNote] = useState("");

  const refresh = useCallback(() => {
    fetch("/api/study/status")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);
  useEffect(refresh, [refresh]);

  const open = async (s: Slot) => {
    if (!s.proto) return;
    setSlot(s.n);
    const p = PROTOS[s.proto];
    const res = await fetch(`/api/study/board?app=${s.proto}&topic=${s.topic}`);
    if (!res.ok) {
      setNote(`No ${p.name} board saved for ${s.topic} yet. Set it up below first.`);
      return;
    }
    try {
      localStorage.setItem(p.storageKey, await res.text());
    } catch {
      setNote("The browser would not store the board. Clear this site's data and try again.");
      return;
    }
    setNote(`${p.name} is reset to the ${TOPICS[s.topic].name} board for ${pid}.`);
    window.open(`${p.path}?pid=${pid.toLowerCase()}`, "_blank");
  };

  const save = async (proto: ProtoId, topic: TopicId) => {
    const p = PROTOS[proto];
    const data = localStorage.getItem(p.storageKey);
    if (!data) {
      setNote(`Nothing to save: open ${p.name} and add the ${topic} papers first.`);
      return;
    }
    if (status?.boards[`${proto}-${topic}`] && !window.confirm(`Replace the saved ${p.name} board for ${topic}?`)) return;
    const res = await fetch(`/api/study/board?app=${proto}&topic=${topic}`, { method: "POST", body: data });
    setNote(res.ok ? `Saved what ${p.name} shows now as the ${topic} board.` : "Could not save the board.");
    refresh();
  };

  const slots = slotsFor(pid);
  const current = slots.find((s) => s.n === slot) ?? slots[0];
  const topic = TOPICS[current.topic];

  return (
    <main className="st">
      <header className="st-head">
        <h1>User test</h1>
        {status ? (
          <p className={status.mode === "live" ? "st-warn" : ""}>
            {status.mode === "cache" && "Saved answers are played back; anything new is asked live and saved. "}
            {status.mode === "offline" && "Only saved answers. Nothing new is asked, so nothing costs. "}
            {status.mode === "live" && "Every AI call costs money and nothing is saved. Run npm run study instead. "}
            {status.answers} saved answers. {status.hasKey ? "" : "No API key: only saved answers will work."}
          </p>
        ) : (
          <p className="st-warn">Can't reach the dev server. Start it with npm run study.</p>
        )}
      </header>

      <section className="st-sec">
        <h2>Run a session</h2>
        <div className="st-pids" role="group" aria-label="Participant">
          {PIDS.map((p) => (
            <button key={p} className={p === pid ? "is-on" : ""} onClick={() => (setPid(p), setSlot(1), setNote(""))}>
              {p}
            </button>
          ))}
        </div>

        <ol className="st-slots">
          {slots.map((s) => {
            const ready = !s.proto || !!status?.boards[`${s.proto}-${s.topic}`];
            return (
              <li key={s.n} className={s.n === slot ? "is-on" : ""}>
                <button className="st-slot" onClick={() => setSlot(s.n)}>
                  <span className="st-slot-n">Slot {s.n}</span>
                  <span className="st-slot-what">{s.proto ? PROTOS[s.proto].name : "Plain chat"}</span>
                  <span className="st-slot-topic">
                    {s.topic} {TOPICS[s.topic].name}
                  </span>
                </button>
                {s.proto ? (
                  <button className="st-btn" disabled={!ready} onClick={() => open(s)} title={ready ? "" : "Set up this board first"}>
                    {ready ? "Reset and open ↗" : "Board not set up"}
                  </button>
                ) : (
                  <a className="st-btn" href="https://claude.ai/new" target="_blank" rel="noreferrer">
                    Claude.ai ↗
                  </a>
                )}
              </li>
            );
          })}
        </ol>
        {note && <p className="st-note">{note}</p>}

        <div className="st-script">
          <h3>
            Slot {current.n}: read aloud {current.proto ? `· ${PROTOS[current.proto].name}` : "· Plain chat"}
          </h3>
          <p className="st-say">
            <b>Belief first.</b> “Before you look at anything: what do you think the answer is, and how sure are you, from 1 to 7?”
          </p>
          <p className="st-say">{SCENARIO.replace("{q}", topic.question)}</p>
          {!current.proto && <p className="st-hint">Claude.ai: a new chat with the four {current.topic} PDFs attached, no messages sent.</p>}
          {current.proto && <p className="st-hint">First, 1 minute to look around without help.</p>}
          <ol className="st-tasks">
            {CORE_TASKS.map((t, i) => (
              <li key={i}>{!current.proto && i === 2 ? "Note one thought of your own wherever you'd normally keep it." : t}</li>
            ))}
          </ol>
          {current.proto && (
            <>
              <h4>Extra tasks</h4>
              <ol className="st-tasks" type="A">
                {EXTRA_TASKS[current.proto].map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
            </>
          )}
          <p className="st-hint">
            Don't say: {DONT_SAY.join(", ")}. Stuck 60 s: “What are you looking for right now?” Stuck 2 min: show them, mark assisted.
          </p>
        </div>
      </section>

      <section className="st-sec">
        <h2>Set up the boards</h2>
        <p className="st-hint">
          Once per topic, before the pilot. For each cell: open the prototype, clear it, add that topic's four PDFs and wait until
          it has finished reading them. Come back here and press Save. Then do the pilot in npm run study, so the answers people
          are likely to ask for get saved.
        </p>
        <table className="st-boards">
          <thead>
            <tr>
              <th />
              {SLOT_TOPICS.map((t) => (
                <th key={t}>
                  {t} {TOPICS[t].name}
                  <span>{TOPICS[t].papers}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(Object.keys(PROTOS) as ProtoId[]).map((proto) => (
              <tr key={proto}>
                <th>
                  {PROTOS[proto].name}
                  <a href={PROTOS[proto].path} target="_blank" rel="noreferrer">
                    Open ↗
                  </a>
                </th>
                {SLOT_TOPICS.map((t) => {
                  const saved = status?.boards[`${proto}-${t}`];
                  return (
                    <td key={t}>
                      <span className={saved ? "" : "st-missing"}>{saved ? `Saved ${day(saved)}` : "Not saved"}</span>
                      <button className="st-btn" onClick={() => save(proto, t)}>
                        Save current
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
