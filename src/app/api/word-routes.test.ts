import { describe, expect, it } from "vitest";
import { context } from "@/lib/server";
import { tempWorkspace, withParams } from "@/lib/testing/workspace";
import { openWord } from "@/lib/words";
import * as audio from "./audio/[id]/[slot]/route";
import * as mistral from "./mistral/route";
import * as word from "./words/[id]/route";
import * as anki from "./words/[id]/anki/route";
import * as approve from "./words/[id]/approve/route";
import * as suspend from "./words/[id]/suspend/route";
import * as tags from "./words/[id]/tags/route";
import * as tts from "./tts/route";

const json = (method: string, body: unknown) => new Request("http://127.0.0.1/api", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const bytes = (method: string) => new Request("http://127.0.0.1/api", { method, body: new Uint8Array([0xff, 0xfb, 0x90, 0x00]) });
const plain = (method: string) => new Request("http://127.0.0.1/api", { method });

const NO_SUCH = { error: "There is no such word." };

/** Every route that is about one word, called for a word that does not exist. */
const asking = (id: string): [string, () => Promise<Response>][] => [
  ["PUT a word", () => word.PUT(json("PUT", { english: "x" }), withParams({ id }))],
  ["POST approve", () => approve.POST(plain("POST"), withParams({ id }))],
  ["PUT tags", () => tags.PUT(json("PUT", { tags: [] }), withParams({ id }))],
  ["PUT Anki changes", () => anki.PUT(json("PUT", { field: "flag", ord: 0, value: 1 }), withParams({ id }))],
  ["POST suspend", () => suspend.POST(plain("POST"), withParams({ id }))],
  ["DELETE suspend", () => suspend.DELETE(plain("DELETE"), withParams({ id }))],
  ["GET a clip", () => audio.GET(plain("GET"), withParams({ id, slot: "word" }))],
  ["PUT a clip", () => audio.PUT(bytes("PUT"), withParams({ id, slot: "word" }))],
  ["DELETE a clip", () => audio.DELETE(plain("DELETE"), withParams({ id, slot: "word" }))],
  ["POST an example", () => mistral.POST(json("POST", { id }))],
  ["POST a recording", () => tts.POST(json("POST", { id, slot: "word" }))],
];

describe("a route about one word, for a word that does not exist", () => {
  tempWorkspace();

  it("answers 404 and says there is no such card, whichever the route", async () => {
    context();
    for (const [name, call] of asking("no-such-card")) {
      const res = await call();
      expect([name, res.status, await res.json()]).toEqual([name, 404, NO_SUCH]);
    }
  });

  it("answers the same when the id is not even text", async () => {
    context();
    for (const route of [mistral, tts]) {
      const res = await route.POST(json("POST", { id: 7, slot: "word" }));
      expect([res.status, await res.json()]).toEqual([404, NO_SUCH]);
    }
  });

  it("answers 204 to taking a word away that is already gone, which is what taking it away comes to", async () => {
    context();
    expect((await word.DELETE(plain("DELETE"), withParams({ id: "no-such-card" }))).status).toBe(204);
  });

  it("answers 404 for a word that exists but has no such clip", async () => {
    const id = openWord(context().store, { rank: 10 })!;
    const res = await audio.GET(plain("GET"), withParams({ id, slot: "word" }));
    expect([res.status, await res.json()]).toEqual([404, { error: "There is no audio for that field." }]);
  });
});
