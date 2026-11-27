import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Local user testing, dev server only.
 *
 * AI answers can be saved and played back, so a session costs nothing once a
 * topic has been run through. STUDY_AI picks how:
 * - live (default): every call goes to the API, nothing is saved.
 * - cache: a saved answer is played back; anything new goes to the API and is saved.
 * - offline: only saved answers; anything new says it is not available. No API calls.
 *
 * Prepared boards (one per prototype and topic) are saved next to the answers,
 * so every participant starts from exactly the same board.
 * Everything lives in study-data/, which git ignores: it holds paper text.
 */

export type AiMode = "live" | "cache" | "offline";
export const STUDY_APPS = ["canvas", "map", "trail"] as const;
export type StudyApp = (typeof STUDY_APPS)[number];
export const TOPICS = ["T2", "T3", "T4"] as const;

const ROOT = join(process.cwd(), "study-data");
const CACHE = join(ROOT, "answers");
const BOARDS = join(ROOT, "boards");
/** A played-back answer waits as long as the real one took, up to this. */
const MAX_WAIT_MS = 20_000;

export function aiMode(): AiMode {
  const m = process.env.STUDY_AI;
  return m === "cache" || m === "offline" ? m : "live";
}

type Entry = { route: string; ms: number; savedAt: string; response: unknown };

const keyOf = (route: string, body: string) => createHash("sha256").update(`${route}\n${body}`).digest("hex").slice(0, 32);
const fileOf = (route: string, key: string) => join(CACHE, route.replace(/^\/api\//, ""), `${key}.json`);
const isError = (r: unknown) => !!r && typeof r === "object" && "error" in r;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Runs one API route through the mode above. `raw` is the request body as sent. */
export async function withCache(route: string, raw: string, live: () => Promise<unknown>): Promise<unknown> {
  const mode = aiMode();
  if (mode === "live") return live();

  const file = fileOf(route, keyOf(route, raw));
  if (existsSync(file)) {
    const entry = JSON.parse(readFileSync(file, "utf8")) as Entry;
    await sleep(Math.min(entry.ms, MAX_WAIT_MS));
    return entry.response;
  }
  if (mode === "offline") return { error: "Not available in this test version." };

  const started = Date.now();
  const response = await live();
  if (!isError(response)) {
    const entry: Entry = { route, ms: Date.now() - started, savedAt: new Date().toISOString(), response };
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, JSON.stringify(entry));
  }
  return response;
}

const boardFile = (app: StudyApp, topic: string) => join(BOARDS, `${app}-${topic}.json`);
const validBoard = (app: string, topic: string) =>
  (STUDY_APPS as readonly string[]).includes(app) && (TOPICS as readonly string[]).includes(topic);

export function readBoard(app: string, topic: string): string | null {
  if (!validBoard(app, topic)) return null;
  const file = boardFile(app as StudyApp, topic);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}

export function saveBoard(app: string, topic: string, data: string): boolean {
  if (!validBoard(app, topic)) return false;
  JSON.parse(data); // Refuse anything that is not JSON.
  mkdirSync(BOARDS, { recursive: true });
  writeFileSync(boardFile(app as StudyApp, topic), data);
  return true;
}

export type StudyStatus = {
  mode: AiMode;
  hasKey: boolean;
  answers: number;
  boards: Record<string, string>;
};

export function status(): StudyStatus {
  let answers = 0;
  if (existsSync(CACHE)) {
    for (const dir of readdirSync(CACHE)) answers += readdirSync(join(CACHE, dir)).length;
  }
  const boards: Record<string, string> = {};
  for (const app of STUDY_APPS) {
    for (const topic of TOPICS) {
      const file = boardFile(app, topic);
      if (existsSync(file)) boards[`${app}-${topic}`] = statSync(file).mtime.toISOString();
    }
  }
  return { mode: aiMode(), hasKey: !!process.env.ANTHROPIC_API_KEY, answers, boards };
}
