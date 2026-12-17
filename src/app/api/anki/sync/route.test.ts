import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { context } from "@/lib/server";
import { ankiCollection } from "@/lib/testing/anki-collection";
import { tempWorkspace } from "@/lib/testing/workspace";
import { openWord } from "@/lib/words";
import { GET } from "../route";
import { POST } from "./route";

describe("syncing with Anki through the API", () => {
  const home = tempWorkspace();
  const collection = () => path.join(home(), "collection.anki2");

  it("reads the collection, answers with what it saw, and the cards show it afterwards", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    ankiCollection(collection(), {
      decks: ["Arabic MSA Core"],
      notes: [{ guid: id, tags: " leech ", cards: [{ ord: 0, flags: 7, deck: "Arabic MSA Core" }] }],
    }).close();
    vi.stubEnv("MUFRADAT_ANKI_COLLECTION", collection());
    const res = await POST();
    expect(res.status).toBe(200);
    const summary = await res.json();
    expect(summary).toMatchObject({
      root: "Arabic MSA Core", notes: 1, cards: 1, leeches: 1,
      flags: [{ number: 7, colour: "purple", label: "Hint missing", cards: 1 }],
    });
    expect(store.getWord(id)!.anki).toMatchObject({ inDeck: true, leech: true, cards: [{ ord: 0, flag: 7 }] });
    expect((await (await GET()).json()).syncedAt).toBe(summary.syncedAt);
  });

  it("says in words what is wrong with the setting, and keeps the earlier sync", async () => {
    vi.stubEnv("MUFRADAT_ANKI_COLLECTION", collection());
    const res = await POST();
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: `There is no Anki collection at ${collection()}. Set anki_collection in config.toml.` });
    fs.writeFileSync(collection(), "not a database");
    expect((await (await POST()).json()).error).toBe(`${collection()} is not an Anki collection Mufradat can read. Check anki_collection in config.toml.`);
    expect(context().store.ankiSync()).toBeNull();
  });
});
