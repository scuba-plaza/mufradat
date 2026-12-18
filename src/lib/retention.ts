import type { SnapshotReason } from "./types";

export interface RetentionEntry {
  id: string;
  reason: SnapshotReason;
  dbBytes: number;
  clips: Record<string, number>;
}

export interface Limits {
  dailyKeep: number;
  budgetBytes: number;
}

export const DEFAULT_LIMITS: Limits = { dailyKeep: 14, budgetBytes: 1024 ** 3 };

function byId(a: RetentionEntry, b: RetentionEntry): number {
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

const isAutomatic = (e: RetentionEntry) => e.reason === "daily";

export function automaticSize(entries: RetentionEntry[]): number {
  return sizeOf(entries.filter(isAutomatic));
}

function sizeOf(entries: RetentionEntry[]): number {
  const clips = new Map<string, number>();
  for (const e of entries) for (const [key, bytes] of Object.entries(e.clips)) clips.set(key, bytes);
  return entries.reduce((sum, e) => sum + e.dbBytes, 0) + [...clips.values()].reduce((sum, bytes) => sum + bytes, 0);
}

export function selectRemovals(entries: RetentionEntry[], limits: Limits): string[] {
  const automatic = entries.filter(isAutomatic).sort(byId);
  const removed = new Set<string>();
  const newest = new Set<string>();
  for (const old of automatic.slice(0, Math.max(0, automatic.length - limits.dailyKeep))) removed.add(old.id);
  if (automatic.length > 0) newest.add(automatic[automatic.length - 1].id);
  while (sizeOf(automatic.filter((e) => !removed.has(e.id))) > limits.budgetBytes) {
    const next = automatic.find((e) => !removed.has(e.id) && !newest.has(e.id));
    if (!next) break;
    removed.add(next.id);
  }
  return automatic.filter((e) => removed.has(e.id)).map((e) => e.id);
}
