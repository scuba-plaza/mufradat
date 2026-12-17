import { describe, expect, it } from "vitest";
import { context } from "@/lib/server";
import { tempWorkspace, withParams } from "@/lib/testing/workspace";
import { openWord } from "@/lib/words";
import { POST } from "./route";

const approve = (id: string) => POST(new Request(`http://127.0.0.1/api/words/${id}/approve`, { method: "POST" }), withParams({ id }));

describe("approving a word through the API", () => {
  tempWorkspace();

  it("answers 422 with what the word still needs, as one sentence and as a list", async () => {
    const { store } = context();
    const id = openWord(store, { rank: 10 })!;
    store.updateWord(id, { english: "" });
    const res = await approve(id);
    const body = await res.json();
    expect(res.status).toBe(422);
    expect(body).toEqual({ error: "The English meaning is empty.", problems: ["The English meaning is empty."] });
    expect(store.getWord(id)!.status).toBe("draft");
  });

  it("approves a word that lacks nothing", async () => {
    const id = openWord(context().store, { rank: 10 })!;
    const res = await approve(id);
    expect(res.status).toBe(200);
    expect((await res.json()).note.status).toBe("approved");
  });
});
