import fs from "node:fs";
import path from "node:path";
import type { Store } from "../store";

/** Mufradat writes this file and only this one: the edits the add-on in Anki has yet to apply. */
export const CHANGES_FILE = "anki-changes.json";
/** The add-on writes this file and Mufradat only reads it: the ids of the edits it has applied. */
export const APPLIED_FILE = "anki-applied.json";

const MAX_APPLIED = 100_000;
const MAX_APPLIED_BYTES = 16 * 1024 * 1024;

/** Lists the edits Anki has yet to take, replacing the file whole so the add-on never reads half of it. */
export function writeChanges(store: Store): void {
  const file = path.join(store.root, CHANGES_FILE);
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify({ version: 1, changes: store.pendingAnkiChanges() }));
  fs.renameSync(temporary, file);
}

/** The ids the add-on says it has applied. A file that is missing or not what it should be says none. */
export function readApplied(root: string): string[] {
  const file = path.join(root, APPLIED_FILE);
  try {
    if (fs.statSync(file).size > MAX_APPLIED_BYTES) return [];
    const body: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    const list = typeof body === "object" && body !== null ? (body as { applied?: unknown }).applied : undefined;
    if (!Array.isArray(list)) return [];
    return list.filter((id): id is string => typeof id === "string" && id !== "").slice(0, MAX_APPLIED);
  } catch {
    return [];
  }
}

/** Takes the edits the add-on has applied off the list; returns how many were still waiting. */
export function ingestAcks(store: Store): number {
  const taken = store.markAnkiApplied(readApplied(store.root));
  if (taken > 0) writeChanges(store);
  return taken;
}
