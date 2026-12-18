import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api-error";
import { slotText } from "@/lib/audio";
import { Refused } from "@/lib/errors";
import { context, handle, readJson } from "@/lib/server";
import { synthesize } from "@/lib/tts";

/** Makes one clip with Google. A failure is kept on the word and the old clip stays. */
export const POST = (req: Request) =>
  handle(async () => {
    const { id, slot } = await readJson(req);
    const { cfg, store } = context();
    const word = store.needWord(id);
    if (typeof slot !== "string") throw new Refused("slot must be text.");
    const text = slotText(word, slot);
    if (!text?.trim()) throw new Refused("There is no Arabic text for that clip.");
    try {
      return NextResponse.json({ word: store.setAudio(word.id, slot, await synthesize(text, cfg)) });
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      return NextResponse.json({ word: store.setAudioError(word.id, slot, e.message) });
    }
  });
