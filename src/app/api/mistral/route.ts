import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api-error";
import { generateExample } from "@/lib/mistral";
import { context, handle, readJson } from "@/lib/server";

/** Asks Mistral once for an example. A failure is kept on the word and nothing else changes. */
export const POST = (req: Request) =>
  handle(async () => {
    const { id } = await readJson(req);
    const { cfg, store } = context();
    const word = store.needWord(id);
    try {
      const { example, exampleEn } = await generateExample(word, cfg);
      return NextResponse.json({ word: store.applyGeneratedExample(word.id, example, exampleEn) });
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      return NextResponse.json({ word: store.setExampleError(word.id, e.message) });
    }
  });
