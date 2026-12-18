import { context } from "@/lib/server";
import { wordPath, openWord } from "@/lib/words";

export const dynamic = "force-dynamic";

/** Goes to the word for `?rank=N` or `?headword=…&pos=…`, creating the bare word on first use, and hands `?q=…` on. */
export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const rank = Number(q.get("rank"));
  const id = openWord(context().store, q.has("rank") ? { rank } : { headword: q.get("headword") ?? "", pos: q.get("pos") ?? "" });
  if (!id) return new Response("There is no Wiktionary entry for that word.", { status: 404 });
  return new Response(null, { status: 303, headers: { Location: wordPath(id, (q.get("q") ?? "").trim()) } });
}
