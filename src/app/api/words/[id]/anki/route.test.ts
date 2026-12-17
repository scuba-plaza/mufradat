import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { APPLIED_FILE, CHANGES_FILE } from "@/lib/anki/changes";
import { context } from "@/lib/server";
import { tempWorkspace, withParams } from "@/lib/testing/workspace";
import { openWord } from "@/lib/words";
import { PUT } from "./route";

const put = (id: string, body: unknown) =>
  PUT(
    new Request(`http://127.0.0.1/api/words/${id}/anki`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    withParams({ id }),
  );

const changesOf = (root: string) => JSON.parse(fs.readFileSync(path.join(root, CHANGES_FILE), "utf8")).changes as { id: string; guid: string; ord: number; field: string; value: number }[];

describe("changing a card in Anki through the API", () => {
  tempWorkspace();

  it("saves a flag and the leech tag, answers with the card, and lists them for the add-on", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    expect((await (await put(id, { field: "flag", ord: 1, value: 7 })).json()).note.ankiChanges).toEqual([{ ord: 1, field: "flag", value: 7, waiting: true }]);
    const res = await put(id, { field: "leech", value: true });
    expect(res.status).toBe(200);
    expect((await res.json()).note.ankiChanges.map((e: { ord: number; field: string; value: number }) => [e.ord, e.field, e.value])).toEqual([[-1, "leech", 1], [1, "flag", 7]]);
    expect(changesOf(store.root).map(({ guid, ord, field, value }) => ({ guid, ord, field, value }))).toEqual([
      { guid: id, ord: -1, field: "leech", value: 1 },
      { guid: id, ord: 1, field: "flag", value: 7 },
    ]);
  });

  it("takes an edit back with null, and does not take the approval back", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    store.setAudio(id, "word", Buffer.from([0xff, 0xfb, 0x90, 0x00, 1, 2, 3, 4]));
    expect(store.approve(id).ok).toBe(true);
    await put(id, { field: "flag", ord: 0, value: 3 });
    const res = await put(id, { field: "flag", ord: 0, value: null });
    expect((await res.json()).note).toMatchObject({ ankiChanges: [], status: "approved" });
    expect(changesOf(store.root)).toEqual([]);
  });

  it("refuses what Anki cannot be asked for, in words, and an unknown card", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    const refused = async (body: unknown) => {
      const res = await put(id, body);
      expect(res.status).toBe(400);
      return (await res.json()).error;
    };
    expect(await refused({ field: "flag", ord: 0, value: 9 })).toBe("A flag is a whole number from 0 to 7.");
    expect(await refused({ field: "flag", ord: 5, value: 1 })).toBe("This word has no such Anki card.");
    expect(await refused({ field: "leech", ord: 0, value: true })).toBe("leech belongs to the word, not to one of its Anki cards.");
    expect(await refused({})).toBe("field must be flag, leech or suspended.");
    expect(await refused({ field: "suspended", ord: 0, value: true })).toBe("suspended belongs to the word, not to one of its Anki cards.");
    expect(store.getWord(id)!.ankiChanges).toEqual([]);
  });

  it("learns that the add-on has applied an edit from its file, on the next request, and stops listing it", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    await put(id, { field: "flag", ord: 0, value: 7 });
    await put(id, { field: "flag", ord: 1, value: 1 });
    const [first] = changesOf(store.root);
    fs.writeFileSync(path.join(store.root, APPLIED_FILE), JSON.stringify({ applied: [first.id] }));
    const { store: again } = context();
    expect(again.getWord(id)!.ankiChanges.map((e) => [e.ord, e.waiting])).toEqual([[0, false], [1, true]]);
    expect(changesOf(store.root).map((c) => c.ord)).toEqual([1]);
  });

  it("suspends the word with one request, keeps its approval, and lists a suspension for each Anki card for the add-on", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    expect(store.approve(id).ok).toBe(true);
    const res = await put(id, { field: "suspended", value: true });
    expect(res.status).toBe(200);
    expect((await res.json()).note).toMatchObject({ suspended: true, status: "approved" });
    expect(changesOf(store.root).map(({ guid, ord, field, value }) => ({ guid, ord, field, value }))).toEqual([
      { guid: id, ord: 0, field: "suspended", value: 1 },
      { guid: id, ord: 1, field: "suspended", value: 1 },
    ]);
  });

  it("unsuspends the word, lists the unsuspension, and takes a waiting suspension back with null", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    await put(id, { field: "suspended", value: true });
    const res = await put(id, { field: "suspended", value: false });
    expect((await res.json()).note.suspended).toBe(false);
    expect(changesOf(store.root).map((c) => [c.ord, c.field, c.value])).toEqual([[0, "suspended", 0], [1, "suspended", 0]]);
    await put(id, { field: "suspended", value: null });
    expect(store.getWord(id)!.ankiChanges).toEqual([]);
    expect(changesOf(store.root)).toEqual([]);
  });

  it("reads the add-on's file again on the next request when taking what it says failed once", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    await put(id, { field: "flag", ord: 0, value: 7 });
    fs.writeFileSync(path.join(store.root, APPLIED_FILE), JSON.stringify({ applied: [changesOf(store.root)[0].id] }));
    const take = store.markAnkiApplied;
    store.markAnkiApplied = () => {
      throw new Error("database is locked");
    };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    context();
    store.markAnkiApplied = take;
    logged.mockRestore();
    expect(store.getWord(id)!.ankiChanges.map((e) => e.waiting)).toEqual([true]);
    expect(context().store.getWord(id)!.ankiChanges.map((e) => e.waiting)).toEqual([false]);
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
