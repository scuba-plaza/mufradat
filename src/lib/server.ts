import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { APPLIED_FILE, ingestAcks, writeChanges } from "./anki-changes";
import { loadConfig, type Config } from "./config";
import { NotFound, Refused } from "./errors";
import { createSnapshot, dailyDue, listSnapshots, localDay } from "./snapshots";
import { openStore, type Store } from "./store";

interface Entry {
  workspace: string;
  store: Store;
  dailyDay?: string;
  /** When the add-on's file of applied edits last changed, as last read; null for no file. */
  appliedStamp?: number | null;
}

const g = globalThis as unknown as { __mufradat?: Entry };

function ensureDaily(entry: Entry, now: Date): void {
  const day = localDay(now);
  if (entry.dailyDay === day) return;
  const { words } = entry.store.counts();
  if (words === 0) return;
  entry.dailyDay = day;
  try {
    if (dailyDue(listSnapshots(entry.store.root), now, words)) createSnapshot(entry.store, "daily", { now });
  } catch (error) {
    console.error(error);
  }
}

/** Learns which edits the add-on in Anki has applied, when it has written its file since the last look. */
function ensureAcks(entry: Entry): void {
  let stamp: number | null = null;
  try {
    stamp = fs.statSync(path.join(entry.store.root, APPLIED_FILE)).mtimeMs;
  } catch {
    // The add-on has not written one.
  }
  if (entry.appliedStamp === stamp) return;
  try {
    if (stamp !== null) ingestAcks(entry.store);
    entry.appliedStamp = stamp;
  } catch (error) {
    console.error(error);
  }
}

/** The config as it is now, and the store for its workspace. */
export function context(): { cfg: Config; store: Store } {
  const cfg = loadConfig();
  if (!g.__mufradat || g.__mufradat.workspace !== cfg.workspace || !g.__mufradat.store.isOpen()) {
    g.__mufradat?.store.close();
    g.__mufradat = { workspace: cfg.workspace, store: openStore(cfg.workspace) };
    try {
      writeChanges(g.__mufradat.store);
    } catch (error) {
      console.error(error);
    }
  }
  ensureAcks(g.__mufradat);
  ensureDaily(g.__mufradat, new Date());
  return { cfg, store: g.__mufradat.store };
}

export const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const v = await req.json();
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Runs a handler and answers what it throws: 404 for what is not there, 400 or its own status for what cannot be done, 500 for a bug. */
export async function handle(fn: () => Promise<Response> | Response): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof NotFound) return fail(e.message, 404);
    if (e instanceof Refused) return fail(e.message, e.status);
    return fail(e instanceof Error ? e.message : "Something went wrong.", 500);
  }
}
