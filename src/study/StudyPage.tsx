import { useCallback, useEffect, useState } from "react";
import { DONT_SAY, PARTICIPANTS, PROTOS, STEPS, TOPIC, type ProtoId } from "./plan.ts";
import "./study.css";

type Status = { mode: "live" | "cache" | "offline"; hasKey: boolean; answers: number; boards: Record<string, string> };

const day = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
/** Step i runs from STEPS[i].min's first number, in minutes. */
const stepAt = (sec: number) => STEPS.reduce((at, step, i) => (sec >= Number(step.min.split("–")[0]) * 60 ? i : at), 0);

/** Facilitator page for local user testing: run a 15-minute session, and prepare the boards it uses. */
export function StudyPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [pid, setPid] = useState("U1");
  const [note, setNote] = useState("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  const refresh = useCallback(() => {
    fetch("/api/study/status")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);
  useEffect(refresh, [refresh]);

  useEffect(() => {
    if (startedAt === null) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [startedAt]);

  const person = PARTICIPANTS.find((p) => p.pid === pid) ?? PARTICIPANTS[0];
  const proto = PROTOS[person.proto];
  const ready = !!status?.boards[`${person.proto}-${TOPIC.id}`];
  const elapsed = startedAt === null ? 0 : Math.floor((now - startedAt) / 1000);
  const step = startedAt === null ? -1 : stepAt(elapsed);

  const open = async () => {
    const res = await fetch(`/api/study/board?app=${person.proto}&topic=${TOPIC.id}`);
    if (!res.ok) {
      setNote(`No ${proto.name} board saved yet. Set it up below first.`);
      return;
    }
    try {
      localStorage.setItem(proto.storageKey, await res.text());
    } catch {
      setNote("The browser would not store the board. Clear this site's data and try again.");
      return;
    }
    setNote(`${proto.name} is reset to the prepared board for ${pid}.`);
    window.open(`${proto.path}?pid=${pid.toLowerCase()}`, "_blank");
  };

  const save = async (id: ProtoId) => {
    const p = PROTOS[id];
    const data = localStorage.getItem(p.storageKey);
    if (!data) {
      setNote(`Nothing to save: open ${p.name} and add the four papers first.`);
      return;
    }
    if (status?.boards[`${id}-${TOPIC.id}`] && !window.confirm(`Replace the saved ${p.name} board?`)) return;
    const res = await fetch(`/api/study/board?app=${id}&topic=${TOPIC.id}`, { method: "POST", body: data });
    setNote(res.ok ? `Saved what ${p.name} shows now as its board.` : "Could not save the board.");
    refresh();
  };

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
        <h2>Run a session · 15 minutes</h2>
        <div className="st-pids" role="group" aria-label="Participant">
          {PARTICIPANTS.map((p) => (
            <button
              key={p.pid}
              className={p.pid === pid ? "is-on" : ""}
              onClick={() => (setPid(p.pid), setStartedAt(null), setNote(""))}
              title={PROTOS[p.proto].name}
            >
              {p.pid}
            </button>
          ))}
        </div>

        <div className="st-run">
          <div>
            <p className="st-slot-n">{pid} uses</p>
            <p className="st-slot-what">{proto.name}</p>
            <p className="st-slot-topic">{TOPIC.question}</p>
          </div>
          <div className="st-run-actions">
            <button className="st-btn" disabled={!ready} onClick={open} title={ready ? "" : "Set up this board first"}>
              {ready ? "Reset and open ↗" : "Board not set up"}
            </button>
            {startedAt === null ? (
              <button className="st-btn" onClick={() => (setStartedAt(Date.now()), setNow(Date.now()))}>
                Start timer
              </button>
            ) : (
              <button className="st-btn" onClick={() => setStartedAt(null)}>
                {clock(elapsed)} · Stop
              </button>
            )}
          </div>
        </div>
        {note && <p className="st-note">{note}</p>}

        <ol className="st-steps">
          {STEPS.map((s, i) => (
            <li key={s.min} className={i === step ? "is-on" : ""}>
              <span className="st-step-min">{s.min} min</span>
              <span className="st-step-what">{s.what}</span>
              {s.say && <span className="st-say">“{s.say}”</span>}
            </li>
          ))}
        </ol>
        <p className="st-hint">
          Don't say: {DONT_SAY.join(", ")}. Stuck 60 s: “What are you looking for right now?” Stuck 2 min: show them and note it.
        </p>
      </section>

      <section className="st-sec">
        <h2>Set up the boards</h2>
        <p className="st-hint">
          Once, before the pilot. For each prototype: open it, clear it, add the four papers ({TOPIC.papers}) and wait until it
          has read them. Come back here and press Save. Then do the pilot in npm run study, so the answers people are likely to ask
          for get saved.
        </p>
        <table className="st-boards">
          <tbody>
            {(Object.keys(PROTOS) as ProtoId[]).map((id) => {
              const saved = status?.boards[`${id}-${TOPIC.id}`];
              return (
                <tr key={id}>
                  <th>{PROTOS[id].name}</th>
                  <td>
                    <span className={saved ? "" : "st-missing"}>{saved ? `Saved ${day(saved)}` : "Not saved"}</span>
                  </td>
                  <td className="st-cell-actions">
                    <a className="st-btn" href={PROTOS[id].path} target="_blank" rel="noreferrer">
                      Open ↗
                    </a>
                    <button className="st-btn" onClick={() => save(id)}>
                      Save current
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </main>
  );
}
