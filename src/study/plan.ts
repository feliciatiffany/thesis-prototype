/**
 * The user test plan ("Ideation prototype user test plan" doc), as data for the /study page.
 * 15 minutes a person: one prototype each, one task, the same topic for everyone.
 * The Nov 9 interviews (P01–P05, same question, their usual tools) are the baseline.
 */

export type ProtoId = "canvas" | "map" | "trail";

export const PROTOS: Record<ProtoId, { name: string; path: string; storageKey: string }> = {
  canvas: { name: "Canvas", path: "/canvas", storageKey: "doubt.canvas.v3" },
  map: { name: "Source map", path: "/map", storageKey: "doubt.map.v3" },
  trail: { name: "Paper trail", path: "/trail", storageKey: "doubt.trail.v2" },
};

/** One topic for everyone, so the prototypes are compared on the same papers. */
export const TOPIC = {
  id: "T1",
  name: "Note-taking",
  question: "Do people remember more when they take notes by hand than on a laptop?",
  papers: "Mueller & Oppenheimer 2014; Morehead, Dunlosky & Rawson 2019; Urry et al. 2021; Voyer et al. 2022",
};

/** Participants rotate through the prototypes, so each gets the same number of people. */
export const PARTICIPANTS: { pid: string; proto: ProtoId }[] = Array.from({ length: 9 }, (_, i) => ({
  pid: `U${i + 1}`,
  proto: (["canvas", "map", "trail"] as const)[i % 3],
}));

export const STEPS: { min: string; what: string; say?: string }[] = [
  {
    min: "0–1",
    what: "Consent and intro",
    say: "I'm testing an early tool, not you. There are no right answers. Please think aloud the whole time.",
  },
  {
    min: "1–2",
    what: "Belief",
    say: "Before you look at anything: do people remember more when they take notes by hand than on a laptop? How sure are you, from 1 to 7?",
  },
  {
    min: "2–10",
    what: "The task (stop at 8 minutes)",
    say: "You're starting the background section of a short proposal. Your advisor asked: “Do people remember more when they take notes by hand than on a laptop?” Here are four papers on it. Use this tool to work out the one sentence you'd write in your proposal. Tell me when you have it.",
  },
  {
    min: "10–14",
    what: "Questions (screen turned away)",
    say: "Read me your sentence. How confident are you in it, 1 to 7? Which paper is it based on? Do the other papers agree with it? Then the five ratings and: was there anything on screen you didn't use or didn't understand?",
  },
  {
    min: "14–15",
    what: "Reveal",
    say: "Mueller & Oppenheimer found longhand better; Morehead 2019 and Urry 2021 repeated the study and found no reliable difference. Did you notice that while working? Would you change your sentence?",
  },
];

export const DONT_SAY = ["disagree", "contradict", "conflict", "replicate", "check"];
