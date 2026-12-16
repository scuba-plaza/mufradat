import { describe, expect, it } from "vitest";
import { context } from "@/lib/server";
import { tempWorkspace } from "@/lib/testing/workspace";
import { GET } from "./route";

describe("the Anki settings, through the API", () => {
  tempWorkspace();

  it("names the deck that export and sync use, and has no sync time before the first sync", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ root: "Arabic MSA Core", syncedAt: null });
  });

  it("gives the time of the last sync", async () => {
    context().store.replaceAnkiSync("Arabic MSA Core", { cards: [], outside: [] });
    const body = await (await GET()).json();
    expect(body.syncedAt).toBe(context().store.ankiSync()!.syncedAt);
  });
});
