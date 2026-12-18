import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it, vi } from "vitest";
import { audioKey, audioPath } from "@/lib/audio";
import { deckGuids, unzip } from "@/lib/testing/deck";
import { context } from "@/lib/server";
import type { Store } from "@/lib/store";
import { openWord } from "@/lib/words";
import { mp3, tempWorkspace } from "@/lib/testing/workspace";
import { GET } from "./route";

const request = (q?: string, sub?: string) => {
  const params = new URLSearchParams();
  if (q !== undefined) params.set("q", q);
  if (sub !== undefined) params.set("sub", sub);
  return new Request(`http://127.0.0.1/api/export${params.size > 0 ? `?${params}` : ""}`);
};

/** The guids in each deck of a package. */
function decksOf(apkg: Buffer): Record<string, string[]> {
  const db = new Database(unzip(apkg).get("collection.anki2")!);
  const decks = Object.values(JSON.parse((db.prepare("SELECT decks FROM col").get() as { decks: string }).decks)) as { id: number; name: string }[];
  const rows = db.prepare("SELECT c.did, n.guid FROM cards c JOIN notes n ON n.id = c.nid").all() as { did: number; guid: string }[];
  db.close();
  const placed: Record<string, string[]> = {};
  for (const { did, guid } of rows) {
    const name = decks.find((d) => d.id === did)!.name;
    placed[name] = [...new Set([...(placed[name] ?? []), guid])].sort();
  }
  return placed;
}

function card(store: Store, rank: number, tags: string[], approved: boolean): string {
  const id = openWord(store, { rank })!;
  store.setAudio(id, "word", mp3);
  if (approved) expect(store.approve(id).ok).toBe(true);
  store.setTags(id, tags);
  return id;
}

