import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CHANGES_FILE, writeChanges } from "@/lib/anki/changes";
import { context } from "@/lib/server";
import { listSnapshots } from "@/lib/snapshots";
import { openWord, wordRows } from "@/lib/words";
import { tempWorkspace, withParams } from "@/lib/testing/workspace";
import { DELETE, PUT } from "./route";

const remove = (id: string) => DELETE(new Request(`http://127.0.0.1/api/words/${id}`, { method: "DELETE" }), withParams({ id }));

const edit = (id: string, body: Record<string, unknown>) =>
  PUT(
    new Request(`http://127.0.0.1/api/words/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    withParams({ id }),
  );

describe("a card through the API", () => {
  tempWorkspace();

  it("deletes the card, gives the word back as not started, and takes no snapshot of its own", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    const res = await remove(id);
    expect(res.status).toBe(204);
    expect(store.getWord(id)).toBeNull();
    expect(wordRows(store)[9]).toMatchObject({ rank: 10, id: null, status: "not-started" });
    expect(listSnapshots(store.root).filter((s) => s.reason !== "daily")).toEqual([]);
  });

  it("takes the changes waiting for Anki off the list the add-on reads, as the card goes", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    const other = openWord(store, { rank: 11 })!;
    store.suspend(id);
    store.requestAnkiChange(other, 0, "flag", 7);
    writeChanges(store);
    const listed = () => (JSON.parse(fs.readFileSync(path.join(store.root, CHANGES_FILE), "utf8")).changes as { guid: string }[]).map((c) => c.guid);
    expect(new Set(listed())).toEqual(new Set([id, other]));
    expect((await remove(id)).status).toBe(204);
    expect(listed()).toEqual([other]);
  });

  it("starts the word again under the id it had, so the next export updates the same Anki note", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    await remove(id);
    expect(openWord(context().store, { rank: 10 })).toBe(id);
  });

  it("answers the same when the card is already gone", async () => {
    const id = openWord(context().store, { rank: 10 })!;
    await remove(id);
    expect((await remove(id)).status).toBe(204);
    expect((await remove("no-such-card")).status).toBe(204);
  });

  it("saves the Arabic hint of the card", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    const res = await edit(id, { hintAr: "ليس كَتَب" });
    expect(res.status).toBe(200);
    expect(store.getWord(id)!.hintAr).toBe("ليس كَتَب");
  });
});
