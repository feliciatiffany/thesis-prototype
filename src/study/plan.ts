/** The user test plan ("Ideation prototype user test plan" doc), as data for the /study page. */

export type ProtoId = "canvas" | "map" | "trail";
export type TopicId = "T1" | "T2" | "T3" | "T4";

export const PROTOS: Record<ProtoId, { name: string; path: string; storageKey: string }> = {
  canvas: { name: "Canvas", path: "/canvas", storageKey: "doubt.canvas.v3" },
  map: { name: "Source map", path: "/map", storageKey: "doubt.map.v3" },
  trail: { name: "Paper trail", path: "/trail", storageKey: "doubt.trail.v2" },
};

export const TOPICS: Record<TopicId, { name: string; question: string; papers: string }> = {
  T1: {
    name: "Note-taking",
    question: "Do people remember more when they take notes by hand than on a laptop?",
    papers: "Mueller & Oppenheimer 2014; Morehead, Dunlosky & Rawson 2019; Urry et al. 2021; Voyer et al. 2022",
  },
  T2: {
    name: "Growth mindset",
    question: "Do growth-mindset programs improve students' grades?",
    papers: "Yeager et al. 2019; Sisk et al. 2018; Burnette et al. 2023; Macnamara & Burgoyne 2023",
  },
  T3: {
    name: "Power posing",
    question: "Does holding a “power pose” change how confident people feel and act?",
    papers: "Carney, Cuddy & Yap 2010; Ranehill et al. 2015; Cuddy, Schultz & Fosse 2018; Simmons & Simonsohn 2017",
  },
  T4: {
    name: "Willpower",
    question: "Does using self-control on one task make people worse at the next one (ego depletion)?",
    papers: "Baumeister et al. 1998; Hagger et al. 2016; Vohs et al. 2021; Dang 2018",
  },
};

/** Slots 2–4 always use T2, T3, T4. The prototypes rotate so each meets each slot equally. */
export const ORDERS: Record<string, [ProtoId, ProtoId, ProtoId]> = {
  U1: ["canvas", "map", "trail"],
  U2: ["canvas", "trail", "map"],
  U3: ["map", "canvas", "trail"],
  U4: ["map", "trail", "canvas"],
  U5: ["trail", "canvas", "map"],
  U6: ["trail", "map", "canvas"],
};
export const SLOT_TOPICS: TopicId[] = ["T2", "T3", "T4"];

export const SCENARIO =
  "You're starting the background section of a short proposal. Your advisor asked you: “{q}” Here are four papers on it. You're not writing the section today, just working out what you could say.";

export const CORE_TASKS = [
  "Get a sense of what these four papers are about and how they relate. Tell me when you think you have it. — Then: tell me in your own words.",
  "Pick one sentence from these papers that you'd most like to use in your proposal. Find out how far you can rely on it.",
  "Add one thought of your own, next to the idea it came from. Then remove one thing on screen you don't need.",
  "Write the one sentence you'd put in your proposal about this question. — Then: how confident are you, from 1 to 7?",
];

export const EXTRA_TASKS: Record<ProtoId, [string, string]> = {
  canvas: [
    "Go back to where you can see the whole board, then return to the paper you were reading.",
    "Using the board, find out how two of the papers differ.",
  ],
  map: [
    "(Start them inside a sentence.) Get back to where you see all the papers, then go into a different paper.",
    "Find more research related to one paper. Keep one suggestion you'd want and get rid of one you don't.",
  ],
  trail: [
    "Show me which passage in which paper your sentence relies on.",
    "Find a paper that isn't in your library yet and add it.",
  ],
};

export const DONT_SAY = ["disagree", "contradict", "conflict", "replicate", "check"];