describe("exporting through the API", () => {
  tempWorkspace();

  it("names the Anki card and the slot when a clip's file is missing", async () => {
    const { store } = context();
    const id = card(store, 10, [], true);
    fs.rmSync(audioPath(store.root, audioKey(mp3)));
    const res = await GET(request());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: `The audio for ${store.getWord(id)!.headword} (word) is missing from the workspace. Generate or upload it again on the word.`,
    });
  });

  it("answers with the deck as a download and writes nothing to the workspace", async () => {
    const { store } = context();
    card(store, 10, [], true);
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="arabic-deck-\d{4}-\d{2}-\d{2}\.apkg"$/);
    expect([...Buffer.from(await res.arrayBuffer()).subarray(0, 2)]).toEqual([0x50, 0x4b]);
    expect(fs.existsSync(path.join(store.root, "exports"))).toBe(false);
    expect(fs.readdirSync(store.root, { recursive: true }).filter((file) => String(file).endsWith(".apkg"))).toEqual([]);
  });

  it("refuses when nothing is approved", async () => {
    context();
    const res = await GET(request());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "There are no approved words to export." });
  });

  it("exports only the approved Anki cards the search matches", async () => {
    const { store } = context();
    const x = card(store, 1, ["lesson_1"], true);
    const y = card(store, 2, ["lesson_1"], true);
    card(store, 3, ["lesson_2"], true);
    card(store, 4, ["lesson_1"], false);
    const res = await GET(request("tag:lesson_1"));
    expect(res.status).toBe(200);
    expect(deckGuids(Buffer.from(await res.arrayBuffer()))).toEqual([x, y].sort());
  });

  it("exports every match, not only the first page", async () => {
    const { store } = context();
    const ids = Array.from({ length: 31 }, (_, i) => card(store, i + 1, ["lesson_1"], true));
    card(store, 40, ["lesson_1"], false);
    const res = await GET(request("tag:lesson_1"));
    expect(deckGuids(Buffer.from(await res.arrayBuffer()))).toEqual(ids.sort());
  });

  it("exports every approved Anki card for a blank search", async () => {
    const { store } = context();
    const ids = [card(store, 1, [], true), card(store, 2, ["lesson_1"], true)].sort();
    card(store, 3, [], false);
    for (const q of [undefined, "", "  "]) {
      const res = await GET(request(q));
      expect(deckGuids(Buffer.from(await res.arrayBuffer()))).toEqual(ids);
    }
  });

  it("says why a search that cannot be read exports nothing", async () => {
    card(context().store, 1, [], true);
    const res = await GET(request("pos:animal"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: 'pos: expects noun, verb, adj, adv, prep, conj, particle, pron, num, intj, phrase or det, not "animal".',
    });
  });

  it("never exports an Anki card that was suspended after it was approved", async () => {
    const { store } = context();
    const kept = card(store, 1, [], true);
    const suspended = card(store, 2, [], true);
    store.suspend(suspended);
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(deckGuids(Buffer.from(await res.arrayBuffer()))).toEqual([kept]);
    const refused = await GET(request("status:suspended"));
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "No approved word matches this search." });
  });

  it("leaves out a word whose Anki cards are suspended in Anki, approved as it is, and exports it again once it is unsuspended", async () => {
    const { store } = context();
    const kept = card(store, 1, [], true);
    const held = card(store, 2, [], true);
    store.replaceAnkiSync("Arabic MSA Core", [0, 1].map((ord) => ({ guid: held, ord, flag: 0, suspended: true, deck: "Arabic MSA Core", modified: 0, leech: true, marked: false })));
    expect(deckGuids(Buffer.from(await (await GET(request())).arrayBuffer()))).toEqual([kept]);
    store.unsuspend(held);
    expect(deckGuids(Buffer.from(await (await GET(request())).arrayBuffer())).sort()).toEqual([kept, held].sort());
  });

  it("refuses a search no approved Anki card matches, also when a word that is not approved matches", async () => {
    const { store } = context();
    card(store, 1, ["lesson_1"], true);
    card(store, 2, ["lesson_2"], false);
    for (const q of ["tag:none_such", "tag:lesson_2"]) {
      const res = await GET(request(q));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "No approved word matches this search." });
    }
  });

  it("numbers the Anki cards without a rank by the whole workspace, so a filtered export keeps their due", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { store } = context();
    const make = (headword: string, at: string, approved: boolean) => {
      vi.setSystemTime(new Date(at));
      const n = store.createWord({ headword, english: "x", pos: "noun", rank: 0 });
      store.setAudio(n.id, "word", mp3);
      if (approved) expect(store.approve(n.id).ok).toBe(true);
      store.setTags(n.id, approved ? ["wanted"] : []);
      return n.id;
    };
    make("جَ", "2026-11-07T12:00:00Z", false);
    const wanted = make("دَ", "2026-11-07T13:00:00Z", true);
    vi.useRealTimers();
    const res = await GET(request("tag:wanted"));
    const db = new Database(unzip(Buffer.from(await res.arrayBuffer())).get("collection.anki2")!);
    const cards = db.prepare("SELECT c.due, n.guid FROM cards c JOIN notes n ON n.id = c.nid").all();
    db.close();
    expect(cards).toEqual([{ due: 5002, guid: wanted }]);
  });

  describe("into a subdeck", () => {
    const ROOT = "Arabic MSA Core";
    const seen = (guid: string, ord: number, deck: string) => ({ guid, ord, flag: 0, suspended: false, deck, modified: 0, leech: false, marked: false });

    it("puts the Anki cards new to Anki in the subdeck of the root and the Anki cards Anki has in the root, and says the subdeck in the file name", async () => {
      const { store } = context();
      const known = card(store, 1, ["wanted"], true);
      const fresh = card(store, 2, ["wanted"], true);
      store.replaceAnkiSync(ROOT, [seen(known, 0, `${ROOT}::Lec 1`)]);
      const res = await GET(request("tag:wanted", "  Lec 3 :: Verbs "));
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="arabic-deck-\d{4}-\d{2}-\d{2}-tag-wanted-lec-3-verbs\.apkg"$/);
      expect(decksOf(Buffer.from(await res.arrayBuffer()))).toEqual({ [ROOT]: [known], [`${ROOT}::Lec 3::Verbs`]: [fresh] });
      expect(fs.readdirSync(store.root, { recursive: true }).filter((file) => String(file).endsWith(".apkg"))).toEqual([]);
    });

    it("puts every Anki card in the root when no subdeck is named or it is blank", async () => {
      const { store } = context();
      const ids = [card(store, 1, [], true), card(store, 2, [], true)].sort();
      for (const sub of [undefined, "", "   "]) {
        const res = await GET(request(undefined, sub));
        expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="arabic-deck-\d{4}-\d{2}-\d{2}\.apkg"$/);
        expect(decksOf(Buffer.from(await res.arrayBuffer()))).toEqual({ [ROOT]: ids });
      }
    });

    it("gives the same bytes for the same search and subdeck", async () => {
      const { store } = context();
      card(store, 1, [], true);
      const bytes = async () => Buffer.from(await (await GET(request(undefined, "Lec 3"))).arrayBuffer());
      expect((await bytes()).equals(await bytes())).toBe(true);
    });

    it("refuses a subdeck name Anki would not keep as it is, in words, and exports nothing", async () => {
      const { store } = context();
      card(store, 1, [], true);
      const refused = async (sub: string) => {
        const res = await GET(request(undefined, sub));
        expect(res.status).toBe(400);
        return (await res.json()).error;
      };
      expect(await refused("Lec 3::")).toBe("A subdeck name cannot have an empty part between ::.");
      expect(await refused("Lec\u001f3")).toBe("A subdeck name cannot hold control characters.");
      expect(await refused("a".repeat(201))).toBe("A subdeck name is at most 200 characters.");
      expect(await refused(`${ROOT}::Lec 3`)).toBe(`Leave the Anki deck “${ROOT}” out of the subdeck name: it is added for you.`);
    });

    it("reads the subdeck before it looks for Anki cards, so a bad name is named even when nothing is approved", async () => {
      context();
      const res = await GET(request(undefined, "::"));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "A subdeck name cannot have an empty part between ::." });
    });
  });
});
