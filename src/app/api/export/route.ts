import fs from "node:fs";
import { buildApkg } from "@/lib/anki";
import { audioPath, MissingClipError, type ClipPlace } from "@/lib/audio";
import { context, fail, handle } from "@/lib/server";
import { parseSubdeck, subdeckSlug } from "@/lib/subdeck";
import { approvedIds, view } from "@/lib/words";

export const dynamic = "force-dynamic";

export const GET = (req: Request) =>
  handle(() => {
    const { cfg, store } = context();
    const params = new URL(req.url).searchParams;
    const q = params.get("q") ?? "";
    const subdeck = parseSubdeck(params.get("sub") ?? "", cfg.deckName);
    if ("error" in subdeck) return fail(subdeck.error);
    const blank = q.trim() === "";
    const everyCard = store.allNotes();
    let notes = everyCard.filter((n) => n.status === "approved" && !n.suspended);
    if (!blank) {
      const found = view(store, q);
      if (found.error) return fail(found.error);
      const wanted = new Set(approvedIds(found.rows));
      notes = notes.filter((n) => wanted.has(n.id));
    }
    if (notes.length === 0) return fail(blank ? "There are no approved cards to export." : "No approved card matches this search.");
    const read = (key: string, place: ClipPlace) => {
      const file = audioPath(store.root, key);
      if (!fs.existsSync(file)) throw new MissingClipError(place);
      return fs.readFileSync(file);
    };
    let apkg: Buffer<ArrayBuffer>;
    try {
      apkg = buildApkg(notes, read, { deckName: cfg.deckName, deckDescription: cfg.deckDescription, modelId: cfg.modelId, subdeck: subdeck.sub }, everyCard);
    } catch (e) {
      if (e instanceof MissingClipError) return fail(e.message);
      throw e;
    }
    const slug = q.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
    const where = subdeckSlug(subdeck.sub);
    const name = `arabic-deck-${new Date().toISOString().slice(0, 10)}${slug ? `-${slug}` : ""}${where ? `-${where}` : ""}.apkg`;
    return new Response(apkg, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${name}"`,
      },
    });
  });
