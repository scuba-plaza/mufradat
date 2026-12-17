import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CHANGES_FILE } from "@/lib/anki-changes";
import { context } from "@/lib/server";
import { openCard } from "@/lib/words";
import { tempWorkspace, withParams } from "@/lib/testing/workspace";
import { DELETE, POST } from "./route";

const suspend = (id: string) => POST(new Request(`http://127.0.0.1/api/notes/${id}/suspend`, { method: "POST" }), withParams({ id }));
const unsuspend = (id: string) => DELETE(new Request(`http://127.0.0.1/api/notes/${id}/suspend`, { method: "DELETE" }), withParams({ id }));

const changesOf = (root: string) => JSON.parse(fs.readFileSync(path.join(root, CHANGES_FILE), "utf8")).changes as { guid: string; ord: number; field: string; value: number }[];

describe("suspending a card through the API", () => {
  tempWorkspace();

  it("suspends the word, keeps its approval, and lists a suspension for each Anki card for the add-on", async () => {
    const { store } = context();
    const id = openCard(store, { rank: 10 })!;
    store.setAudio(id, "word", Buffer.from([0xff, 0xfb, 0x90, 0x00, 1, 2, 3, 4]), "tts");
    expect(store.approve(id).ok).toBe(true);
    const res = await suspend(id);
    expect(res.status).toBe(200);
    const { note } = (await res.json()) as { note: { suspended: boolean; status: string } };
    expect(note).toMatchObject({ suspended: true, status: "approved" });
    expect(store.getNote(id)!.suspended).toBe(true);
    expect(changesOf(store.root).map(({ guid, ord, field, value }) => ({ guid, ord, field, value }))).toEqual([
      { guid: id, ord: 0, field: "suspended", value: 1 },
      { guid: id, ord: 1, field: "suspended", value: 1 },
    ]);
  });

  it("unsuspends the word and lists the unsuspension for the add-on", async () => {
    const { store } = context();
    const id = openCard(store, { rank: 10 })!;
    await suspend(id);
    const res = await unsuspend(id);
    expect(res.status).toBe(200);
    const { note } = (await res.json()) as { note: { suspended: boolean } };
    expect(note.suspended).toBe(false);
    expect(store.getNote(id)!.suspended).toBe(false);
    expect(changesOf(store.root).map((c) => [c.ord, c.field, c.value])).toEqual([[0, "suspended", 0], [1, "suspended", 0]]);
  });

  it("says there is no such card", async () => {
    context();
    for (const response of [await suspend("no-such-card"), await unsuspend("no-such-card")]) {
      expect([response.status, await response.json()]).toEqual([404, { error: "There is no such card." }]);
    }
  });
});
