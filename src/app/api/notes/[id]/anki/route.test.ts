import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { APPLIED_FILE, CHANGES_FILE } from "@/lib/anki-changes";
import { context } from "@/lib/server";
import { tempWorkspace, withParams } from "@/lib/testing/workspace";
import { openCard } from "@/lib/words";
import { PUT } from "./route";

const put = (id: string, body: unknown) =>
  PUT(
    new Request(`http://127.0.0.1/api/notes/${id}/anki`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    withParams({ id }),
  );

const changesOf = (root: string) => JSON.parse(fs.readFileSync(path.join(root, CHANGES_FILE), "utf8")).changes as { id: string; guid: string; ord: number; field: string; value: number }[];

describe("changing a card in Anki through the API", () => {
  tempWorkspace();

  it("saves a flag and the leech tag, answers with the card, and lists them for the add-on", async () => {
    const { store } = context();
    const id = openCard(store, { rank: 10 })!;
    expect((await (await put(id, { field: "flag", ord: 1, value: 7 })).json()).note.ankiEdits).toEqual([{ ord: 1, field: "flag", value: 7, waiting: true }]);
    const res = await put(id, { field: "leech", value: true });
    expect(res.status).toBe(200);
    expect((await res.json()).note.ankiEdits.map((e: { ord: number; field: string; value: number }) => [e.ord, e.field, e.value])).toEqual([[-1, "leech", 1], [1, "flag", 7]]);
    expect(changesOf(store.root).map(({ guid, ord, field, value }) => ({ guid, ord, field, value }))).toEqual([
      { guid: id, ord: -1, field: "leech", value: 1 },
      { guid: id, ord: 1, field: "flag", value: 7 },
    ]);
  });

  it("takes an edit back with null, and does not take the approval back", async () => {
    const { store } = context();
    const id = openCard(store, { rank: 10 })!;
    store.setAudio(id, "word", Buffer.from([0xff, 0xfb, 0x90, 0x00, 1, 2, 3, 4]), "tts");
    expect(store.approve(id).ok).toBe(true);
    await put(id, { field: "flag", ord: 0, value: 3 });
    const res = await put(id, { field: "flag", ord: 0, value: null });
    expect((await res.json()).note).toMatchObject({ ankiEdits: [], status: "approved" });
    expect(changesOf(store.root)).toEqual([]);
  });

  it("refuses what Anki cannot be asked for, in words, and an unknown card", async () => {
    const { store } = context();
    const id = openCard(store, { rank: 10 })!;
    const refused = async (body: unknown) => {
      const res = await put(id, body);
      expect(res.status).toBe(400);
      return (await res.json()).error;
    };
    expect(await refused({ field: "flag", ord: 0, value: 9 })).toBe("A flag is a whole number from 0 to 7.");
    expect(await refused({ field: "flag", ord: 5, value: 1 })).toBe("This word has no such card in Anki.");
    expect(await refused({ field: "leech", ord: 0, value: true })).toBe("leech belongs to the word, not to one of its cards.");
    expect(await refused({})).toBe("field must be flag or leech.");
    expect(await refused({ field: "suspended", ord: 0, value: true })).toBe("field must be flag or leech.");
    const none = await put("no-such-card", { field: "flag", ord: 0, value: 1 });
    expect([none.status, await none.json()]).toEqual([404, { error: "There is no such card." }]);
    expect(store.getNote(id)!.ankiEdits).toEqual([]);
  });

  it("learns that the add-on has applied an edit from its file, on the next request, and stops listing it", async () => {
    const { store } = context();
    const id = openCard(store, { rank: 10 })!;
    await put(id, { field: "flag", ord: 0, value: 7 });
    await put(id, { field: "flag", ord: 1, value: 1 });
    const [first] = changesOf(store.root);
    fs.writeFileSync(path.join(store.root, APPLIED_FILE), JSON.stringify({ applied: [first.id] }));
    const { store: again } = context();
    expect(again.getNote(id)!.ankiEdits.map((e) => [e.ord, e.waiting])).toEqual([[0, false], [1, true]]);
    expect(changesOf(store.root).map((c) => c.ord)).toEqual([1]);
  });

  it("reads the add-on's file again on the next request when taking what it says failed once", async () => {
    const { store } = context();
    const id = openCard(store, { rank: 10 })!;
    await put(id, { field: "flag", ord: 0, value: 7 });
    fs.writeFileSync(path.join(store.root, APPLIED_FILE), JSON.stringify({ applied: [changesOf(store.root)[0].id] }));
    const take = store.acknowledgeAnki;
    store.acknowledgeAnki = () => {
      throw new Error("database is locked");
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    context();
    store.acknowledgeAnki = take;
    logged.mockRestore();
    expect(store.getNote(id)!.ankiEdits.map((e) => e.waiting)).toEqual([true]);
    expect(context().store.getNote(id)!.ankiEdits.map((e) => e.waiting)).toEqual([false]);
  });

  it("writes the list again when the workspace is opened, so a restored backup cannot leave an old one", async () => {
    const { store } = context();
    fs.writeFileSync(path.join(store.root, CHANGES_FILE), JSON.stringify({ version: 1, changes: [{ id: "stale", guid: "x", ord: 0, field: "flag", value: 1 }] }));
    expect(changesOf(store.root).map((c) => c.id)).toEqual(["stale"]);
    delete (globalThis as { __mufradat?: unknown }).__mufradat;
    context();
    expect(changesOf(store.root)).toEqual([]);
  });
});
