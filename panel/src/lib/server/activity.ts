// Switchboard's own change history: who turned what on or off, and when.
// Flagsmith's audit log isn't visible on every plan, and non-developers need to
// know who flipped a switch. Only changes made through Switchboard are recorded.
// Stored as JSON lines in ACTIVITY_FILE (a Docker volume in docker-compose.yml).

import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { ActivityEntry } from "../types";

const FILE = process.env.ACTIVITY_FILE || "./data/activity.jsonl";
const MAX_READ = 2000;

export async function recordActivity(entry: ActivityEntry): Promise<void> {
  try {
    await mkdir(dirname(FILE), { recursive: true });
    await appendFile(FILE, `${JSON.stringify(entry)}\n`, "utf8");
  } catch (err) {
    // A failed history write must never undo or block the change itself.
    console.warn("[activity] could not record change:", (err as Error).message);
  }
}

export async function readActivity(environmentKey: string, limit = 50): Promise<ActivityEntry[]> {
  let text = "";
  try {
    text = await readFile(FILE, "utf8");
  } catch {
    return [];
  }
  const lines = text.trim().split("\n").slice(-MAX_READ);
  const entries: ActivityEntry[] = [];
  for (let i = lines.length - 1; i >= 0 && entries.length < limit; i--) {
    try {
      const entry = JSON.parse(lines[i]) as ActivityEntry;
      if (entry.environmentKey === environmentKey) entries.push(entry);
    } catch {
      // skip a damaged line
    }
  }
  return entries;
}
