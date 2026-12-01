import { STORAGE_KEY, STUDY_SCENARIOS } from "../config.ts";
import type { StudyData } from "../types.ts";

export function loadStudy(): StudyData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StudyData;
    if (parsed.version !== 1 || !parsed.started || !parsed.pid) return null;
    // A session saved before the quick test may hold chats that are no longer
    // part of it (it showed "Part 1 of 3"). Start that browser fresh instead.
    if (parsed.mode !== "pilot" && parsed.scenarioOrder?.some((id) => !STUDY_SCENARIOS.includes(id))) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveStudy(state: StudyData) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private mode or a full disk should not crash the session.
  }
}

export function clearStudy() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}
