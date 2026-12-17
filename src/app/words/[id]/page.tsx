import type { Metadata } from "next";
import { notFound } from "next/navigation";
import WordScreen from "@/components/WordScreen";
import { rankingSize } from "@/lib/lexicon";
import { firstParam } from "@/lib/paging";
import { context } from "@/lib/server";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const note = context().store.getWord((await params).id);
  if (!note) notFound();
  return { title: note.rank > 0 ? `Word ${note.rank}` : note.headword };
}

export default async function WordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string | string[] }> }) {
  const note = context().store.getWord((await params).id);
  if (!note) notFound();
  const q = firstParam((await searchParams).q).trim();
  return <WordScreen key={note.id} initial={note} total={rankingSize()} q={q} />;
}
