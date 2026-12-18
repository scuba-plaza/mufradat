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

describe("a word through the API", () => {
  tempWorkspace();

  it("deletes the word, gives the word back as not started, and takes no snapshot of its own", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    const res = await remove(id);
    expect(res.status).toBe(204);
    expect(store.getWord(id)).toBeNull();
    expect(wordRows(store)[9]).toMatchObject({ rank: 10, id: null, status: "not-started" });
    expect(listSnapshots(store.root).filter((s) => s.reason !== "daily")).toEqual([]);
  });

  it("takes the changes waiting for Anki off the list the add-on reads, as the word goes", async () => {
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

  it("answers the same when the word is already gone", async () => {
    const id = openWord(context().store, { rank: 10 })!;
    await remove(id);
    expect((await remove(id)).status).toBe(204);
    expect((await remove("no-such-word")).status).toBe(204);
  });

  it("saves the Arabic hint of the word", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    const res = await edit(id, { hintAr: "ليس كَتَب" });
    expect(res.status).toBe(200);
    expect(store.getWord(id)!.hintAr).toBe("ليس كَتَب");
  });
});

describe("setting the tags of a word through the API", () => {
  tempWorkspace();

  it("saves the tags as stored", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    const res = await edit(id, { tags: ["Lesson 1", "lesson_2", "  Grammar  ", "grammar"] });
    expect(res.status).toBe(200);
    const { word } = await res.json();
    expect(word.tags).toEqual(["grammar", "lesson_1", "lesson_2"]);
    expect(store.getWord(id)!.tags).toEqual(["grammar", "lesson_1", "lesson_2"]);
  });

  it("turns every kind of space into _, including the next-line character", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    const res = await edit(id, { tags: ["a\u0085b", "c\u00a0d", "e\tf"] });
    expect((await res.json()).word.tags).toEqual(["a_b", "c_d", "e_f"]);
  });

  it("leaves an approved word approved", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    store.updateWord(id, { example: "هٰذَا [كِتَابٌ] جَمِيلٌ", exampleEn: "this is a nice book" });
    store.approve(id);
    const { word } = await (await edit(id, { tags: ["lesson_1"] })).json();
    expect(word.approved).toBe(true);
    expect(store.counts().approved).toBe(1);
  });

  const refusal = async (body: Record<string, unknown>) => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    store.setTags(id, ["kept"]);
    const res = await edit(id, body);
    expect(store.getWord(id)!.tags).toEqual(["kept"]);
    return { status: res.status, body: await res.json() };
  };

  it.each([["a,b"], ['a"b'], ["a*"]])("refuses %s, naming commas, quotes and *", async (tag) => {
    expect(await refusal({ tags: [tag] })).toEqual({
      status: 400,
      body: { error: "A tag cannot contain commas, quotes or *." },
    });
  });

  it.each([["leech"], ["Marked"], [" LEECH "]])("refuses %s, as Anki sets the leech and marked tags itself", async (tag) => {
    expect(await refusal({ tags: ["fine", tag] })).toEqual({
      status: 400,
      body: { error: "A tag cannot be leech or marked: Anki sets those itself." },
    });
  });

  it("refuses a tag of more than 40 characters and takes one of exactly 40", async () => {
    expect(await refusal({ tags: ["x".repeat(41)] })).toEqual({
      status: 400,
      body: { error: "A tag is at most 40 characters." },
    });
    const id = openWord(context().store, { rank: 11 })!;
    expect((await edit(id, { tags: ["x".repeat(40)] })).status).toBe(200);
  });

  it("refuses a 21st tag and takes 20", async () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => `tag${i}`);
    expect(await refusal({ tags: many(21) })).toEqual({
      status: 400,
      body: { error: "A word has at most 20 tags." },
    });
    const id = openWord(context().store, { rank: 11 })!;
    expect((await edit(id, { tags: many(20) })).status).toBe(200);
  });

  it.each([[{ tags: "a" }], [{ tags: null }], [{ tags: [1] }]])("refuses %j as not a list of text", async (body) => {
    expect(await refusal(body)).toEqual({ status: 400, body: { error: "tags must be a list of text." } });
  });

  it("clears the tags for an empty list", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    store.setTags(id, ["a"]);
    const res = await edit(id, { tags: [] });
    expect(res.status).toBe(200);
    expect(store.getWord(id)!.tags).toEqual([]);
  });
});

describe("changing the text and the tags of a word in one request", () => {
  tempWorkspace();

  const approved = () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    store.updateWord(id, { example: "هٰذَا [كِتَابٌ] جَمِيلٌ", exampleEn: "this is a nice book" });
    store.approve(id);
    return { store, id };
  };

  it("changes both, and the text takes the approval back as it always does", async () => {
    const { store, id } = approved();
    const res = await edit(id, { english: "a good book", tags: ["lesson_1"] });
    expect(res.status).toBe(200);
    expect((await res.json()).word).toMatchObject({ english: "a good book", tags: ["lesson_1"], approved: false });
  });

  it("leaves the tags as they are when the body has none, and the text as it is when the body has only tags", async () => {
    const { store, id } = approved();
    store.setTags(id, ["kept"]);
    await edit(id, { english: "a good book" });
    expect(store.getWord(id)!.tags).toEqual(["kept"]);
    store.approve(id);
    await edit(id, { tags: ["other"] });
    expect(store.getWord(id)).toMatchObject({ english: "a good book", tags: ["other"], approved: true });
  });

  it("refuses wrong tags before it changes the text", async () => {
    const { store, id } = approved();
    const english = store.getWord(id)!.english;
    const res = await edit(id, { english: "changed", tags: ["a,b"] });
    expect(res.status).toBe(400);
    expect(store.getWord(id)).toMatchObject({ english, approved: true });
  });
});
