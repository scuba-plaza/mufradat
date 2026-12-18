import { describe, expect, it } from "vitest";
import { wordForRank } from "@/lib/lexicon";
import { context } from "@/lib/server";
import { mp3, tempWorkspace, withParams } from "@/lib/testing/workspace";
import { DELETE } from "./route";

const remove = (id: string, slot: string) =>
  DELETE(new Request(`http://127.0.0.1/api/audio/${id}/${slot}`, { method: "DELETE" }), withParams({ id, slot }));

describe("removing a clip", () => {
  tempWorkspace();

  it("answers with the word as it is without the clip", async () => {
    const { store } = context();
    const word = store.createWord(wordForRank(2)!);
    store.setAudio(word.id, "word", mp3);
    const response = await remove(word.id, "word");
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.word.id).toBe(word.id);
    expect(body.word.audio.word).toBeUndefined();
    expect(store.getWord(word.id)!.audio.word).toBeUndefined();
  });

  it("refuses a slot that is not the word's, with the store's message", async () => {
    const word = context().store.createWord(wordForRank(2)!);
    const response = await remove(word.id, "not-a-slot");
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "That clip does not belong to this word." });
  });
});
