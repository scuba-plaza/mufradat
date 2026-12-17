import { describe, expect, it } from "vitest";
import { context } from "@/lib/server";
import { tempWorkspace } from "@/lib/testing/workspace";
import { GET } from "./route";

describe("the Anki settings, through the API", () => {
  tempWorkspace();

  it("names the deck that export and sync use, and has no sync time before the first sync", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ root: "Arabic MSA Core", syncedAt: null, subdecks: [] });
  });

  it("gives the time of the last sync", async () => {
    context().store.replaceAnkiSync("Arabic MSA Core", { cards: [], outside: [] });
    const body = await (await GET()).json();
    expect(body.syncedAt).toBe(context().store.ankiSync()!.syncedAt);
  });

  it("lists the subdecks of the root that the last sync found cards in, inside the root and sorted, each once", async () => {
    const { store } = context();
    const ids = ["a", "b", "c"].map((headword, i) => store.createWord({ headword, english: headword, pos: "noun", rank: i + 1 }).id);
    const seen = (guid: string, deck: string) => ({ guid, ord: 0, flag: 0, suspended: false, deck, modified: 0, leech: false, marked: false });
    store.replaceAnkiSync("Arabic MSA Core", {
      cards: [
        seen(ids[0], "Arabic MSA Core"), seen(ids[1], "Arabic MSA Core::Lec 3"), seen(ids[2], "Arabic MSA Core::Lec 3"),
        seen(ids[0], "Arabic MSA Core::Lec 2::Verbs"),
      ],
      outside: [],
    });
    expect((await (await GET()).json()).subdecks).toEqual(["Lec 2::Verbs", "Lec 3"]);
  });
});
